"use client";

import Image from "next/image";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

const smooth = (t: number) => t * t * (3 - 2 * t);

const cubic = (a: number, b: number, c: number, d: number, t: number) => {
  const u = 1 - t;
  return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
};

/* The strap is a 16-segment rope simulated at 120 Hz, the same shape as a
   real lanyard: pinned at the nav, a little slack, and enough give to stretch
   when someone pulls the pass off the bar. */
const NODES = 17;
const SUBDIV = 4;
const STEP = 1 / 120;
const MAX_STRAIN = 8;
const GRAVITY = 2400;
const DAMPING = 0.995;
const ITERATIONS = 10;
const STIFFNESS = 0.9;
/* Intro: the pass enters from the right, roughly level with where it will
   hang, and is reeled home while the lanyard stays hooked to the nav. The
   duration is long enough to read as a swing rather than a glitch. */
const INTRO_MS = 1300;
const INTRO_REACH = 0.28;
const INTRO_MAX_REACH = 360;
const INTRO_LIFT = 40;
/* Upper bound for how far above the hero the nav edge can sit (the hero is
   shorter than this on every supported viewport). */
const RISER = 4000;

/* The setup effect positions the pass before the first paint on the client,
   so reload shows the swing from its entered position instead of flashing at
   rest and then jumping sideways. */
const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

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

/* Structural shapes instead of the app's Profile/Education types, so this
   component stays portable (pass-kit/) and can still receive the live data. */
export type PassProfile = {
  name: string;
  displayName?: string;
  role?: string;
  location?: string;
  email?: string;
  github?: string;
  linkedin?: string;
};

export type PassEducation = {
  institution?: string;
  degree?: string;
  period?: string;
  location?: string;
};

export type PassProps = {
  /* Prefix for the two image URLs. "" means /public root.
     Set to e.g. "/portfolio" if the site is served under a base path. */
  basePath?: string;
  /* Extra class on the stage wrapper, for host layout hooks. */
  className?: string;
  /* Live profile data. Falls back to the card's built-in copy when absent. */
  profile?: PassProfile;
  /* First (or only) education entry, used for the UITS · CSE line. */
  education?: PassEducation | null;
};

const STOP_WORDS = new Set(["of", "and", "the", "in", "for", "at", "on", "&"]);

/* "University of Information Technology & Sciences (UITS)" -> "UITS" */
const acronym = (value: string) => {
  const words = value
    .replace(/&/g, " ")
    .split(/\s+/)
    .filter((word) => word && !STOP_WORDS.has(word.toLowerCase()));
  const letters = words.map((word) => word[0]).join("");
  return (letters.length >= 2 ? letters : value.replace(/\W/g, "")).toUpperCase();
};

const shortenInstitution = (institution?: string) => {
  if (!institution) return "UITS";
  const parenthetical = institution.match(/\(([^)]+)\)/);
  return (parenthetical?.[1] ?? acronym(institution)).toUpperCase();
};

/* "Bachelor of Science in Computer Science & Engineering" -> "CSE" */
const shortenDegree = (degree?: string) => {
  if (!degree) return "CSE";
  const field = degree.includes(" in ") ? degree.split(" in ").pop() ?? degree : degree;
  return acronym(field);
};

/* "Shahriar Hossain Srabon" -> ["SHAHRIAR", "SRABON"] */
const splitName = (name?: string) => {
  const parts = (name ?? "Shahriar Hossain Srabon")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  return [
    (parts[0] ?? "Shahriar").toUpperCase(),
    (parts[parts.length - 1] ?? "Srabon").toUpperCase(),
  ];
};

/* "Full-Stack Developer (MERN)" -> { primary: "FULL-STACK",
   secondary: "DEVELOPER · MERN" }. Splitting after the first word keeps the
   two role lines short, like the reference card, at every card width. */
const splitRole = (role?: string) => {
  const value = (role ?? "Full-Stack Developer (MERN)")
    .trim()
    .replace(/\(([^)]+)\)/g, " · $1")
    .replace(/\s+/g, " ");
  const [first, ...rest] = value.split(" ");
  return {
    primary: (first ?? "Full-Stack").toUpperCase(),
    secondary: rest.join(" ").toUpperCase(),
  };
};

/* "Dhaka, Bangladesh" -> { city: "DHAKA", country: "BANGLADESH" } */
const splitLocation = (location?: string) => {
  const parts = (location ?? "Dhaka, Bangladesh")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  return {
    city: (parts[0] ?? "Dhaka").toUpperCase(),
    country: (parts[parts.length - 1] ?? "Bangladesh").toUpperCase(),
  };
};

const prettyLink = (url?: string) => {
  if (!url) return "";
  return url
    .replace(/^https?:\/\/(www\.)?/, "")
    .replace(/\/$/, "")
    .replace(/^linkedin\.com\/in\/([^/]+).*$/, "linkedin.com/in/$1");
};

export function Pass({
  basePath = "",
  className,
  profile,
  education,
}: PassProps = {}) {
  const cardName = splitName(profile?.name);
  const cardRole = splitRole(profile?.role);
  const cardLocation = splitLocation(profile?.location);
  const eduLine = `${shortenInstitution(education?.institution)} · ${shortenDegree(
    education?.degree
  )}`;
  const legalName = profile?.name ?? "Shahriar Hossain Srabon";
  const email = profile?.email ?? "srabon361@gmail.com";
  const github = prettyLink(profile?.github) || "github.com/Srabon-bot";
  const linkedin =
    prettyLink(profile?.linkedin) || "linkedin.com/in/shahriar-hossain";
  const availability = "Open to junior full-stack roles and internships";
  const stageRef = useRef<HTMLDivElement>(null);
  const hangerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const cardRef = useRef<HTMLButtonElement>(null);
  const bandRef = useRef<SVGPathElement>(null);
  const trimLeftRef = useRef<SVGPathElement>(null);
  const trimRightRef = useRef<SVGPathElement>(null);
  const stitchLeftRef = useRef<SVGPathElement>(null);
  const stitchRightRef = useRef<SVGPathElement>(null);
  const foldLeftRef = useRef<SVGPathElement>(null);
  const foldRightRef = useRef<SVGPathElement>(null);
  const clipRef = useRef<SVGGElement>(null);
  const navClipRef = useRef<SVGRectElement>(null);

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

  useIsomorphicLayoutEffect(() => {
    const stage = stageRef.current;
    const hanger = hangerRef.current;
    const svg = svgRef.current;
    const card = cardRef.current;
    const band = bandRef.current;
    const trimLeft = trimLeftRef.current;
    const trimRight = trimRightRef.current;
    const stitchLeft = stitchLeftRef.current;
    const stitchRight = stitchRightRef.current;
    const foldLeft = foldLeftRef.current;
    const foldRight = foldRightRef.current;
    const clip = clipRef.current;
    const navClip = navClipRef.current;

    if (
      !stage ||
      !hanger ||
      !svg ||
      !card ||
      !band ||
      !trimLeft ||
      !trimRight ||
      !stitchLeft ||
      !stitchRight ||
      !foldLeft ||
      !foldRight ||
      !clip ||
      !navClip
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
    let anchorX = 150;
    let restLen = 190;
    let halfW = 38;

    let points: Node[] = [];
    let theta = 0;
    let omega = 0;
    let drag: DragState | null = null;
    let visible = true;
    let running = false;
    let last = 0;
    let accumulator = 0;
    let raf = 0;

    /* Intro state. `introElapsed` advances with the simulation clock so a
       backgrounded tab pauses the entrance instead of skipping it. */
    let introActive = false;
    let introElapsed = 0;
    let introEase = 0;
    let introFrom: Vec = { x: 0, y: 0 };
    /* Hanger-local y of the sticky nav's bottom edge. The lanyard is pinned
       there, so the strap starts at the visible bar rather than at an
       invisible point inside the hero. */
    let navBottom = 0;
    const navEl = document.querySelector("header.top-bar");
    const refreshNavBottom = () => {
      if (!navEl) {
        navBottom = 0;
        return;
      }
      navBottom =
        navEl.getBoundingClientRect().bottom -
        hanger.getBoundingClientRect().top;
      /* The webbing is clipped at the bar, so it always emerges from a clean
         horizontal edge instead of showing the ribbon's end cap. */
      const y = clamp(navBottom, -RISER, restLen - 40);
      navClip.setAttribute("x", String(-RISER));
      navClip.setAttribute("y", String(y));
      navClip.setAttribute("width", String(width + RISER * 2));
      navClip.setAttribute("height", String(height + RISER * 2));
    };
    /* Keep at least a short leash even when the hero has scrolled so far that
       the bar sits on top of the card. */
    const anchorY = () => clamp(navBottom, -RISER, restLen - 40);

    const measure = () => {
      const hangerRect = hanger.getBoundingClientRect();
      width = hanger.clientWidth || hangerRect.width || 300;
      height = hanger.clientHeight || hangerRect.height || 620;
      cardW = card.offsetWidth || 250;
      cardH = card.offsetHeight || 400;
      cardTop = card.offsetTop || Math.round(height * 0.3);
      anchorX = width / 2;
      restLen = Math.max(48, cardTop);
      halfW = cardW * 0.12;
      svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
      refreshNavBottom();
    };

    const restRope = () => {
      const ay = anchorY();
      points = Array.from({ length: NODES }, (_, index) => {
        const y = ay + ((restLen - ay) * index) / (NODES - 1);
        return { x: anchorX, y, px: anchorX, py: y };
      });
      theta = 0;
      omega = 0;
    };

    /* Intro: place the pass out to the right, roughly level with its resting
       height, then reel it home along an arc. The lanyard stays hooked to the
       nav the whole way, so the entrance follows the strap instead of the card
       sliding in on its own. */
    const seedIntro = () => {
      const ay = anchorY();
      const viewport = window.innerWidth || width;
      const reach = clamp(viewport * INTRO_REACH, 180, INTRO_MAX_REACH);
      introFrom = {
        x: anchorX + reach,
        y: Math.max(ay + 60, restLen - INTRO_LIFT),
      };
      const dx = introFrom.x - anchorX;
      const dy = introFrom.y - ay;
      points = Array.from({ length: NODES }, (_, index) => {
        const t = index / (NODES - 1);
        const y = ay + dy * t;
        /* Leave the pinned end vertically, then ease out to the clip. */
        const x = anchorX + dx * Math.pow(t, 2.2);
        return { x, y, px: x, py: y };
      });
      theta = clamp(
        -Math.atan2(dx, Math.max(1, dy)) * 0.14,
        -0.22,
        0.22
      );
      omega = 0;
      introActive = true;
      introElapsed = 0;
      introEase = 0;
    };

    const grabPoint = (): Vec => {
      if (!drag) return { x: 0, y: 0 };
      return {
        x: Math.cos(theta) * drag.lx - Math.sin(theta) * drag.ly,
        y: Math.sin(theta) * drag.lx + Math.cos(theta) * drag.ly,
      };
    };

    /* The strap runs from the nav anchor to the clip; the clip sits one grab-radius
       back from the pointer. That keeps the grabbed point under the cursor
       and makes the pass swing from its clip instead of sliding. */
    const strapDirection = (): Vec => {
      const ay = anchorY();
      let dx = drag ? drag.pointerX - anchorX : 0;
      let dy = drag ? drag.pointerY - ay : restLen - ay;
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
      const ay = anchorY();
      const dir = strapDirection();
      const radius = Math.hypot(drag.lx, drag.ly);
      const reach = Math.hypot(drag.pointerX - anchorX, drag.pointerY - ay) || 1;
      const free = Math.max(40, restLen - ay);
      const length = clamp(
        reach - radius,
        free * 0.3,
        free * (1 + MAX_STRAIN)
      );

      return {
        x: anchorX + dir.x * length,
        /* Keep the clip below the lanyard's pivot so the strap always leaves
           the nav downward instead of doubling back over the bar. */
        y: Math.max(ay + 24, ay + dir.y * length),
      };
    };

    const step = (dt: number) => {
      const gravity = GRAVITY * dt * dt;
      const ay = anchorY();

      /* The rope is pinned to the nav, not to the hero, so the pivot keeps
         its place at the bar when the page scrolls. */
      points[0].x = anchorX;
      points[0].y = ay;
      points[0].px = anchorX;
      points[0].py = ay;

      if (introActive) {
        introElapsed += dt;
        const p = clamp(introElapsed / (INTRO_MS / 1000), 0, 1);
        /* Accelerate into the sweep and ease into the rest spot. The quad
           curve moves sooner than a cubic, so the entrance does not sit
           still for the first quarter second. */
        introEase =
          p < 0.5
            ? 2 * p * p
            : 1 - Math.pow(-2 * p + 2, 2) / 2;
        if (p >= 1) introActive = false;
      }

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

      if (introActive) {
        /* Drive the clip along the entrance arc. The previous driven point
           becomes its velocity so the handoff to the spring is smooth. */
        const prevX = end.x;
        const prevY = end.y;
        const sag = Math.sin(Math.PI * introEase) * 14;
        end.x = anchorX + (introFrom.x - anchorX) * (1 - introEase);
        end.y = introFrom.y + (restLen - introFrom.y) * introEase + sag;
        end.px = prevX;
        end.py = prevY;
      } else if (drag) {
        const target = hingeTarget();
        end.x += (target.x - end.x) * 0.6;
        end.y += (target.y - end.y) * 0.6;
        /* The hand sets the position; it must not bank a velocity that fires
           the strap across the screen the moment you let go. */
        end.px = end.x;
        end.py = end.y;
      } else {
        /* The strap is elastic: pull it past its resting length and it draws
           the clip back under the bar, with a little overshoot. A damped spring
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

      /* The ribbon is as long as the clip is from the nav anchor, so pulling the
         pass visibly stretches the strap instead of sliding it. */
      const span = Math.hypot(end.x - anchorX, end.y - ay);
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

      /* While the pass is entering, lay the webbing on a clean curve instead
         of letting the solver bunch it at the pivot. The curve leaves the nav
         vertically and eases out to the clip, so every frame of the entrance
         reads as one continuous strap. */
      if (introActive) {
        const reachX = end.x - anchorX;
        const drop = end.y - ay;
        for (let i = 0; i < NODES; i += 1) {
          const t = i / (NODES - 1);
          const y = ay + drop * t;
          const x = anchorX + reachX * Math.pow(t, 2.2);
          points[i].x = x;
          points[i].y = y;
          points[i].px = x;
          points[i].py = y;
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
    };

    const sampleRope = () => {
      const samples: Vec[] = [];

      /* Continue the ribbon a short way above the pivot along the strap's own
         tangent, then turn it upright. The extra length sits behind the nav
         (and under the clip) so the visible top is cut by the bar instead of
         showing the ribbon's end cap. */
      const anchor = points[0];
      const next = points[1];
      const alen = Math.hypot(anchor.x - next.x, anchor.y - next.y) || 1;
      const ux = (anchor.x - next.x) / alen;
      const uy = (anchor.y - next.y) / alen;
      const ext = 120;
      const tip = { x: anchor.x, y: anchor.y - ext };
      const c1 = { x: anchor.x + ux * ext * 0.35, y: anchor.y + uy * ext * 0.35 };
      const c2 = { x: anchor.x, y: anchor.y - ext * 0.72 };
      const above: Vec[] = [];
      for (let k = 1; k <= 8; k += 1) {
        const t = k / 8;
        above.push({
          x: cubic(anchor.x, c1.x, c2.x, tip.x, t),
          y: cubic(anchor.y, c1.y, c2.y, tip.y, t),
        });
      }
      samples.push(...above.reverse());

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
      const ay = anchorY();
      const free = Math.max(40, restLen - ay);
      const span = Math.hypot(
        points[NODES - 1].x - anchorX,
        points[NODES - 1].y - ay
      );
      const squash =
        1 - Math.min(0.18, Math.max(0, span / free - 1) * 0.16);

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
           a fixed length so a short leash does not kink. Measure from the
           actual clip so the rise above the nav does not dilute it. */
        const tail = samples[total];
        const fromEnd = Math.hypot(tail.x - samples[i].x, tail.y - samples[i].y);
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

      /* No translateZ or depth tilt here: pulling the pass must not scale or
         warp it. The card is a rigid prop and keeps its exact size while it
         swings. */
      card.style.transform = `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(
        2
      )}px, 0) rotate(${theta.toFixed(4)}rad)`;
    };

    const render = () => {
      renderRope();
      renderCard();
    };

    const settled = () => {
      if (drag || introActive) return false;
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
        Math.abs(omega) < 0.0008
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
      introActive = false;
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
        introActive = false;
        restRope();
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

    /* The nav is sticky, so its edge moves relative to the hanger while the
       page scrolls. Keep the measured edge current for the next drag frame. */
    const onScroll = () => refreshNavBottom();

    const resizeObserver = new ResizeObserver(() => {
      const previous = restLen;
      measure();
      if (Math.abs(previous - restLen) < 0.5) {
        renderRope();
        renderCard();
        return;
      }
      restRope();
      introActive = false;
      if (!reducedNow) points[NODES - 1].px -= 0.12;
      render();
    });

    measure();
    restRope();

    if (reducedNow) {
      render();
    } else {
      /* First paint: the pass enters from the right and is reeled home. */
      seedIntro();
      render();
    }

    if (process.env.NODE_ENV === "development") {
      (window as unknown as { __passIntro?: () => void }).__passIntro = () => {
        seedIntro();
        start();
      };
      (window as unknown as { __passDebug?: () => unknown }).__passDebug = () => {
        const end = points[NODES - 1];
        return {
          theta,
          omega,
          span: Math.hypot(
            points[NODES - 1].x - anchorX,
            points[NODES - 1].y - anchorY()
          ),
          anchorY: anchorY(),
          restSpan: restLen - anchorY(),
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
          introActive,
          introEase,
          introElapsed,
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
    window.addEventListener("scroll", onScroll, { passive: true });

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
      window.removeEventListener("scroll", onScroll);
      if (suppressTimer.current) window.clearTimeout(suppressTimer.current);
      if (process.env.NODE_ENV === "development") {
        delete (window as unknown as { __passDebug?: unknown }).__passDebug;
        delete (window as unknown as { __passIntro?: unknown }).__passIntro;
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
              width="7"
              height="7"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(45)"
            >
              <rect width="7" height="7" style={{ fill: "var(--pass-strap)" }} />
              <path
                d="M0 0V7"
                fill="none"
                style={{ stroke: "var(--pass-stitch)" }}
                strokeWidth="1.4"
                opacity="0.28"
              />
              <path
                d="M3.5 0V7"
                fill="none"
                style={{ stroke: "var(--pass-fold)" }}
                strokeWidth="1"
                opacity="0.4"
              />
            </pattern>
            <linearGradient id="pass-metal" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" style={{ stopColor: "var(--pass-band)" }} />
              <stop offset="0.28" style={{ stopColor: "var(--color-surface-2)" }} />
              <stop offset="0.54" style={{ stopColor: "var(--color-ink)" }} />
              <stop offset="0.76" style={{ stopColor: "var(--color-surface-2)" }} />
              <stop offset="1" style={{ stopColor: "var(--color-ink)" }} />
            </linearGradient>
            <clipPath id="pass-nav-clip" clipPathUnits="userSpaceOnUse">
              <rect
                ref={navClipRef}
                x="-4000"
                y="0"
                width="8400"
                height="9000"
              />
            </clipPath>
          </defs>

          <g clipPath="url(#pass-nav-clip)">
          <path
            ref={bandRef}
            d="M120 -400 H180 V620 H120 Z"
            fill="url(#pass-webbing)"
          />
          <path
            ref={foldLeftRef}
            d="M120 -400 V620"
            fill="none"
            style={{ stroke: "var(--pass-fold)" }}
            strokeWidth="1.6"
            opacity="0.65"
          />
          <path
            ref={foldRightRef}
            d="M180 -400 V620"
            fill="none"
            style={{ stroke: "var(--pass-fold)" }}
            strokeWidth="1.6"
            opacity="0.65"
          />
          <path
            ref={trimLeftRef}
            d="M120 -400 V620"
            fill="none"
            style={{ stroke: "var(--pass-band)" }}
            strokeWidth="2"
            opacity="0.95"
          />
          <path
            ref={trimRightRef}
            d="M180 -400 V620"
            fill="none"
            style={{ stroke: "var(--pass-band)" }}
            strokeWidth="2"
            opacity="0.95"
          />
          <path
            ref={stitchLeftRef}
            d="M128 -400 V620"
            fill="none"
            style={{ stroke: "var(--pass-stitch)" }}
            strokeWidth="1"
            strokeDasharray="4 4"
          />
          <path
            ref={stitchRightRef}
            d="M172 -400 V620"
            fill="none"
            style={{ stroke: "var(--pass-stitch)" }}
            strokeWidth="1"
            strokeDasharray="4 4"
          />
          </g>

          <g ref={clipRef} transform="translate(150 240)">
            <rect
              x="-30"
              y="-19"
              width="60"
              height="25"
              rx="4"
              fill="url(#pass-metal)"
            />
            <rect x="-30" y="-19" width="60" height="4" style={{ fill: "var(--color-bg)" }} opacity="0.32" />
            <rect x="-30" y="-2" width="60" height="3" style={{ fill: "var(--color-bg)" }} opacity="0.5" />
            <rect x="-26" y="-12" width="52" height="2.6" rx="1.3" style={{ fill: "var(--pass-band)" }} opacity="0.65" />
            <circle cx="-21" cy="-6" r="2.1" style={{ fill: "var(--pass-band)" }} opacity="0.9" />
            <circle cx="21" cy="-6" r="2.1" style={{ fill: "var(--pass-band)" }} opacity="0.9" />
          </g>
        </svg>

        <button
          className="pass-card"
          ref={cardRef}
          type="button"
          onClick={handleFlip}
          aria-pressed={flipped}
          aria-label={`${legalName}'s field pass. Activate to flip between the portrait and contact details.`}
        >
          <span
            className="pass-flip"
            style={{ transform: flipped ? "rotateY(180deg)" : "rotateY(0deg)" }}
          >
            <span className="pass-face pass-front">
              <span className="pass-band" aria-hidden="true" />

              <span className="pass-photo">
                <Image
                  src={`${basePath}/srabon-pass.webp`}
                  alt={`Portrait of ${legalName}`}
                  fill
                  sizes="(max-width: 700px) 210px, (max-width: 1000px) 220px, 280px"
                  priority
                  draggable={false}
                />
              </span>

              <span className="pass-copy">
                <span className="pass-copy-main">
                  <span className="pass-name">
                    {cardName[0]}
                    <br />
                    {cardName[1]}
                  </span>
                  <span className="pass-role">
                    <span>{cardRole.primary}</span>
                    {cardRole.secondary && <span>{cardRole.secondary}</span>}
                  </span>
                  <span className="pass-rule" aria-hidden="true" />
                </span>

                <span className="pass-meta">
                  <span>{eduLine}</span>
                  <span>{cardLocation.country}</span>
                </span>
              </span>

              <span className="pass-foot">
                <span className="pass-foot-rule" aria-hidden="true" />
                <span className="pass-id">ID / 001</span>
                <span className="pass-dots" aria-hidden="true" />
              </span>
            </span>

            <span className="pass-face pass-back">
              <span className="pass-back-inner">
                <span className="pass-back-head">
                  <span>Return to</span>
                  <span className="pass-back-id">ID / 001</span>
                </span>

                <span className="pass-back-block pass-back-contact">
                  <span className="pass-email">{email}</span>
                  <span className="pass-location">
                    {cardLocation.city} · {cardLocation.country}
                  </span>
                </span>

                <span className="pass-back-block">
                  <span className="pass-back-label">Dossier</span>
                  <span className="pass-dossier-grid">
                    <span className="pass-dossier-item pass-dossier-wide">
                      <span className="pass-dossier-key">Name</span>
                      <span className="pass-dossier-val">{legalName}</span>
                    </span>
                    <span className="pass-dossier-item">
                      <span className="pass-dossier-key">Education</span>
                      <span className="pass-dossier-val">{eduLine}</span>
                      {education?.period && (
                        <span className="pass-dossier-sub">
                          {education.period}
                        </span>
                      )}
                    </span>
                    <span className="pass-dossier-item">
                      <span className="pass-dossier-key">Based</span>
                      <span className="pass-dossier-val">
                        {profile?.location ?? "Dhaka, Bangladesh"}
                      </span>
                    </span>
                  </span>
                </span>

                <span className="pass-back-block">
                  <span className="pass-back-label">Status</span>
                  <span className="pass-status">{availability}</span>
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
                    {github && <span>{github}</span>}
                    {linkedin && <span>{linkedin}</span>}
                  </span>
                </span>

                <span className="pass-back-foot">
                  <span>{legalName}</span>
                  <span>Dhaka · 2026</span>
                </span>
              </span>
            </span>
          </span>
        </button>
      </div>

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
