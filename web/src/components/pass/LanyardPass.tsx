"use client";

/*
 * LanyardPass — an interactive ID pass hanging from a woven lanyard.
 *
 * A physical little simulation: the strap is a verlet rope pinned above the
 * stage, the card is four corner masses joined by rigid constraints, and a
 * clip bridges the strap's end to the punched slot. Drag the card to swing
 * it; click (or Enter / Space) to flip it. Front and back are painted at
 * texture resolution in card.ts.
 *
 * three.js is the only dependency. The scene is created in an effect, never
 * during SSR, and everything is disposed on unmount.
 */

import { useEffect, useRef } from "react";
import type * as THREE_NS from "three";
import { CARD_H, CARD_W, cardFonts, fontsReady, paintBack, paintFront } from "./card";

export type LanyardPassProps = {
  /* Prefix for the image URLs. "" means /public root. */
  basePath?: string;
  /* Layout classes for the stage (the canvas fills it). */
  className?: string;
};

/* Card is 1024 × 1550, so its world aspect matches the artwork exactly. */
const CW = 1.6;
const CH = (1.6 * CARD_H) / CARD_W;
const CT = 0.022; // thickness
const CR = 0.07; // corner radius
const HOLE_Y = CH / 2 - 0.11; // slot centre, card-local
const CLIP_UP = 0.34; // strap end height above top edge
const STRAP_W = 0.3;
const HINGE = Math.hypot(CW / 2, CLIP_UP);

/* physics tuning */
const N = 16; // rope segments
const G = -15;
const DT = 1 / 120;
const DAMP = 0.987;
const ITER = 14;
const SAMPLES = 110;

const loadImage = (src: string) =>
  new Promise<HTMLImageElement>((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = rej;
    i.src = src;
  });

const wrap = (a: number) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};

export function LanyardPass({ basePath = "", className = "" }: LanyardPassProps) {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const abort = new AbortController();
    const { signal } = abort;
    let raf = 0;
    let teardown: (() => void) | null = null;
    let disposed = false;

    (async () => {
      const THREE = await import("three");
      if (disposed) return;
      const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

      /* ---------- canvas ---------- */
      const canvas = document.createElement("canvas");
      canvas.setAttribute("aria-hidden", "true");
      Object.assign(canvas.style, {
        position: "absolute",
        inset: "0",
        display: "block",
        width: "100%",
        height: "100%",
        // Vertical page scrolling stays native; a touch that grabs the
        // card is cancelled in the touchstart handler below.
        touchAction: "pan-y",
        outline: "none",
      });
      host.appendChild(canvas);

      /* ---------- Renderer / scene ---------- */
      const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.NeutralToneMapping;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFShadowMap;

      const scene = new THREE.Scene();
      const pmrem = new THREE.PMREMGenerator(renderer);

      // small studio environment for reflections on the clip and the card's gloss
      function studioEnv() {
        const s = new THREE.Scene();
        const room = new THREE.Mesh(
          new THREE.BoxGeometry(1, 1, 1),
          new THREE.MeshBasicMaterial({ color: 0x777777, side: THREE.BackSide })
        );
        room.scale.set(30, 20, 30);
        room.position.y = 4;
        s.add(room);
        const panel = (x: number, y: number, z: number, sx: number, sy: number, sz: number, v: number) => {
          const m = new THREE.Mesh(
            new THREE.BoxGeometry(1, 1, 1),
            new THREE.MeshBasicMaterial({ color: new THREE.Color(v, v, v) })
          );
          m.position.set(x, y, z);
          m.scale.set(sx, sy, sz);
          s.add(m);
        };
        panel(0, 13, 0, 10, 0.2, 10, 3);
        panel(-14, 5, 0, 0.2, 6, 12, 2.2);
        panel(14, 5, 3, 0.2, 5, 8, 1.6);
        panel(0, 5, 14, 12, 6, 0.2, 2.4);
        panel(0, 5, -14, 10, 4, 0.2, 1.2);
        return pmrem.fromScene(s, 0.04).texture;
      }
      scene.environment = studioEnv();
      scene.environmentIntensity = 0.55;

      const camera = new THREE.PerspectiveCamera(22, 1, 0.1, 200);

      scene.add(new THREE.AmbientLight(0xffffff, 0.35));
      const sun = new THREE.DirectionalLight(0xffffff, 1.5);
      sun.position.set(-3, 6, 8);
      sun.castShadow = true;
      sun.shadow.mapSize.set(2048, 2048);
      sun.shadow.camera.left = -8;
      sun.shadow.camera.right = 8;
      sun.shadow.camera.top = 8;
      sun.shadow.camera.bottom = -8;
      sun.shadow.camera.near = 0.5;
      sun.shadow.camera.far = 30;
      sun.shadow.radius = 8;
      sun.shadow.bias = -0.0005;
      scene.add(sun, sun.target);

      const shadowPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(60, 60),
        new THREE.ShadowMaterial({ opacity: 0.085 })
      );
      shadowPlane.position.z = -0.7;
      shadowPlane.receiveShadow = true;
      scene.add(shadowPlane);

      /* ---------- Textures ---------- */
      const makeTex = (c: HTMLCanvasElement) => {
        const t = new THREE.CanvasTexture(c);
        t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = renderer.capabilities.getMaxAnisotropy();
        return t;
      };

      // Lay a strip of the real woven fabric along the strap, mirroring every
      // other tile so it repeats without seams.
      function tileStrip(img: HTMLImageElement, W: number, H: number, tileW: number, n: number) {
        const c = document.createElement("canvas");
        c.width = W;
        c.height = H;
        const x = c.getContext("2d")!;
        x.imageSmoothingQuality = "high";
        for (let i = 0; i < n * 2; i++) {
          x.save();
          if (i % 2) {
            x.translate((i + 1) * tileW, 0);
            x.scale(-1, 1);
            x.drawImage(img, 0, 0, tileW, H);
          } else {
            x.drawImage(img, i * tileW, 0, tileW, H);
          }
          x.restore();
        }
        return c;
      }

      /* ---------- Strap palette (matches the site's Paper & Signal theme) ---------- */
      const STRAP_DARK = "#16130E"; // ink
      const STRAP_LIGHT = "#E7E2D4"; // warm paper in the weave
      const STRAP_PRINT = "#2B4EFF"; // signal cobalt motif

      const hexRgb = (hex: string): [number, number, number] => {
        const v = parseInt(hex.slice(1), 16);
        return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
      };

      // Map the woven fabric's luminance onto two theme colours, keeping
      // the twill grain readable instead of flattening it to a solid.
      function duotone(c: HTMLCanvasElement, dark: string, light: string) {
        const ctx = c.getContext("2d")!;
        const img = ctx.getImageData(0, 0, c.width, c.height);
        const d = img.data;
        const [dr, dg, db] = hexRgb(dark);
        const [lr, lg, lb] = hexRgb(light);
        for (let i = 0; i < d.length; i += 4) {
          const l = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;
          const t = Math.min(1, Math.max(0, (l - 0.12) / 0.72));
          d[i] = dr + (lr - dr) * t;
          d[i + 1] = dg + (lg - dg) * t;
          d[i + 2] = db + (lb - db) * t;
        }
        ctx.putImageData(img, 0, 0);
      }

      // Five-point star, echoing the ★ marks used across the site.
      function star(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
          const ang = -Math.PI / 2 + (i * Math.PI) / 5;
          const rad = i % 2 ? r * 0.45 : r;
          const px = cx + Math.cos(ang) * rad;
          const py = cy + Math.sin(ang) * rad;
          if (i) ctx.lineTo(px, py);
          else ctx.moveTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
      }

      function strapTexture(fabric: HTMLImageElement, grain: HTMLImageElement) {
        const H = 256;
        const tileW = Math.round((fabric.width * H) / fabric.height);
        const n = Math.max(1, Math.round(4096 / (tileW * 2)));
        const W = tileW * 2 * n;
        const c = tileStrip(fabric, W, H, tileW, n);
        duotone(c, STRAP_DARK, STRAP_LIGHT);
        const g = tileStrip(grain, W, H, tileW, n);
        const x = c.getContext("2d")!;
        {
          // print layer: cobalt stars that take on the weave's grain,
          // then sit into the fabric
          const sz = Math.round(H * 0.5);
          const count = Math.max(1, Math.round(W / 320));
          const step = W / count;
          const mask = document.createElement("canvas");
          mask.width = W;
          mask.height = H;
          const mx = mask.getContext("2d")!;
          for (let i = 0; i < count; i++) star(mx, i * step + step / 2, H / 2, sz / 2);
          const layer = document.createElement("canvas");
          layer.width = W;
          layer.height = H;
          const lx = layer.getContext("2d")!;
          lx.fillStyle = STRAP_PRINT;
          lx.fillRect(0, 0, W, H);
          lx.globalCompositeOperation = "overlay";
          lx.drawImage(g, 0, 0);
          lx.globalCompositeOperation = "destination-in";
          lx.drawImage(mask, 0, 0);
          x.globalAlpha = 0.9;
          x.drawImage(layer, 0, 0);
          x.globalAlpha = 1;
        }
        const map = makeTex(c);
        map.wrapS = THREE.RepeatWrapping;
        const bump = new THREE.CanvasTexture(g);
        bump.wrapS = THREE.RepeatWrapping;
        bump.anisotropy = map.anisotropy;
        return { map, bump, aspect: W / H };
      }

      /* ---------- Card mesh ---------- */
      function cardShape() {
        const s = new THREE.Shape();
        const w = CW / 2;
        const h = CH / 2;
        const r = CR;
        s.moveTo(-w + r, -h);
        s.lineTo(w - r, -h);
        s.quadraticCurveTo(w, -h, w, -h + r);
        s.lineTo(w, h - r);
        s.quadraticCurveTo(w, h, w - r, h);
        s.lineTo(-w + r, h);
        s.quadraticCurveTo(-w, h, -w, h - r);
        s.lineTo(-w, -h + r);
        s.quadraticCurveTo(-w, -h, -w + r, -h);
        return s;
      }
      function faceGeo(shape: THREE_NS.Shape) {
        const g = new THREE.ShapeGeometry(shape, 12);
        const p = g.attributes.position;
        const uv = g.attributes.uv;
        for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + CW / 2) / CW, (p.getY(i) + CH / 2) / CH);
        uv.needsUpdate = true;
        return g;
      }
      const cardGroup = new THREE.Group();
      cardGroup.matrixAutoUpdate = false;
      scene.add(cardGroup);

      function faceMat(map: THREE_NS.Texture | null) {
        return new THREE.MeshPhysicalMaterial({
          map,
          emissive: 0xffffff,
          emissiveMap: map,
          emissiveIntensity: 0.32,
          roughness: 0.42,
          clearcoat: 1,
          clearcoatRoughness: 0.12,
          metalness: 0,
        });
      }
      const shape = cardShape();
      const front = new THREE.Mesh(faceGeo(shape), faceMat(null));
      front.position.z = CT / 2 + 0.0005;
      const back = new THREE.Mesh(faceGeo(shape), faceMat(null));
      back.rotation.y = Math.PI;
      back.position.z = -CT / 2 - 0.0005;
      const edgeGeo = new THREE.ExtrudeGeometry(shape, { depth: CT, bevelEnabled: false, curveSegments: 12 });
      edgeGeo.translate(0, 0, -CT / 2);
      const edge = new THREE.Mesh(edgeGeo, [
        new THREE.MeshBasicMaterial({ visible: false }),
        new THREE.MeshStandardMaterial({ color: 0xe7e2d4, roughness: 0.5 }),
      ]);
      [front, back, edge].forEach((m) => {
        m.castShadow = true;
        cardGroup.add(m);
      });
      const pickables = [front, back, edge];

      /* ---------- Clip ---------- */
      const metal = new THREE.MeshStandardMaterial({ color: 0xcfcfcf, metalness: 1, roughness: 0.28 });
      const clip = new THREE.Group();
      clip.matrixAutoUpdate = false;
      const ringR = 0.07;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(ringR, 0.016, 16, 48), metal);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.075, 1, 0.026), metal);
      const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.15, 20), metal);
      pin.rotation.z = Math.PI / 2;
      [ring, bar, pin].forEach((m) => {
        m.castShadow = true;
        clip.add(m);
      });
      scene.add(clip);

      /* ---------- Strap ribbon ---------- */
      const strapGeo = new THREE.BufferGeometry();
      const sPos = new Float32Array(SAMPLES * 2 * 3);
      const sUv = new Float32Array(SAMPLES * 2 * 2);
      const idx: number[] = [];
      for (let i = 0; i < SAMPLES - 1; i++) {
        const a = i * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
      strapGeo.setIndex(idx);
      strapGeo.setAttribute("position", new THREE.BufferAttribute(sPos, 3));
      strapGeo.setAttribute("uv", new THREE.BufferAttribute(sUv, 2));
      const strapMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.95,
        side: THREE.DoubleSide,
        bumpScale: 0.8,
      });
      const strap = new THREE.Mesh(strapGeo, strapMat);
      strap.castShadow = true;
      strap.frustumCulled = false;
      scene.add(strap);

      /* ---------- Verlet physics ---------- */
      const P: THREE_NS.Vector3[] = [];
      const PREV: THREE_NS.Vector3[] = [];
      const INV: number[] = [];
      const add = (v: THREE_NS.Vector3, inv: number) => {
        P.push(v.clone());
        PREV.push(v.clone());
        INV.push(inv);
        return P.length - 1;
      };
      const rope: number[] = [];
      for (let i = 0; i <= N; i++) rope.push(add(new THREE.Vector3(), i === 0 ? 0 : 1));
      const TL = add(new THREE.Vector3(), 0.22);
      const TR = add(new THREE.Vector3(), 0.22);
      const BR = add(new THREE.Vector3(), 0.22);
      const BL = add(new THREE.Vector3(), 0.22);
      const END = rope[N];

      type Constraint = { a: number; b: number; len: number; k: number };
      const cons: Constraint[] = [];
      const link = (a: number, b: number, len: number, k = 1): Constraint => {
        const c = { a, b, len, k };
        cons.push(c);
        return c;
      };
      const ropeCons: Constraint[] = [];
      const ropeBend: Constraint[] = [];
      for (let i = 0; i < N; i++) ropeCons.push(link(rope[i], rope[i + 1], 0.1));
      for (let i = 0; i < N - 1; i++) ropeBend.push(link(rope[i], rope[i + 2], 0.2, 0.04));
      link(END, TL, HINGE);
      link(END, TR, HINGE);
      const diag = Math.hypot(CW, CH);
      link(TL, TR, CW);
      link(TR, BR, CH);
      link(BR, BL, CW);
      link(BL, TL, CH);
      link(TL, BR, diag);
      link(TR, BL, diag);

      const anchor = new THREE.Vector3();
      let view = { w: 1, h: 1, desktop: true };
      let ropeLen = 3;
      let initialised = false;

      function layout() {
        const W = canvas.clientWidth;
        const H = canvas.clientHeight;
        if (!W || !H) return;
        renderer.setSize(W, H, false);
        const aspect = W / H;
        // Same breakpoint as the hero's lg: layout, so the card's resting
        // zone and the copy's padding always agree.
        const desktop = W >= 1000;
        // Fit the pass: on a narrow stage the card's width is the limit,
        // on a tall one its height is. Either way it owns most of the stage.
        // Phones keep the card smaller and parked in the top zone, since
        // the copy is padded down to start underneath it.
        const worldH = desktop
          ? Math.max(CH / 0.5, CW / (0.68 * aspect))
          : Math.max((CH * H) / Math.min(H * 0.34, 300), CW / (0.62 * aspect));
        const worldW = worldH * aspect;
        const D = worldH / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
        camera.aspect = aspect;
        camera.position.set(0, 0, D);
        camera.lookAt(0, 0, 0);
        camera.updateProjectionMatrix();
        sun.position.set(-2.2, 4.5, D * 0.7);
        sun.target.position.set(0, 0, 0);
        view = { w: worldW, h: worldH, desktop };
        const restCenterY = desktop
          ? 0.04 * worldH
          : worldH / 2 - ((28 + ((CH / worldH) * H) / 2) / H) * worldH;
        // On a wide stage, hang the pass right of centre so it clears the copy.
        const ax = desktop ? (Math.min(0.7, 0.5 + 0.18 * Math.min(1, aspect / 1.4)) - 0.5) * worldW : 0;
        anchor.set(ax, worldH / 2 + 0.8, 0);
        ropeLen = anchor.y - (restCenterY + CH / 2 + CLIP_UP);
        const seg = ropeLen / N;
        ropeCons.forEach((c) => (c.len = seg));
        ropeBend.forEach((c) => (c.len = seg * 2));
        if (!initialised) {
          placeInitial(restCenterY);
          initialised = true;
        }
      }

      function placeInitial(cy: number) {
        const theta = reduceMotion ? 0 : view.desktop ? 0.75 : 0.32;
        const pts: THREE_NS.Vector3[] = [];
        const top = new THREE.Vector3(anchor.x, cy + CH / 2 + CLIP_UP, 0);
        for (let i = 0; i <= N; i++) pts[rope[i]] = new THREE.Vector3().lerpVectors(anchor, top, i / N);
        pts[TL] = new THREE.Vector3(anchor.x - CW / 2, cy + CH / 2, 0.02);
        pts[TR] = new THREE.Vector3(anchor.x + CW / 2, cy + CH / 2, -0.02);
        pts[BR] = new THREE.Vector3(anchor.x + CW / 2, cy - CH / 2, -0.02);
        pts[BL] = new THREE.Vector3(anchor.x - CW / 2, cy - CH / 2, 0.02);
        const c = Math.cos(theta);
        const s = Math.sin(theta);
        pts.forEach((p, i) => {
          const dx = p.x - anchor.x;
          const dy = p.y - anchor.y;
          p.set(anchor.x + dx * c - dy * s, anchor.y + dx * s + dy * c, p.z);
          P[i].copy(p);
          PREV[i].copy(p);
        });
      }

      /* card frame */
      const fx = new THREE.Vector3();
      const fy = new THREE.Vector3();
      const fz = new THREE.Vector3();
      const fc = new THREE.Vector3();
      const tmp = new THREE.Vector3();
      const tmp2 = new THREE.Vector3();
      function cardFrame() {
        fc.copy(P[TL]).add(P[TR]).add(P[BR]).add(P[BL]).multiplyScalar(0.25);
        fx.copy(P[TR]).sub(P[TL]).add(tmp.copy(P[BR]).sub(P[BL])).normalize();
        fy.copy(P[TL]).sub(P[BL]).add(tmp.copy(P[TR]).sub(P[BR]));
        fy.addScaledVector(fx, -fx.dot(fy)).normalize();
        fz.crossVectors(fx, fy);
      }

      /* drag state */
      const drag = {
        on: false,
        w: [0, 0, 0, 0],
        target: new THREE.Vector3(),
        z0: 0,
        lift: 0,
        downAt: 0,
        sx: 0,
        sy: 0,
        moved: false,
        id: -1,
      };
      let targetYaw = 0;
      let lastYaw = 0;
      const corners = [TL, TR, BR, BL];

      function step() {
        P[rope[0]].copy(anchor);
        PREV[rope[0]].copy(anchor);
        for (let i = 0; i < P.length; i++) {
          if (!INV[i]) continue;
          const p = P[i];
          const q = PREV[i];
          const vx = (p.x - q.x) * DAMP;
          const vy = (p.y - q.y) * DAMP;
          const vz = (p.z - q.z) * DAMP;
          q.copy(p);
          p.x += vx;
          p.y += vy + G * DT * DT;
          p.z += vz;
        }
        // yaw spring: keeps the chosen face toward the viewer, like a real badge settling
        cardFrame();
        const yaw = Math.atan2(fz.x, fz.z);
        const rate = wrap(yaw - lastYaw) / DT;
        lastYaw = yaw;
        const k = drag.on ? 6 : 26;
        const c = drag.on ? 3 : 4.2;
        const dw = (wrap(targetYaw - yaw) * k - rate * c) * DT;
        for (const i of corners) {
          const rx = P[i].x - fc.x;
          const rz = P[i].z - fc.z;
          P[i].x += rz * dw * DT;
          P[i].z += -rx * dw * DT;
        }
        if (drag.on) drag.lift = Math.min(1, drag.lift + DT * 4);
        for (let it = 0; it < ITER; it++) {
          for (const cn of cons) {
            const a = P[cn.a];
            const b = P[cn.b];
            const wa = INV[cn.a];
            const wb = INV[cn.b];
            const ws = wa + wb;
            if (!ws) continue;
            tmp.subVectors(b, a);
            const d = tmp.length() || 1e-6;
            const diff = ((d - cn.len) / d) * cn.k / ws;
            a.addScaledVector(tmp, diff * wa);
            b.addScaledVector(tmp, -diff * wb);
          }
          if (drag.on) {
            const w = drag.w;
            tmp.set(0, 0, 0);
            for (let j = 0; j < 4; j++) tmp.addScaledVector(P[corners[j]], w[j]);
            tmp2.copy(drag.target);
            tmp2.z = drag.z0 + 0.35 * drag.lift;
            tmp2.sub(tmp);
            const s2 = w[0] * w[0] + w[1] * w[1] + w[2] * w[2] + w[3] * w[3];
            for (let j = 0; j < 4; j++) P[corners[j]].addScaledVector(tmp2, (w[j] / s2) * 0.6);
          }
          P[rope[0]].copy(anchor);
        }
      }

      /* ---------- Render sync ---------- */
      const ropeVecs = rope.map(() => new THREE.Vector3());
      const curve = new THREE.CatmullRomCurve3(ropeVecs, false, "centripetal");
      const samples = Array.from({ length: SAMPLES }, () => new THREE.Vector3());
      const hole = new THREE.Vector3();
      const up = new THREE.Vector3();
      const side = new THREE.Vector3();
      const T = new THREE.Vector3();
      const X = new THREE.Vector3();
      const m4 = new THREE.Matrix4();
      const bx = new THREE.Vector3();
      const bz = new THREE.Vector3();
      let TEX_LEN = STRAP_W * 16;

      function sync() {
        cardFrame();
        m4.makeBasis(fx, fy, fz).setPosition(fc);
        cardGroup.matrix.copy(m4);
        cardGroup.matrixWorldNeedsUpdate = true;

        // clip from strap end down to the card's slot
        hole.copy(fc).addScaledVector(fy, HOLE_Y);
        up.subVectors(P[END], hole);
        const span = up.length();
        up.normalize();
        bx.copy(fx).addScaledVector(up, -fx.dot(up)).normalize();
        bz.crossVectors(bx, up);
        const ringC = tmp.copy(P[END]).addScaledVector(up, -ringR * 0.6);
        clip.matrix.makeBasis(bx, up, bz).setPosition(ringC);
        clip.matrixWorldNeedsUpdate = true;
        const barLen = Math.max(0.05, span - ringR * 1.6);
        ring.position.set(0, 0, 0);
        bar.scale.set(1, barLen, 1);
        bar.position.set(0, -ringR - barLen / 2 + 0.01, 0);
        pin.position.set(0, -ringR - barLen + 0.01, 0);

        // strap ribbon
        rope.forEach((r, i) => ropeVecs[i].copy(P[r]));
        ropeVecs[N].copy(P[END]).addScaledVector(up, -ringR * 0.25);
        for (let i = 0; i < SAMPLES; i++) curve.getPoint(i / (SAMPLES - 1), samples[i]);
        let along = 0;
        for (let i = 0; i < SAMPLES; i++) {
          const a = samples[Math.max(0, i - 1)];
          const b = samples[Math.min(SAMPLES - 1, i + 1)];
          T.subVectors(b, a).normalize();
          if (i > 0) along += samples[i].distanceTo(samples[i - 1]);
          const t = i / (SAMPLES - 1);
          const e = t * t * (3 - 2 * t);
          X.set(1, 0, 0).multiplyScalar(1 - e).addScaledVector(fx, e);
          if (X.lengthSq() < 1e-4) X.set(0, 0, 1);
          side.copy(X).addScaledVector(T, -X.dot(T));
          if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
          side.normalize().multiplyScalar(STRAP_W / 2);
          const s = samples[i];
          const o = i * 6;
          sPos[o] = s.x - side.x;
          sPos[o + 1] = s.y - side.y;
          sPos[o + 2] = s.z - side.z;
          sPos[o + 3] = s.x + side.x;
          sPos[o + 4] = s.y + side.y;
          sPos[o + 5] = s.z + side.z;
          const u = -along / TEX_LEN;
          sUv[i * 4] = u;
          sUv[i * 4 + 1] = 1;
          sUv[i * 4 + 2] = u;
          sUv[i * 4 + 3] = 0;
        }
        strapGeo.attributes.position.needsUpdate = true;
        strapGeo.attributes.uv.needsUpdate = true;
        strapGeo.computeVertexNormals();
      }

      /* ---------- Pointer ----------
       * Listening on the document in the capture phase lets the card be
       * grabbed even where text or layout sits on top of it (the pass is
       * painted behind the copy), while links, buttons and normal text
       * selection keep working everywhere else.
       */
      const ray = new THREE.Raycaster();
      const ndc = new THREE.Vector2();
      const setNdc = (e: PointerEvent) => {
        const r = canvas.getBoundingClientRect();
        ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
        ray.setFromCamera(ndc, camera);
      };
      const pick = (e: PointerEvent) => {
        if (e.clientX < 0 || e.clientY < 0) return undefined;
        const r = canvas.getBoundingClientRect();
        if (e.clientX > r.right || e.clientY > r.bottom) return undefined;
        setNdc(e);
        cardGroup.updateMatrixWorld(true);
        return ray.intersectObjects(pickables, false)[0];
      };
      const planePoint = (z: number, out: THREE_NS.Vector3) => {
        const o = ray.ray.origin;
        const d = ray.ray.direction;
        const t = (z - o.z) / (d.z || -1e-6);
        return out.copy(o).addScaledVector(d, t);
      };
      const INTERACTIVE = 'a, button, input, textarea, select, label, [role="button"], [contenteditable="true"]';
      document.addEventListener(
        "pointerdown",
        (e) => {
          if (drag.on || (e.pointerType === "mouse" && e.button !== 0)) return;
          const target = e.target as Element | null;
          if (target?.closest(INTERACTIVE)) return;
          const hit = pick(e);
          if (!hit) return;
          const local = cardGroup.worldToLocal(hit.point.clone());
          const u = THREE.MathUtils.clamp((local.x + CW / 2) / CW, 0, 1);
          const v = THREE.MathUtils.clamp((CH / 2 - local.y) / CH, 0, 1);
          drag.w = [(1 - u) * (1 - v), u * (1 - v), u * v, (1 - u) * v];
          drag.z0 = hit.point.z;
          drag.lift = 0;
          drag.target.copy(hit.point);
          drag.on = true;
          drag.id = e.pointerId;
          drag.downAt = performance.now();
          drag.sx = e.clientX;
          drag.sy = e.clientY;
          drag.moved = false;
          // grabbing the pass must not start a text selection
          e.preventDefault();
          canvas.style.cursor = "grabbing";
        },
        { capture: true, signal }
      );
      document.addEventListener(
        "pointermove",
        (e) => {
          if (drag.on && e.pointerId === drag.id) {
            setNdc(e);
            planePoint(drag.z0, drag.target);
            drag.target.x = THREE.MathUtils.clamp(drag.target.x, -view.w / 2, view.w / 2);
            drag.target.y = THREE.MathUtils.clamp(drag.target.y, -view.h / 2, view.h / 2);
            if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 6) drag.moved = true;
          } else if (e.pointerType === "mouse") {
            canvas.style.cursor = pick(e) ? "grab" : "default";
          }
        },
        { signal }
      );
      const flip = () => {
        targetYaw = wrap(targetYaw + Math.PI);
        // a nudge so the spin direction is decided, plus a small hop
        cardFrame();
        for (const i of corners) {
          const rx = P[i].x - fc.x;
          PREV[i].z += rx * 0.06;
          PREV[i].y -= 0.012;
        }
      };
      let suppressClick = false;
      const release = (e: PointerEvent) => {
        if (!drag.on || e.pointerId !== drag.id) return;
        drag.on = false;
        if (!drag.moved && performance.now() - drag.downAt < 350) flip();
        else if (drag.moved) {
          // a drag must not end as a click on whatever sits under the pointer
          suppressClick = true;
          setTimeout(() => (suppressClick = false), 0);
        }
        canvas.style.cursor = e.pointerType === "mouse" ? "grab" : "default";
      };
      document.addEventListener(
        "click",
        (e) => {
          if (!suppressClick) return;
          suppressClick = false;
          e.preventDefault();
          e.stopPropagation();
        },
        { capture: true, signal }
      );
      document.addEventListener("pointerup", release, { signal });
      document.addEventListener("pointercancel", release, { signal });
      // Only block the page's scroll when the gesture started on the card:
      // pointerdown runs first and sets drag.on, then touchstart decides.
      const blockScrollWhileDragging = (e: TouchEvent) => {
        if (drag.on) e.preventDefault();
      };
      document.addEventListener("touchstart", blockScrollWhileDragging, { signal, passive: false });
      document.addEventListener("touchmove", blockScrollWhileDragging, { signal, passive: false });
      host.addEventListener(
        "keydown",
        (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            flip();
          }
        },
        { signal }
      );

      /* ---------- Boot ---------- */
      const bail = () => {
        renderer.dispose();
        canvas.remove();
      };
      const fonts = cardFonts();
      await fontsReady(fonts);
      if (disposed) {
        bail();
        return;
      }

      const load = async (src: string) => {
        try {
          return await loadImage(`${basePath}${src}`);
        } catch {
          return null;
        }
      };
      const [portrait, qr, fabric, grain] = await Promise.all([
        load("/pass/portrait.webp"),
        load("/pass/qr.png"),
        load("/pass/strap-fabric.jpg"),
        load("/pass/strap-grain.jpg"),
      ]);
      if (disposed) {
        bail();
        return;
      }

      const frontCanvas = document.createElement("canvas");
      frontCanvas.width = CARD_W;
      frontCanvas.height = CARD_H;
      if (portrait && qr) {
        paintFront(frontCanvas.getContext("2d")!, { portrait, qr }, fonts);
      }
      const backCanvas = document.createElement("canvas");
      backCanvas.width = CARD_W;
      backCanvas.height = CARD_H;
      paintBack(backCanvas.getContext("2d")!, fonts);

      const ft = makeTex(frontCanvas);
      const bt = makeTex(backCanvas);
      front.material.map = front.material.emissiveMap = ft;
      back.material.map = back.material.emissiveMap = bt;
      front.material.needsUpdate = true;
      back.material.needsUpdate = true;

      if (fabric && grain) {
        const st = strapTexture(fabric, grain);
        strapMat.map = st.map;
        strapMat.bumpMap = st.bump;
        strapMat.needsUpdate = true;
        TEX_LEN = STRAP_W * st.aspect;
      } else {
        strapMat.color.set(0x626228);
      }

      layout();
      const ro = new ResizeObserver(() => layout());
      ro.observe(canvas);

      let acc = 0;
      let last = performance.now();
      let inView = true;
      const io = new IntersectionObserver(([entry]) => (inView = entry.isIntersecting), { rootMargin: "120px" });
      io.observe(canvas);

      const frame = (now: number) => {
        raf = requestAnimationFrame(frame);
        if (!inView || document.hidden) {
          last = now;
          return;
        }
        acc += Math.min(0.05, (now - last) / 1000);
        last = now;
        let n = 0;
        while (acc >= DT && n < 6) {
          step();
          acc -= DT;
          n++;
        }
        sync();
        renderer.render(scene, camera);
      };
      cardFrame();
      lastYaw = Math.atan2(fz.x, fz.z);
      raf = requestAnimationFrame(frame);

      teardown = () => {
        cancelAnimationFrame(raf);
        ro.disconnect();
        io.disconnect();
        scene.traverse((obj) => {
          const mesh = obj as THREE_NS.Mesh;
          if (mesh.geometry) mesh.geometry.dispose();
          const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
          for (const mat of mats) {
            for (const value of Object.values(mat)) {
              if (value instanceof THREE.Texture) value.dispose();
            }
            mat.dispose();
          }
        });
        pmrem.dispose();
        renderer.dispose();
        canvas.remove();
      };
      if (disposed) teardown();
    })();

    return () => {
      disposed = true;
      abort.abort();
      cancelAnimationFrame(raf);
      teardown?.();
    };
  }, [basePath]);

  return (
    <div
      ref={hostRef}
      role="img"
      aria-label="Interactive lanyard pass for Shahriar Srabon. Drag to swing it, click to flip it."
      tabIndex={0}
      className={`relative select-none ${className}`}
      style={{ outline: "none" }}
    />
  );
}
