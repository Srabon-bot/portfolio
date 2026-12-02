"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

const smooth = (t: number) => t * t * (3 - 2 * t);

/* The strap is a 16-segment rope simulated at 120 Hz, the same shape as a
   real lanyard: pinned above the fold, a little slack, and enough give to
   stretch when someone pulls the pass off the hook. */
const NODES = 17;
const SUBDIV = 4;
const STEP = 1 / 120;
const MAX_STRAIN = 8;
const GRAVITY = 2400;
const DAMPING = 0.995;
const ITERATIONS = 10;
const STIFFNESS = 0.9;

type Node = { x: number; y: number; px: number; py: number };
type Vec = { x: number; y: number };

type DragState = {
  id: number;
  /* Where the pointer grabbed the card, in card-local units measured from
     the top-centre hinge. Rotating this by the card's angle keeps the grab
     point glued to the pointer. */
  lx: number;
  ly: number;
  pointerX: number;
  pointerY: number;
  startX: number;
  startY: number;
  travelX: number;
  travelY: number;
  moved: boolean;
  downAt: number;
};

const catmull = (a: number, b: number, c: number, d: number, t: number) => {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * b +
      (-a + c) * t +
      (2 * a - 5 * b + 4 * c - d) * t2 +
      (-a + 3 * b - 3 * c + d) * t3)
  );
};

const polyline = (points: Vec[]) => {
  let d = "";
  for (let i = 0; i < points.length; i += 1) {
    d += `${i === 0 ? "M" : "L"}${points[i].x.toFixed(2)} ${points[i].y.toFixed(
      2
    )}`;
  }
  return d;
};

export type PassProps = {
  /* Prefix for the three image URLs. "" means /public root.
     Set to e.g. "/portfolio" if the site is served under a base path. */
  basePath?: string;
  /* Extra class on the stage wrapper, for host layout hooks. */
  className?: string;
};

export function Pass({ basePath = "", className }: PassProps = {}) {
  const stageRef = useRef<HTMLDivElement>(null);
  const hangerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const cardRef = useRef<HTMLButtonElement>(null);
  const shadowRef = useRef<HTMLDivElement>(null);
  const bandRef = useRef<SVGPathElement>(null);
  const trimLeftRef = useRef<SVGPathElement>(null);
  const trimRightRef = useRef<SVGPathElement>(null);
  const stitchLeftRef = useRef<SVGPathElement>(null);
  const stitchRightRef = useRef<SVGPathElement>(null);
  const foldLeftRef = useRef<SVGPathElement>(null);
  const foldRightRef = useRef<SVGPathElement>(null);
  const patchRef = useRef<SVGGElement>(null);
  const clipRef = useRef<SVGGElement>(null);

  const [flipped, setFlipped] = useState(false);
  const [reduced, setReduced] = useState(false);
  const flippedRef = useRef(false);
  const suppressClick = useRef(false);
  const suppressTimer = useRef<number | null>(null);
  const wakeRef = useRef<(() => void) | null>(null);
  const flipNowRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    flippedRef.current = flipped;
  }, [flipped]);

  useEffect(() => {
    const stage = stageRef.current;
    const hanger = hangerRef.current;
    const svg = svgRef.current;
    const card = cardRef.current;
    const shadow = shadowRef.current;
    const band = bandRef.current;
    const trimLeft = trimLeftRef.current;
    const trimRight = trimRightRef.current;
    const stitchLeft = stitchLeftRef.current;
    const stitchRight = stitchRightRef.current;
    const foldLeft = foldLeftRef.current;
    const foldRight = foldRightRef.current;
    const patch = patchRef.current;
    const clip = clipRef.current;

    if (
      !stage ||
      !hanger ||
      !svg ||
      !card ||
      !shadow ||
      !band ||
      !trimLeft ||
      !trimRight ||
      !stitchLeft ||
      !stitchRight ||
      !foldLeft ||
      !foldRight ||
      !patch ||
      !clip
    ) {
      return;
    }

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reducedNow = motionQuery.matches;
    setReduced(reducedNow);

    /* Geometry, all in the hanger's local pixel space. */
    let width = 300;
    let height = 620;
    let cardW = 250;
    let cardH = 400;
    let cardTop = 190;
    let cardLeft = 25;
    let anchorX = 150;
    let restLen = 190;
    let halfW = 38;
    let shadowW = 200;
    let shadowH = 22;
    let hangerLeft = 0;

    let points: Node[] = [];
    let theta = 0;
    let omega = 0;
    let lift = 0;
    let tiltX = 0;
    let tiltY = 0;
    let tiltVX = 0;
    let tiltVY = 0;
    let drag: DragState | null = null;
    let visible = true;
    let running = false;
    let last = 0;
    let accumulator = 0;
    let raf = 0;

    const measure = () => {
      const stageRect = stage.getBoundingClientRect();
      const hangerRect = hanger.getBoundingClientRect();
      width = hanger.clientWidth || hangerRect.width || 300;
      height = hanger.clientHeight || hangerRect.height || 620;
      cardW = card.offsetWidth || 250;
      cardH = card.offsetHeight || 400;
      cardTop = card.offsetTop || Math.round(height * 0.3);
      cardLeft = card.offsetLeft || (width - cardW) / 2;
      anchorX = width / 2;
      restLen = Math.max(48, cardTop);
      halfW = cardW * 0.12;
      shadowW = cardW;
      shadowH = cardH;
      hangerLeft = hangerRect.left - stageRect.left;
      svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
      shadow.style.width = `${shadowW.toFixed(1)}px`;
      shadow.style.height = `${shadowH.toFixed(1)}px`;
    };

    const restRope = () => {
      points = Array.from({ length: NODES }, (_, index) => {
        const y = (restLen * index) / (NODES - 1);
        return { x: anchorX, y, px: anchorX, py: y };
      });
      theta = 0;
      omega = 0;
    };

    const grabPoint = (): Vec => {
      if (!drag) return { x: 0, y: 0 };
      return {
        x: Math.cos(theta) * drag.lx - Math.sin(theta) * drag.ly,
        y: Math.sin(theta) * drag.lx + Math.cos(theta) * drag.ly,
      };
    };

    /* The strap runs from the hook to the clip; the clip sits one grab-radius
       back from the pointer. That keeps the grabbed point under the cursor
       and makes the pass swing from its clip instead of sliding. */
    const strapDirection = (): Vec => {
      let dx = drag ? drag.pointerX - anchorX : 0;
      let dy = drag ? drag.pointerY : restLen;
      const length = Math.hypot(dx, dy) || 1;
      dx /= length;
      dy /= length;
      if (dy < 0.12) {
        dy = 0.12;
        dx = Math.sign(dx || 1) * Math.sqrt(1 - dy * dy);
      }
      return { x: dx, y: dy };
    };

    const hingeTarget = (): Vec => {
      if (!drag) return { x: anchorX, y: restLen };
      const dir = strapDirection();
      const radius = Math.hypot(drag.lx, drag.ly);
      const reach = Math.hypot(drag.pointerX - anchorX, drag.pointerY) || 1;
      let length = clamp(
        reach - radius,
        restLen * 0.3,
        restLen * (1 + MAX_STRAIN)
      );

      return {
        x: anchorX + dir.x * length,
        y: Math.max(4, dir.y * length),
      };
    };

    const step = (dt: number) => {
      const gravity = GRAVITY * dt * dt;

      for (let i = 1; i < NODES; i += 1) {
        const point = points[i];
        const vx = (point.x - point.px) * DAMPING;
        const vy = (point.y - point.py) * DAMPING;
        point.px = point.x;
        point.py = point.y;
        point.x += vx;
        /* The clip carries the card, so gravity acts on the pass rather than
           on the strap end: the lanyard only springs back when released. */
        point.y += vy + (i === NODES - 1 ? 0 : gravity);
      }

      const end = points[NODES - 1];

      if (drag) {
        const target = hingeTarget();
        end.x += (target.x - end.x) * 0.6;
        end.y += (target.y - end.y) * 0.6;
        /* The hand sets the position; it must not bank a velocity that fires
           the strap across the screen the moment you let go. */
        end.px = end.x;
        end.py = end.y;
      } else {
        /* The strap is elastic: pull it past its resting length and it draws
           the clip back to the hook, with a little overshoot. A damped spring
           keeps the rebound from feeding itself. */
        const velX = end.x - end.px;
        const velY = end.y - end.py;
        end.x += (anchorX - end.x) * 0.0045 - velX * 0.045;
        end.y += (restLen - end.y) * 0.0045 - velY * 0.045;
        if (end.y < 5) {
          end.y = 5;
          end.py = 5;
        }
      }

      /* The ribbon is as long as the clip is from the hook, so pulling the
         pass visibly stretches the strap instead of sliding it. */
      const span = Math.hypot(end.x - anchorX, end.y);
      const segLen = Math.max(24, span) / (NODES - 1);

      /* The anchor and the clip are driven points; the rope between them
         carries the curve. Solving both ends as fixed keeps the pass's weight
         from stretching the strap while it hangs. */
      const isPinned = (index: number) => index === 0 || index === NODES - 1;

      for (let iteration = 0; iteration < ITERATIONS; iteration += 1) {
        for (let i = 0; i < NODES - 1; i += 1) {
          const a = points[i];
          const b = points[i + 1];
          const wa = isPinned(i) ? 0 : 0.5;
          const wb = isPinned(i + 1) ? 0 : 0.5;
          const ws = wa + wb;
          if (!ws) continue;
          let dx = b.x - a.x;
          let dy = b.y - a.y;
          const distance = Math.hypot(dx, dy) || 0.0001;
          const correction = ((distance - segLen) / distance) * STIFFNESS;
          dx *= correction;
          dy *= correction;
          a.x += (dx * wa) / ws;
          a.y += (dy * wa) / ws;
          b.x -= (dx * wb) / ws;
          b.y -= (dy * wb) / ws;
        }

        /* A weak bend constraint stops the ribbon folding back on itself. */
        for (let i = 0; i < NODES - 2; i += 1) {
          const a = points[i];
          const b = points[i + 2];
          const wa = isPinned(i) ? 0 : 0.5;
          const wb = isPinned(i + 2) ? 0 : 0.5;
          const ws = wa + wb;
          if (!ws) continue;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const distance = Math.hypot(dx, dy) || 0.0001;
          const correction =
            ((distance - segLen * 2) / distance) * 0.03 * STIFFNESS;
          a.x += (dx * correction * wa) / ws;
          a.y += (dy * correction * wa) / ws;
          b.x -= (dx * correction * wb) / ws;
          b.y -= (dy * correction * wb) / ws;
        }
      }

      /* Hanging free, the card settles level under the clip and only drifts
         with the strap. Grabbed away from the centre, the card turns to put
         the grabbed point where the hand is, which is what gives the pass its
         weight. */
      const tail = points[NODES - 1];
      const lean =
        -Math.atan2(tail.x - anchorX, Math.max(1, tail.y)) * 0.14;
      let targetAngle = clamp(lean, -0.22, 0.22);
      let stiffness = 0.085;

      if (drag) {
        const radius = Math.hypot(drag.lx, drag.ly);
        const weight = clamp((radius - 34) / 80, 0, 1);
        if (weight > 0) {
          const dir = strapDirection();
          const grabAngle = Math.atan2(drag.ly, drag.lx);
          let want = Math.atan2(dir.y, dir.x) - grabAngle;
          while (want > Math.PI) want -= Math.PI * 2;
          while (want < -Math.PI) want += Math.PI * 2;
          want = clamp(want, -0.78, 0.78);
          targetAngle = (1 - weight) * targetAngle + weight * want;
        }
        stiffness = 0.12;
      }

      omega += (targetAngle - theta) * stiffness;
      omega *= drag ? 0.86 : 0.9;
      theta += omega;

      /* Depth tilt: a corner pulled off the card leans toward the viewer. */
      const targetTiltX = drag ? clamp(drag.travelY / 260, -1, 1) * 0.2 : 0;
      const targetTiltY = drag ? clamp(-drag.travelX / 260, -1, 1) * 0.3 : 0;
      tiltVX += (targetTiltX - tiltX) * (drag ? 0.16 : 0.07);
      tiltVX *= 0.86;
      tiltX += tiltVX;
      tiltVY += (targetTiltY - tiltY) * (drag ? 0.16 : 0.07);
      tiltVY *= 0.86;
      tiltY += tiltVY;

      const targetLift = drag ? 34 : 0;
      lift += (targetLift - lift) * 0.14;

    };

    const sampleRope = () => {
      const samples: Vec[] = [];
      for (let i = 0; i < NODES - 1; i += 1) {
        const p0 = points[Math.max(0, i - 1)];
        const p1 = points[i];
        const p2 = points[i + 1];
        const p3 = points[Math.min(NODES - 1, i + 2)];
        for (let s = 0; s < SUBDIV; s += 1) {
          const t = s / SUBDIV;
          samples.push({
            x: catmull(p0.x, p1.x, p2.x, p3.x, t),
            y: catmull(p0.y, p1.y, p2.y, p3.y, t),
          });
        }
      }
      const end = points[NODES - 1];
      const prev = points[NODES - 2];
      const len = Math.hypot(end.x - prev.x, end.y - prev.y) || 1;
      /* Run the ribbon a little past the clip so the card's top edge covers
         the join and the strap reads as threaded through the holder. */
      samples.push({
        x: end.x + ((end.x - prev.x) / len) * halfW * 0.7,
        y: end.y + ((end.y - prev.y) / len) * halfW * 0.7,
      });
      return samples;
    };

    const ribbon = (samples: Vec[]) => {
      const left: Vec[] = [];
      const right: Vec[] = [];
      const sides: Vec[] = [];
      const total = samples.length - 1;
      const span = Math.hypot(
        points[NODES - 1].x - anchorX,
        points[NODES - 1].y
      );
      const squash =
        1 - Math.min(0.18, Math.max(0, span / restLen - 1) * 0.16);

      for (let i = 0; i <= total; i += 1) {
        const a = samples[Math.max(0, i - 1)];
        const b = samples[Math.min(total, i + 1)];
        let tx = b.x - a.x;
        let ty = b.y - a.y;
        const len = Math.hypot(tx, ty) || 1;
        tx /= len;
        ty /= len;

        /* Across the strap the width direction is horizontal at the anchor
           and level with the card's top edge at the clip. The blend runs over
           a fixed length so a short leash does not kink. */
        const fromEnd = (1 - i / total) * span;
        const e = smooth(clamp(1 - fromEnd / 96, 0, 1));
        const cx = 1 + (Math.cos(theta) - 1) * e;
        const cy = Math.sin(theta) * e;
        const dot = cx * tx + cy * ty;
        let sx = cx - tx * dot;
        let sy = cy - ty * dot;
        const sl = Math.hypot(sx, sy) || 1;
        sx /= sl;
        sy /= sl;
        sides.push({ x: sx, y: sy });

        const half = halfW * squash;
        left.push({ x: samples[i].x + sx * half, y: samples[i].y + sy * half });
        right.push({ x: samples[i].x - sx * half, y: samples[i].y - sy * half });
      }

      return { left, right, sides };
    };

    const renderRope = () => {
      const samples = sampleRope();
      const { left, right, sides } = ribbon(samples);
      const total = left.length - 1;

      let outline = polyline(left);
      const reverseRight = right.slice().reverse();
      for (const point of reverseRight) {
        outline += `L${point.x.toFixed(2)} ${point.y.toFixed(2)}`;
      }
      band.setAttribute("d", `${outline}Z`);

      trimLeft.setAttribute("d", polyline(left));
      trimRight.setAttribute("d", polyline(right));

      const inset = Math.max(2.4, halfW * 0.14);
      const stitchLeftPts: Vec[] = [];
      const stitchRightPts: Vec[] = [];
      const foldLeftPts: Vec[] = [];
      const foldRightPts: Vec[] = [];
      for (let i = 0; i <= total; i += 1) {
        const { x: sx, y: sy } = sides[i];
        stitchLeftPts.push({
          x: left[i].x - sx * inset,
          y: left[i].y - sy * inset,
        });
        stitchRightPts.push({
          x: right[i].x + sx * inset,
          y: right[i].y + sy * inset,
        });
        foldLeftPts.push({
          x: left[i].x - sx * inset * 0.5,
          y: left[i].y - sy * inset * 0.5,
        });
        foldRightPts.push({
          x: right[i].x + sx * inset * 0.5,
          y: right[i].y + sy * inset * 0.5,
        });
      }
      stitchLeft.setAttribute("d", polyline(stitchLeftPts));
      stitchRight.setAttribute("d", polyline(stitchRightPts));
      foldLeft.setAttribute("d", polyline(foldLeftPts));
      foldRight.setAttribute("d", polyline(foldRightPts));

      /* Woven label, at 42% down the strap. */
      const labelIndex = Math.round(total * 0.42);
      const anchor = samples[labelIndex];
      const side = sides[labelIndex];
      const angle = (Math.atan2(side.y, side.x) * 180) / Math.PI;
      const scale = (halfW * 2) / 48;
      patch.setAttribute(
        "transform",
        `translate(${anchor.x.toFixed(2)} ${anchor.y.toFixed(
          2
        )}) rotate(${angle.toFixed(2)}) scale(${scale.toFixed(3)}) translate(-16 -9)`
      );

      /* Swivel clip at the hinge, turned with the card. */
      const end = points[NODES - 1];
      clip.setAttribute(
        "transform",
        `translate(${end.x.toFixed(2)} ${end.y.toFixed(
          2
        )}) rotate(${((theta * 180) / Math.PI).toFixed(2)}) scale(${(
          (halfW * 2) /
          48
        ).toFixed(3)})`
      );
    };

    const renderCard = () => {
      const end = points[NODES - 1];
      const dx = end.x - anchorX;
      const dy = end.y - restLen;

      card.style.transform = `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(
        2
      )}px, ${lift.toFixed(2)}px) rotateX(${tiltX.toFixed(
        4
      )}rad) rotateY(${tiltY.toFixed(4)}rad) rotate(${theta.toFixed(4)}rad)`;

      const pivotX = hangerLeft + cardLeft + cardW / 2 + dx;
      const pivotY = cardTop + dy;
      /* Card-shaped cast shadow, offset like the reference light. */
      const shadowX = 16;
      const shadowY = 18;
      shadow.style.transform = `translate3d(${
        (pivotX - shadowW / 2 + shadowX).toFixed(1)
      }px, ${(pivotY - shadowH / 2 + shadowY).toFixed(1)}px, 0) rotate(${theta}rad)`;
      shadow.style.opacity = String(clamp(0.16 - lift / 500, 0.05, 0.16));
    };

    const render = () => {
      renderRope();
      renderCard();
    };

    const settled = () => {
      if (drag) return false;
      let motion = 0;
      for (const point of points) {
        motion = Math.max(
          motion,
          Math.abs(point.x - point.px),
          Math.abs(point.y - point.py)
        );
      }
      return (
        motion < 0.05 &&
        Math.abs(theta) < 0.003 &&
        Math.abs(omega) < 0.0008 &&
        Math.abs(tiltX) < 0.001 &&
        Math.abs(tiltY) < 0.001 &&
        Math.abs(tiltVX) < 0.002 &&
        Math.abs(tiltVY) < 0.002 &&
        lift < 0.2
      );
    };

    const tick = (now: number) => {
      if (!last) last = now;
      let delta = (now - last) / 1000;
      last = now;
      /* A backgrounded tab or a dropped frame must not launch the rope. */
      if (delta > 0.08) delta = 0.08;
      accumulator += delta;

      let guard = 0;
      while (accumulator >= STEP && guard < 8) {
        step(STEP);
        accumulator -= STEP;
        guard += 1;
      }
      if (guard >= 8) accumulator = 0;

      render();

      if (settled()) {
        restRope();
        lift = 0;
        tiltX = 0;
        tiltY = 0;
        tiltVX = 0;
        tiltVY = 0;
        render();
        running = false;
        return;
      }

      if (!visible) {
        running = false;
        return;
      }

      raf = requestAnimationFrame(tick);
    };

    const start = () => {
      if (running || reducedNow || !visible) return;
      running = true;
      last = performance.now();
      accumulator = 0;
      raf = requestAnimationFrame(tick);
    };

    const stop = () => {
      running = false;
      cancelAnimationFrame(raf);
    };

    wakeRef.current = start;

    const pointerToLocal = (event: PointerEvent) => {
      const rect = hanger.getBoundingClientRect();
      return {
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
      };
    };

    const onPointerDown = (event: PointerEvent) => {
      if (reducedNow || event.button !== 0 || drag) {
        return;
      }
      const hinge = points[NODES - 1];
      const pointer = pointerToLocal(event);
      const wx = pointer.x - hinge.x;
      const wy = pointer.y - hinge.y;
      const cos = Math.cos(-theta);
      const sin = Math.sin(-theta);
      drag = {
        id: event.pointerId,
        lx: wx * cos - wy * sin,
        ly: wx * sin + wy * cos,
        pointerX: pointer.x,
        pointerY: pointer.y,
        startX: pointer.x,
        startY: pointer.y,
        travelX: 0,
        travelY: 0,
        moved: false,
        downAt: performance.now(),
      };
      card.setPointerCapture(event.pointerId);
      card.style.cursor = "grabbing";
      start();
    };

    const onPointerMove = (event: PointerEvent) => {
      if (!drag || event.pointerId !== drag.id) return;

      /* The pointer can travel the whole window; the pass follows it there. */
      const pointer = pointerToLocal(event);
      const rect = hanger.getBoundingClientRect();
      const pointerX = clamp(
        pointer.x,
        6 - rect.left,
        window.innerWidth - 6 - rect.left
      );
      const pointerY = clamp(
        pointer.y,
        6 - rect.top,
        window.innerHeight - 6 - rect.top
      );

      const dx = pointerX - drag.pointerX;
      const dy = pointerY - drag.pointerY;
      drag.pointerX = pointerX;
      drag.pointerY = pointerY;
      drag.travelX = clamp(pointerX - drag.startX, -420, 420);
      drag.travelY = clamp(pointerY - drag.startY, -420, 420);
      if (Math.hypot(drag.travelX, drag.travelY) > 5) drag.moved = true;

      /* Pulling a point away from the hinge adds torque: drag the bottom
         corner sideways and the whole pass turns with you. */
      const local = grabPoint();
      omega = clamp(
        omega + ((local.y * dx - local.x * dy) / (cardW * cardH)) * 2.4,
        -0.07,
        0.07
      );

      start();
    };

    const armSuppress = () => {
      suppressClick.current = true;
      if (suppressTimer.current) window.clearTimeout(suppressTimer.current);
      suppressTimer.current = window.setTimeout(() => {
        suppressClick.current = false;
      }, 420);
    };

    const flipNow = () => {
      const next = !flippedRef.current;
      flippedRef.current = next;
      setFlipped(next);
      start();
    };

    flipNowRef.current = flipNow;

    const onPointerUp = (event: PointerEvent) => {
      if (!drag || event.pointerId !== drag.id) return;
      const held = performance.now() - drag.downAt;
      const tapped = !drag.moved && held < 350;
      drag = null;
      card.style.cursor = "";
      if (tapped) {
        armSuppress();
        flipNow();
      } else {
        armSuppress();
      }
      start();
    };

    const onMotionChange = () => {
      reducedNow = motionQuery.matches;
      setReduced(reducedNow);
      if (reducedNow) {
        stop();
        drag = null;
        restRope();
        lift = 0;
        tiltX = 0;
        tiltY = 0;
        render();
      } else {
        restRope();
        points[NODES - 1].px -= 0.16;
        render();
        start();
      }
    };

    const observer = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting;
        if (visible) start();
        else stop();
      },
      { threshold: 0.04 }
    );

    const resizeObserver = new ResizeObserver(() => {
      const previous = restLen;
      measure();
      if (Math.abs(previous - restLen) < 0.5) {
        renderRope();
        renderCard();
        return;
      }
      restRope();
      if (!reducedNow) points[NODES - 1].px -= 0.12;
      render();
    });

    measure();
    restRope();

    if (reducedNow) {
      render();
    } else {
      /* A small initial nudge instead of an angled start: the strap is born
         straight and begins to sway on its own. */
      points[NODES - 1].px -= 0.1;
      points[NODES - 2].px -= 0.04;
      render();
    }

    if (process.env.NODE_ENV === "development") {
      (window as unknown as { __passDebug?: () => unknown }).__passDebug = () => {
        const end = points[NODES - 1];
        return {
          theta,
          omega,
          span: Math.hypot(
            points[NODES - 1].x - anchorX,
            points[NODES - 1].y
          ),
          lift,
          tiltX,
          tiltY,
          flipped: flippedRef.current,
          drag: Boolean(drag),
          width,
          height,
          cardW,
          cardH,
          cardTop,
          restLen,
          anchorX,
          hinge: { x: end.x, y: end.y },
          restHinge: { x: anchorX, y: restLen },
          strainCap: MAX_STRAIN,
        };
      };
    }

    card.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
    motionQuery.addEventListener("change", onMotionChange);
    observer.observe(stage);
    resizeObserver.observe(hanger);

    if (!reducedNow) start();

    return () => {
      stop();
      wakeRef.current = null;
      flipNowRef.current = null;
      card.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
      motionQuery.removeEventListener("change", onMotionChange);
      observer.disconnect();
      resizeObserver.disconnect();
      if (suppressTimer.current) window.clearTimeout(suppressTimer.current);
      if (process.env.NODE_ENV === "development") {
        delete (window as unknown as { __passDebug?: unknown }).__passDebug;
      }
    };
  }, []);

  const handleFlip = () => {
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }
    flipNowRef.current?.();
  };

  return (
    <div
      className={className ? `pass-stage ${className}` : "pass-stage"}
      ref={stageRef}
    >
      <div className="pass-hanger" ref={hangerRef}>
        <svg
          className="pass-strap"
          ref={svgRef}
          aria-hidden="true"
          focusable="false"
          viewBox="0 0 300 620"
          preserveAspectRatio="none"
        >
          <defs>
            <pattern
              id="pass-webbing"
              width="256"
              height="256"
              patternUnits="userSpaceOnUse"
            >
              <image
                href={`${basePath}/strap-grain.png`}
                width="256"
                height="256"
                preserveAspectRatio="none"
              />
            </pattern>
            <linearGradient
              id="pass-topfade"
              x1="0"
              y1="0"
              x2="0"
              y2="56"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0" stopColor="#000" />
              <stop offset="0.42" stopColor="#000" />
              <stop offset="1" stopColor="#fff" />
            </linearGradient>
            <mask
              id="pass-topmask"
              maskUnits="userSpaceOnUse"
              x="-2400"
              y="-2400"
              width="5200"
              height="5200"
            >
              <rect
                x="-2400"
                y="-2400"
                width="5200"
                height="5200"
                fill="url(#pass-topfade)"
              />
            </mask>
            <linearGradient id="pass-metal" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" style={{ stopColor: "var(--pass-signal-bright)" }} />
              <stop offset="0.3" style={{ stopColor: "var(--pass-signal)" }} />
              <stop offset="0.54" style={{ stopColor: "var(--pass-ink)" }} />
              <stop offset="0.74" style={{ stopColor: "var(--pass-signal-bright)" }} />
              <stop offset="1" style={{ stopColor: "var(--pass-ink)" }} />
            </linearGradient>
          </defs>

          <g mask="url(#pass-topmask)">
          <path
            ref={bandRef}
            d="M96 0 H204 V163 H96 Z"
            fill="url(#pass-webbing)"
          />
          <path
            ref={foldLeftRef}
            d="M96 0 V163"
            fill="none"
            style={{ stroke: "var(--pass-ink)" }}
            strokeWidth="1.6"
            opacity="0.35"
          />
          <path
            ref={foldRightRef}
            d="M204 0 V163"
            fill="none"
            style={{ stroke: "var(--pass-ink)" }}
            strokeWidth="1.6"
            opacity="0.35"
          />
          <path
            ref={trimLeftRef}
            d="M96 0 V163"
            fill="none"
            style={{ stroke: "var(--pass-signal)" }}
            strokeWidth="2"
            opacity="0.9"
          />
          <path
            ref={trimRightRef}
            d="M204 0 V163"
            fill="none"
            style={{ stroke: "var(--pass-signal)" }}
            strokeWidth="2"
            opacity="0.9"
          />
          <path
            ref={stitchLeftRef}
            d="M104 0 V163"
            fill="none"
            style={{ stroke: "color-mix(in srgb, var(--pass-white) 30%, transparent)" }}
            strokeWidth="1"
            strokeDasharray="4 4"
          />
          <path
            ref={stitchRightRef}
            d="M196 0 V163"
            fill="none"
            style={{ stroke: "color-mix(in srgb, var(--pass-white) 30%, transparent)" }}
            strokeWidth="1"
            strokeDasharray="4 4"
          />
          </g>

          <g ref={patchRef} transform="translate(150 73) translate(-16 -9)">
            <rect x="0" y="0" width="32" height="18" style={{ fill: "var(--pass-white)" }} />
            <rect x="0" y="0" width="32" height="3" style={{ fill: "var(--pass-signal)" }} />
            <text
              x="16"
              y="14"
              textAnchor="middle"
              fontFamily="ui-monospace, monospace"
              fontSize="8"
              fontWeight="700"
              letterSpacing="1"
              fill="var(--pass-ink)"
            >
              SHS
            </text>
          </g>

          <g ref={clipRef}>
            <rect
              x="-30"
              y="-19"
              width="60"
              height="25"
              rx="4"
              fill="url(#pass-metal)"
            />
            <rect x="-30" y="-19" width="60" height="4" style={{ fill: "var(--pass-ink)" }} opacity="0.32" />
            <rect x="-30" y="-2" width="60" height="3" style={{ fill: "var(--pass-ink)" }} opacity="0.5" />
            <rect x="-26" y="-12" width="52" height="2.6" rx="1.3" style={{ fill: "var(--pass-signal-bright)" }} opacity="0.55" />
            <circle cx="-21" cy="-6" r="2.1" style={{ fill: "var(--pass-signal-bright)" }} opacity="0.8" />
            <circle cx="21" cy="-6" r="2.1" style={{ fill: "var(--pass-signal-bright)" }} opacity="0.8" />
          </g>
        </svg>

        <button
          className="pass-card"
          ref={cardRef}
          type="button"
          onClick={handleFlip}
          aria-pressed={flipped}
          aria-label="Srabon's field pass. Activate to flip between the portrait and contact details."
        >
          <span
            className="pass-flip"
            style={{ transform: flipped ? "rotateY(180deg)" : "rotateY(0deg)" }}
          >
            <span className="pass-face pass-front">
              <span className="pass-frame" aria-hidden="true" />
              <span className="pass-top">
                <span className="pass-brand">
                  <span className="pass-mark">SHS</span>
                  <span className="pass-label">Field Pass</span>
                </span>
                <span>SHS–26–001</span>
              </span>

              <span className="pass-photo">
                <Image
                  src={`${basePath}/srabon-pass.webp`}
                  alt="Portrait of Shahriar Hossain Srabon"
                  fill
                  sizes="(max-width: 700px) 210px, (max-width: 1000px) 220px, 280px"
                  priority
                  draggable={false}
                />
              </span>

              <span className="pass-identity">
                <span className="pass-name">Srabon</span>
                <span className="pass-role">Full-stack engineer</span>
              </span>

              <span className="pass-rows">
                <span className="pass-row">
                  <span className="pass-key">Base</span>
                  <span className="pass-val">Dhaka, Bangladesh</span>
                </span>
                <span className="pass-row">
                  <span className="pass-key">Stack</span>
                  <span className="pass-val">MERN · Next.js</span>
                </span>
              </span>
            </span>

            <span className="pass-face pass-back">
              <span className="pass-back-inner">
                <span className="pass-top">
                  <span>Return To</span>
                  <span>SHS–26–001</span>
                </span>

                <span className="pass-block">
                  <span className="pass-back-label">If found</span>
                  <span className="pass-email">srabon361@gmail.com</span>
                  <span className="pass-phone">+880 1995-544201</span>
                </span>

                <span className="pass-block">
                  <span className="pass-back-label">Dossier</span>
                  <span className="pass-dossier-grid">
                    <span className="pass-dossier-item pass-dossier-wide">
                      <span className="pass-dossier-key">Name</span>
                      <span className="pass-dossier-val">
                        Shahriar Hossain Srabon
                      </span>
                    </span>
                    <span className="pass-dossier-item">
                      <span className="pass-dossier-key">Education</span>
                      <span className="pass-dossier-val">B.Sc. CSE — UITS</span>
                      <span className="pass-dossier-sub">2023—2027 · CGPA 3.69</span>
                    </span>
                    <span className="pass-dossier-item">
                      <span className="pass-dossier-key">Languages</span>
                      <span className="pass-dossier-val">
                        Bangla · English · Hindi
                      </span>
                    </span>
                  </span>
                </span>

                <span className="pass-block">
                  <span className="pass-back-label">Status</span>
                  <span className="pass-status">
                    Open to junior full-stack roles and internships
                  </span>
                </span>

                <span className="pass-qr-row">
                  <span className="pass-qr">
                    <Image
                      src={`${basePath}/pass-qr.png`}
                      alt=""
                      width={240}
                      height={240}
                      draggable={false}
                    />
                  </span>
                  <span className="pass-links">
                    <span>github.com/Srabon-bot</span>
                    <span>linkedin.com/in/shahriar-hossain</span>
                    <span>Dhaka · Bangladesh</span>
                  </span>
                </span>

                <span className="pass-back-foot">
                  <span>Property of SHS</span>
                  <span>Dhaka · 2026</span>
                </span>
              </span>
            </span>
          </span>
        </button>
      </div>

      <div className="pass-shadow" ref={shadowRef} aria-hidden="true" />
      <p className="pass-hint">
        <i aria-hidden="true" />
        <span className="pass-hint-drag">
          {reduced ? "" : "Drag anywhere · "}
        </span>
        <span>Tap to flip</span>
      </p>
    </div>
  );
}
