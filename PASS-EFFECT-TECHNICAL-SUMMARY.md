# Portfolio — Hanging ID Pass Effect: Technical Summary

**Purpose:** Concise handoff for another assistant to implement or update the hanging ID pass ("Field Pass") effect in this repo. Read this whole file before touching code.

**Root:** `/home/srabon/Projects/portfolio 2.0`
**Web app:** `/home/srabon/Projects/portfolio 2.0/web` (Next.js App Router)

---

## 1. Tech Stack & Packages

| Layer | Choice |
|-------|--------|
| Repo | npm workspaces monorepo: `web/` + `server/` |
| Framework | Next.js 16 (App Router, Server + Client Components), Turbopack, React 19, TypeScript strict |
| CSS | Tailwind CSS v4 (`@import "tailwindcss"` + `@theme inline`, no `tailwind.config.js`) |
| Animation library | Framer Motion `^14.6.0` (used for hero reveals, drawer, buttons — **not** used by the Pass) |
| Physics / hanging pass | **None** — `Pass.tsx` implements its own Verlet rope physics in plain React + CSS |
| Fonts (via `next/font/google`) | Fredoka (display), Nunito (body), Archivo (pass card only) |
| Icons | Inline SVG only (no icon libraries) |
| Images | `next/image` (fill mode for pass portrait) |
| Other web deps | `@vercel/blob`, `bcryptjs`, `jose`, `mongoose`, `react-icons` |
| Server deps | Express, Mongoose, Cloudinary, Nodemailer, JWT, Zod, etc. |

**Relevant `web/package.json` (excerpt):**
```json
{
  "dependencies": {
    "@vercel/blob": "^2.8.2",
    "bcryptjs": "^2.4.3",
    "framer-motion": "^14.6.0",
    "jose": "^5.10.0",
    "mongoose": "^8.24.7",
    "next": "16.4.6",
    "react": "19.3.0",
    "react-dom": "19.3.0",
    "react-icons": "^5.7.0"
  },
  "devDependencies": {
    "@tailwindcss/turbopack": "^4",
    "tailwindcss": "^4",
    "typescript": "^5"
  }
}
```

**Key notes:**
- `tsconfig.json` explicitly excludes `pass-kit/` (line 33: `"exclude": ["node_modules", "pass-kit"]`). The kit is a reference handoff, not part of the build.
- `pass.css` is imported once in `web/src/app/layout.tsx` (line 18: `import "./pass.css";`).
- No `tailwind.config.js` — Tailwind v4 config lives in `globals.css` (`@theme inline`).
- Theme is class-based (`.dark` on `<html>`), pre-paint via `ThemeBootstrap`; priority `localStorage["theme"]` → OS preference.

---

## 2. Hero & Navbar Structure

### File paths
- Navbar: `web/src/components/ui/TopBar.tsx`
- Hero: `web/src/components/sections/HeroSection.tsx`
- Pass component: `web/src/components/Pass.tsx`
- Pass styles: `web/src/app/pass.css`
- Global theme CSS: `web/src/app/globals.css`
- Layout: `web/src/app/layout.tsx`
- Home page (assembles sections): `web/src/app/page.tsx`

### Navbar (TopBar.tsx)
- Sticky header: `position: sticky; top: 0; z-index: 50` (`z-50`), `border-bottom: 2.5px solid var(--color-ink)`.
- 3-column clay layout: `[SRABON wordmark] | [chapter links — centred] | [Resume]`.
- Chapter links (About, Skills, Works, Contact, etc.) shown inline only at `xl+`; below that a hamburger drawer (`hidden xl:flex` / `xl:hidden`).
- Resume pill: visible `md+`, navigates to `/resume` page.
- ThemeToggle: visible `md+` in bar; also inside the drawer for mobile.
- Hamburger drawer (`< xl`): numbered links `01…05`, Resume pill, email, socials, ThemeToggle. Body scroll locked when open (`document.body.style.overflow = "hidden"`).
- z-index: `z-50` on the bar; the pass stage sits at `z-0` and copy column at `z-10` (see hero below).

### Hero (HeroSection.tsx)
- Section id `hero`, `relative`, `overflow-x-clip`, `lg:min-h-[calc(100dvh-3.5rem)]`, `scrollMarginTop: 4.5rem`.
- Layout: `flex flex-col-reverse lg:grid lg:grid-cols-2 lg:items-center`.
  - Mobile: pass stacks above text (`flex-col-reverse` puts pass first in DOM = top on mobile).
  - Desktop (`lg`): two columns; pass right (`lg:justify-end`), text left.
- Copy column: `relative z-10` (paints *on top* of the pass).
- Pass column: `hero-pass relative z-0 flex w-full justify-center lg:justify-end` — renders `<Pass profile={profile} education={education?.[0] ?? null} />`.
- Hero CTAs (currently **two** buttons: "View projects" primary + "Download resume" secondary — note: PRD §6.2 says exactly ONE CTA "Download Resume", no "Let's talk"/"View projects" button).
- Resume button links directly to `/Shahriar_Hossain_Srabon_Resume.pdf` with `download` attr — **not** via `GET /api/resume` as PRD §6.2 specifies.
- Signature block: LinkedIn/GitHub/Email monogram row at the foot of the text column (every breakpoint).

### z-index contract (from `globals.css` lines 418-426 and pass-kit README §4)
```
pass-stage            → z-index: 0   (paints behind page copy)
hero copy column      → z-index: 10  (relative)
main > section        → z-index: 1   (all sections below hero)
main > footer         → z-index: 1
TopBar (header.top-bar) → z-index: 50
```
**Rule:** Raise copy containers, not a shared ancestor that also contains the pass (or the pass rises with them). Do **not** add `overflow-hidden` to the hero — use `overflow-x: clip` so the card can be dragged over sections below without vertical clipping.

### Theme colors (from `globals.css`, palette C "Neon Night")
Light (`:root`): bg `#FDFEFF`, surface `#FFFFFF`, ink `#02070A`, text `#02070A`, accent `#0297DE` (electric blue), accent-soft `#026FA3`, peach `#FC734D`, sky `#BFD3E0`, mint `#C6D8C0`, lavender `#D9D2E8`.
Dark (`.dark`): bg `#02070A`, surface `#0B1319`, ink `#6E8593`, text `#EAF1F4`, accent `#0297DE`, accent-soft `#5EC8F5`, peach `#FC734D`, sky `#8FB6C9`, mint `#A9C6A2`, lavender `#C6BEDA`.

### Fonts (from `layout.tsx`)
- `--font-fredoka` (Fredoka, variable) — h1–h3, wordmarks.
- `--font-nunito` (Nunito, variable) — body.
- `--font-archivo` (Archivo, variable) — **pass card only** (sharp grotesque so the ID reads like a physical object).
- Pass CSS fonts: `--pass-sans: var(--font-archivo)`, `--pass-mono: var(--font-mono)`.

---

## 3. Existing Card / Physics Code (Full)

### `web/src/components/Pass.tsx` (1,326 lines) — complete verbatim below

This is the **source of truth** for the hanging pass. It is a self-contained, portable Next.js client component.

Key architecture:
- **No animation library.** Physics is a custom Verlet integrator: 17 rope nodes, 16 segments, fixed 120 Hz step (`STEP = 1/120`), gravity `2400`, damping `0.995`, 10 constraint iterations.
- **Card is a rigid body:** transform is `translate3d(...) rotate(...)` only — no scale, no `translateZ`, no depth tilt. Card keeps exact size while swinging (`aspect-ratio: 3/4`).
- **Lanyard is elastic:** strap pinned at the sticky nav's bottom edge (re-measured on load/resize/scroll), clipped at the nav edge so the ribbon emerges from a clean horizontal line. Drag reach clamped to `free × (1 + MAX_STRAIN)` where `MAX_STRAIN = 8`.
- **Intro:** first load places the pass to the right of the nav anchor and reels it home on an eased arc (`INTRO_MS = 1300`). Skipped under `prefers-reduced-motion`.
- **Flip:** tap/click (held < 350 ms, moved < 5 px) toggles `rotateY(180deg)` via CSS transition `700ms cubic-bezier(0.33, 0.04, 0.16, 1)`. Dragging never flips; click after drag suppressed 420 ms.
- **Modes:** desktop mouse/touch drag; keyboard (button, Enter/Space flips); reduced motion (static rope, flip still works); offscreen (IntersectionObserver pauses loop); resize (ResizeObserver remeasures).
- **Dev hooks:** `window.__passIntro()` and `window.__passDebug()` exposed in development only.

### Props (`PassProps`)
```tsx
export type PassProps = {
  basePath?: string;   // prefix for the two image URLs, default ""
  className?: string;  // extra class on .pass-stage
  profile?: PassProfile;   // name, role, location, email, github, linkedin
  education?: PassEducation | null;  // first entry -> UITS · CSE line
};
```

### Content / text on the pass (verbatim from component)
**Front face:**
- Name: `SHAHRIAR / SRABON` (uppercase, split from `profile.name`)
- Role: `FULL-STACK / DEVELOPER · MERN` (from `profile.role`, split after first word)
- Education: `UITS · CSE` (from first education entry)
- Country: `BANGLADESH`
- ID: `ID / 001` (static)
- Portrait: `srabon-pass.webp` (grayscale + contrast filter in dark mode)

**Back face:**
- Header: "Return to" / `ID / 001`
- Contact: `srabon361@gmail.com`, `Dhaka · Bangladesh`
- Dossier: Name = `Shahriar Hossain Srabon`, Education = `UITS · CSE` (+ period if present), Based = `Dhaka, Bangladesh`
- Status: `Open to junior full-stack roles and internships` (static)
- QR row: QR image (`pass-qr.png`) + links `github.com/Srabon-bot`, `linkedin.com/in/shahriar-hossain`
- Footer: `Shahriar Hossain Srabon` / `Dhaka · 2026`

### `web/src/app/pass.css` (572 lines) — complete verbatim below

Self-contained; every token scoped to `.pass-stage`. Tokens map to host theme vars:
- `--pass-card` = `var(--color-surface)`, `--pass-band` = `var(--color-mint)`, `--pass-strap` = `var(--color-ink)`, etc.
- `.pass-stage`: `position: relative; isolation: isolate; min-height: 690px; width: 100%; flex-direction: column; align-items: center`.
- `.pass-hanger`: width `clamp(260px, 25vw, 330px)`, `padding-top` = rope rest length + 64px, `perspective: 1500px`.
- `.pass-card`: `aspect-ratio: 3 / 4; width: 84.5%; transform-origin: 50% 0; transform-style: preserve-3d; touch-action: none; cursor: grab`.
- `.pass-flip`: `transition: transform 700ms cubic-bezier(0.33, 0.04, 0.16, 1)`.
- `.pass-face`: `backface-visibility: hidden`, `border-radius: 18px`, `container-type: inline-size`.
- Responsive: `≤1180px` min-height 0; `≤750px` pass first row; `≤680px` hanger `min(68vw, 248px)`.

### Bugs / behavior issues currently happening (identified from code review)

1. **PRD violation — two hero CTAs instead of one.** `HeroSection.tsx` renders both "View projects" (primary) and "Download resume" (secondary). PRD §6.2 / §15 says exactly one CTA: "Download Resume", no "Let's talk" button, contact reached via top bar + Contact section.
2. **Resume link bypasses the API.** The download button links directly to `/Shahriar_Hossain_Srabon_Resume.pdf` instead of `GET /api/resume` (PRD §8 / §6.2: one-click download via the API redirect, never breaks).
3. **Nav-anchored lanyard dependency on `header.top-bar`.** `Pass.tsx` line 300: `document.querySelector("header.top-bar")`. If the host markup/class changes, the strap pivot breaks.
4. **`suppressClick` race:** `flipNowRef.current?.()` is called both from the pointer-up handler and from `handleFlip` (React onClick). The 420 ms suppression window guards against double-flip, but rapid tap-drag-tap sequences can still desync `flipped` state vs `flippedRef.current`.
5. **Intro can play while offscreen.** `IntersectionObserver` starts the loop only when visible, but `seedIntro()` runs at mount regardless; a backgrounded tab pauses via `delta > 0.08` clamp, not via visibility.
6. **Two font systems mentioned inconsistently.** `STYLE_REPORT.md` §3 lists Fraunces/Inter/JetBrains Mono, but `layout.tsx` actually loads Fredoka/Nunito/Archivo. The pass uses Archivo (correct per kit).
7. **No `scale` guard against host hover transitions.** pass-kit README §10.2 warns that any host `group-hover:scale-*` or transition-transform on ancestors makes the card look stretched while moving. The hero/ProjectCard use Framer Motion `whileHover={{ y: -3 }}` and scale — ensure these don't wrap the pass subtree.
8. **Legacy portrait still referenced elsewhere.** `seed-data.ts` uses `/avatar.jpg` for `avatarUrl`/`photoUrl`; the Pass uses `/srabon-pass.webp`. If the hero is reworked, duplicate portrait assets may diverge.

---

## 4. Assets & Content

### Asset paths (all in `web/public/`)
| Asset | Path | Used by | Notes |
|-------|------|---------|-------|
| Pass portrait | `/srabon-pass.webp` | `Pass.tsx` front face | Cutout with alpha, 900×1061, ~113 KB |
| Pass QR | `/pass-qr.png` | `Pass.tsx` back face | 240×240, `mailto:srabon361@gmail.com` |
| Legacy avatar | `/avatar.jpg` | `seed-data.ts` avatarUrl/photoUrl | Fallback portrait |
| Avatar placeholder | `/avatar-placeholder.jpg` | — | — |
| Resume PDF | `/Shahriar_Hossain_Srabon_Resume.pdf` | Hero download button | Also `.docx` alongside |
| OG image | `/og.png` | `layout.tsx` metadata | Placeholder (see `OG_IMAGE_TODO.txt`) |
| Strap grain | `/strap-grain.png` | — | No longer used (webbing is SVG pattern now) |
| Project screenshots | `/projects/<slug>/` | Project cards | e.g. `/projects/haalkhata/landing.png` |

### Exact text / links wanted on the pass

**Front:**
- Name: `SHAHRIAR SRABON` (two lines, uppercase)
- Role: `FULL-STACK` / `DEVELOPER · MERN` (two lines, uppercase, mono)
- Education: `UITS · CSE`
- Country: `BANGLADESH`
- ID: `ID / 001`

**Back:**
- Header: `Return to` / `ID / 001`
- Contact block: email `srabon361@gmail.com`, location `Dhaka · Bangladesh`
- Dossier: Name → `Shahriar Hossain Srabon`; Education → `UITS · CSE` (+ period); Based → `Dhaka, Bangladesh`
- Status: `Open to junior full-stack roles and internships`
- QR + links: `github.com/Srabon-bot`, `linkedin.com/in/shahriar-hossain`
- Footer: `Shahriar Hossain Srabon` / `Dhaka · 2026`

### Profile data source (seed, used as Pass profile fallback)
`web/src/lib/seed-data.ts` `seedProfile`:
- name: `Shahriar Hossain Srabon`, displayName: `Srabon`
- role: `Full-Stack Developer (MERN)`
- location: `Dhaka, Bangladesh`
- email: `srabon361@gmail.com`
- github: `https://github.com/Srabon-bot`
- linkedin: `https://www.linkedin.com/in/shahriar-hossain-b0589a402/`
- instagram: `https://www.instagram.com/its_srabon_here_/`
- resumeUrl: `/Shahriar_Hossain_Srabon_Resume.pdf`

**Education** (feeds pass `UITS · CSE` line): `University of Information Technology & Sciences (UITS)`, `Bachelor of Science in Computer Science & Engineering`, `March 2023 — January 2027 (Expected)`.

---

## 5. How the Pass is Wired Into the Hero (verbatim integration)

From `HeroSection.tsx` lines 277-283:
```tsx
<div className="hero-pass relative z-0 flex w-full justify-center lg:justify-end">
  <Pass profile={profile} education={education?.[0] ?? null} />
</div>
```

Copy column is `relative z-10 flex flex-col` (line 56). Container wraps both.

From `pass-kit/README.md` §4 (host integration checklist):
1. Replace the old `data-motion` portrait wrapper entirely (not just the `img`) — its `opacity: 0 → 1` / `translateY` reveal would stale the first drag measurements.
2. Do **not** add `overflow-hidden` to the hero; use `overflow-x: clip`, keep Y visible so the card can drag over sections below.
3. Stacking: `relative z-10` on copy, `relative z-0` on pass column; raise content containers, not shared ancestors.
4. Mobile order: pass first in DOM below 750 px (`flex-col-reverse` already handles this).
5. Nav above pass (TopBar already `z-50`, stage at `z-0`).
6. No `transform`/`filter`/`perspective` on pass ancestors (`.pass-hanger` owns `perspective: 1500px`).

---

## 6. Recommended Next Steps for an Implementer

1. Read `pass-kit/README.md` §6 (physics & behaviour), §10 (gotchas), §11 (QA), §13 (troubleshooting) — all still accurate for the in-repo copy.
2. Decide the pass's final hero role: replace the legacy portrait (`/avatar.jpg`) entirely, or keep both.
3. Fix the hero CTA count to one ("Download Resume") per PRD, and route the download through `GET /api/resume` instead of the direct PDF link.
4. Run `pass-kit/scripts/verify.mjs` against `http://localhost:3000` to validate rigidity, drag, flip, a11y modes.
5. Verify z-index/clip contract on mobile widths (360–768px) where the pass stacks above text.