# Field Pass — portable ID-card kit

A self-contained drop-in of the draggable **Field Pass** built for
`portfolio-3.0`: a rigid ID card on an elastic lanyard, hinged at the top,
with real rope physics in the DOM/SVG (text stays crisp). This folder is the
handoff package — code, styles, assets, host-integration notes and a QA
script.

> **2026-12-06 update:** the live hero card was redesigned — 3:4 card,
> minimal editorial type, live profile/education data, a theme-aware sage
> band and a token-driven lanyard. `components/Pass.tsx` and
> `styles/pass.css` in this folder mirror that current design, including
> the nav-anchored lanyard, the right-side intro sweep and the fixed-size
> (no translateZ/tilt) card with no cast shadow;
> `Pass.plain.tsx` remains the legacy standalone variant. The notes below
> describe the original field-pass snapshot where they differ (aspect
> ratio, SHS copy, olive webbing).

- **Source of truth:** `/home/srabon/Projects/portfolio-3.0` @ `ad91345`
- **Target:** `https://portfolio2-0-seven-liart.vercel.app/` (Next.js App
  Router + Tailwind), replacing the static hero portrait.
- **Snapshot date:** 2026-12-02

> **Handoff prompt for the next session**
>
> *"Read `pass-kit/README.md`. Install the Field Pass kit into this repo and
> replace the hero portrait (`alt="Srabon's photo"`, `avatar.jpg`) with
> `<Pass />` per §4. Keep the card rigid, keep the lanyard elastic, run
> `pass-kit/scripts/verify.mjs` and report the results."*

---

## 1. What's in the kit

```
pass-kit/
├─ README.md                     ← you are here
├─ components/
│  ├─ Pass.tsx                   ← Next.js version (next/image + basePath prop)
│  └─ Pass.plain.tsx             ← framework-agnostic React version (plain <img>)
├─ styles/
│  ├─ pass.css                   ← entire pass widget, tokens scoped to .pass-stage
│  └─ hero-integration.css       ← OPTIONAL example host layout / z-index / mobile order
├─ assets/
│  ├─ srabon-pass.webp           ← cutout portrait, 900×1061, alpha, 113 KB
│  └─ pass-qr.png                ← 240×240 mailto QR
├─ examples/
│  └─ HeroExample.tsx            ← minimal hero composition using the pass
├─ preview/
│  ├─ desktop-front.webp         ← screenshots from the source site
│  ├─ desktop-back.webp
│  ├─ drag-over-text.webp
│  └─ mobile.webp
└─ scripts/
   └─ verify.mjs                 ← Playwright QA: rigidity, drag, flip, a11y modes
```

### Preview (source site @ `ad91345`)

| Front | Back |
|---|---|
| ![Pass front](preview/desktop-front.webp) | ![Pass back](preview/desktop-back.webp) |

| Dragged over the hero copy | Mobile (pass first) |
|---|---|
| ![Dragged pass over text](preview/drag-over-text.webp) | ![Pass on mobile](preview/mobile.webp) |

The widget is **plain CSS + React** — no Tailwind classes, no animation
library, no WebGL. The only runtime dependency is React (and `next/image`
in the Next variant).

---

## 2. 60-second install (Next.js App Router)

Assumes the target is the live portfolio (Next.js + Tailwind). Paths are
suggestions; adapt to the repo's structure.

```bash
# 1) component
mkdir -p components/pass
cp pass-kit/components/Pass.tsx components/pass/Pass.tsx

# 2) assets
cp pass-kit/assets/srabon-pass.webp pass-kit/assets/pass-qr.png public/

# 3) styles (global, imported once)
cp pass-kit/styles/pass.css app/pass.css
```

```tsx
// app/layout.tsx — add next to the existing global CSS import
import "./pass.css";
```

```tsx
// wherever the hero lives
import { Pass } from "@/components/pass/Pass";

<div className="hero-pass">
  <Pass />
</div>
```

Then do **§4 (host integration)** — the pass needs a sized column and the
right stacking order. Without it the card works but may render over the
copy or be clipped by the hero.

---

## 3. Detailed install

### 3.1 Copy the component

- **Next.js** → `components/Pass.tsx` (uses `next/image` for the portrait
  and QR). `basePath` prop defaults to `""`.
- **Any other React app** (Vite/CRA/Remix/plain React) →
  `components/Pass.plain.tsx`, rename to `Pass.tsx`. It swaps `next/image`
  for `<img>`; `pass.css` absolutely positions `.pass-photo img` so the
  layout is identical. No image optimisation, which is fine for one 113 KB
  WebP.

### 3.2 Copy the assets

Both images must land in the public root (or under `basePath`):

| File | Used by | Notes |
|---|---|---|
| `srabon-pass.webp` | front portrait | cutout with alpha, 900×1061 |
| `pass-qr.png` | back QR | encodes `mailto:srabon361@gmail.com` |

The webbing is generated from the `--pass-strap` / `--pass-stitch` /
`--pass-fold` tokens (SVG pattern), so `strap-grain.png` is no longer needed.

If the app is served from a sub-path, copy them into
`public/<basePath>/` and pass `<Pass basePath="/<basePath>" />`.

### 3.3 Import the stylesheet once

`pass.css` is global (it defines `.pass-*` classes and two media queries).
Import it in the root layout, or at the top of the hero page if the app
allows per-route global CSS. Do **not** import it inside the component.

Tailwind's preflight is compatible: the pass sets its own `border: 0`,
`background: transparent`, `font: inherit`, `text-align: left` on the
button and every text style on its own classes.

### 3.4 Fonts (optional but recommended)

The pass looks right with Archivo (sans) and JetBrains Mono. If the host
already loads them — or something close — skip this. Otherwise:

```tsx
// app/layout.tsx
import { Archivo, JetBrains_Mono } from "next/font/google";

const archivo = Archivo({
  subsets: ["latin"],
  variable: "--font-archivo",
  display: "swap",
});
const mono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains",
  display: "swap",
});

<html lang="en" className={`${archivo.variable} ${mono.variable}`}>
```

```css
/* app/pass.css — after the imported kit file */
.pass-stage {
  --pass-sans: var(--font-archivo), ui-sans-serif, system-ui, sans-serif;
  --pass-mono: var(--font-jetbrains), ui-monospace, monospace;
}
```

If the fonts are missing, the fallback stacks are already in the kit and
nothing breaks.

---

## 4. Host integration on the live site (Tailwind)

The live hero currently renders the portrait like this (simplified from the
production HTML):

```html
<div data-motion class="flex justify-center lg:justify-end"
     style="opacity:0; transform:translateY(16px)">
  <div class="relative group cursor-pointer">
    <div class="relative p-1 rounded-3xl ...">
      <div class="relative rounded-2xl overflow-hidden"
           style="width:min(clamp(320px,24vw,346px), calc(100vw - 3.5rem));
                  aspect-ratio:4/5">
        <img alt="Srabon's photo" src="/avatar.jpg" ... />
      </div>
    </div>
  </div>
</div>
```

Replace **that entire `data-motion` block** (the outer wrapper, not just the
`<img>`) with:

```tsx
<div className="hero-pass relative z-0 flex justify-center lg:justify-end">
  <Pass />
</div>
```

Checklist:

1. **Search for** `alt="Srabon's photo"` or `avatar.jpg`. Remove the
   `data-motion` wrapper too — its `opacity: 0 → 1` / `translateY` reveal
   would animate the whole stage and make the first drag measure stale
   coordinates.
2. **Do not add `overflow-hidden` to the hero.** The card must be able to
   leave its column. Use `overflow-x: clip` (or `[overflow-x:clip]`) so
   horizontal spill is clipped without making the hero a scroll container.
   The vertical axis must stay visible so the card can be dragged over the
   sections below.
3. **Stacking — the card paints *behind* page text.** In the live site
   either add utilities or a small CSS file:
   ```tsx
   // hero copy column
   <div className="relative z-10">…</div>

   // pass column
   <div className="hero-pass relative z-0">…</div>

   // every later section's inner container + footer
   <div className="relative z-10">…</div>
   ```
   Raise the *content containers*, not a common ancestor that also contains
   the pass, or the pass rises with them.
4. **Mobile order.** The design leads with the pass below 750 px. If the
   live hero is a flex row on `lg` and a stack on mobile, put the pass first
   in the DOM or give it `order-first lg:order-none`. The copy then follows.
   If the hero uses a grid, `hero-integration.css` shows the row mapping.
5. **Nav.** Keep the nav above the pass (it already is if it has a positive
   z-index ≥ 10). The stage sits at `z-index: 0`.
6. **Data/motion libraries.** If the hero's reveal library applies a
   `transform` to an ancestor of the pass, remove it for that subtree;
   transformed ancestors change the containing block and can make
   `getBoundingClientRect()` for the hanger drift while dragging.

### 4.1 What the pass needs from its parent

```
parent width  ≥ 248px (clamped internally: 260–330px hanger)
parent height ≥ 690px on desktop (component sets min-height, 640px ≤1180px)
parent must not clip vertically
no transform / filter / perspective on ancestors (perspective belongs on .pass-hanger)
```

---

## 5. Layout contract

| Piece | Rule | Why |
|---|---|---|
| `.pass-stage` | `position: relative; isolation: isolate; min-height: 690px; width: 100%` | stacking context and vertical room |
| `.pass-hanger` | width `clamp(260px, 25vw, 330px)`, `padding-top` = rope rest length, `perspective: 1500px` | the hinge/anchor and flip perspective |
| `.pass-card` | `aspect-ratio: 3/4; width: 84.5%; transform-origin: 50% 0` | rigid body; top-centre hinge |
| `.pass-flip` | `transform-style: preserve-3d; transition: transform 700ms …` | front/back faces |
| `.pass-face` | `container-type: inline-size` | all internal sizing uses `cqw` |
| `.pass-strap` | absolute, `overflow: visible` | lanyard ribbon; pinned and clipped at the sticky nav's bottom edge |

Responsive:

- `≤1180px` → stage min-height 640px.
- `≤750px` → stage min-height `0`, pass becomes the first hero row.
- `≤680px` → hanger `min(68vw, 248px)`.

Measured geometry at 1440×900: hanger **330×636**, card **279×372**, rest
length **264**. At 1024: card **220×293**. At 390: card **210×280**.

---

## 6. Physics & behaviour

All simulation is in `Pass.tsx`; there is no animation library.

### Constants

| Constant | Value | Meaning |
|---|---|---|
| `NODES` | 17 | rope nodes (16 segments) |
| `SUBDIV` | 4 | Catmull-Rom samples per segment |
| `STEP` | `1/120` | fixed physics step (120 Hz) |
| `MAX_STRAIN` | `8` | drag reach = `free × (1 + MAX_STRAIN)` |
| `GRAVITY` | `2400` | px/s² on interior nodes |
| `DAMPING` | `0.995` | verlet velocity damping |
| `ITERATIONS` | `10` | distance-constraint passes |
| `STIFFNESS` | `0.9` | constraint correction factor |
| `INTRO_MS` | `1300` | duration of the first-load sweep |
| `RISER` | `4000` | upper bound for the nav edge above the hero (clip bounds) |

### Card vs. lanyard

- **The card is a rigid body.** Its transform contains only
  `translate3d(...) rotateZ(...)` — **no scale, translateZ or depth tilt**.
  It keeps its exact rendered size while moving. `aspect-ratio: 3/4` and
  `overflow: hidden` on the faces guarantee it cannot be pulled apart.
- **The lanyard is elastic.** On a big pull the hinge target is clamped to
  `free × 9` (where `free = restLen − anchorY`), which lets the ribbon stretch
  and the card reach the window edges. The card stays rigid; only the strap
  takes the strain.
- Drag target ≈ `reach − grabRadius`; the grab point stays under the cursor,
  so the pass swings from its clip instead of sliding.
- Velocity is **not** banked on pointer-up (the old bug that fired the card
  across the screen).
- Release: damped spring back under the bar, then the physics loop idles
  (`settled()` guard + `requestAnimationFrame` stop).
- Clamps: pointer 6 px inside the viewport; drag travel ±420 px; card angle
  ±0.78 rad.
- No cast shadow plate: the faces draw only a hairline edge.
- Intro: on first load the pass is placed to the right of the nav anchor,
  roughly level with its resting height, and reeled home on an eased arc while
  the webbing stays hooked to the nav. Reduced motion skips it.
- Strap pivot: the rope is pinned at the sticky nav's bottom edge, not at the
  hanger. The nav edge is re-measured on load, resize and scroll, so the strap
  pivots from the same place the bar meets it. A short generated rise continues
  the ribbon above the pivot; an SVG clip at the nav edge cuts it horizontally,
  so the strap reads as one continuous piece starting at the bar and the
  ribbon's end cap is never visible.

### Flip

- Tap/click (held < 350 ms, moved < 5 px) toggles `rotateY(180deg)`.
- 700 ms `cubic-bezier(0.33, 0.04, 0.16, 1)` — handed to the compositor so
  it stays smooth while the physics loop is idle.
- Dragging never flips; the click after a drag is suppressed for 420 ms.

### Modes

| Mode | Behaviour |
|---|---|
| Desktop mouse / pen | drag anywhere in the window; release springs back |
| Touch | drag enabled with `touch-action: none`; a tap flips |
| Keyboard | card is a real `<button>`; Enter/Space flips; focus ring inherits host |
| `prefers-reduced-motion` | no simulation, rope static, flip transition removed, tap still flips |
| Offscreen | `IntersectionObserver` pauses the loop; resumes on re-entry |
| Resize | `ResizeObserver` remeasures hanger/card and re-seats the rope |

---

## 7. Component API & content

```tsx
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
  basePath?: string;          // prefix for the 2 image URLs, default ""
  className?: string;         // extra class on .pass-stage, for host hooks
  profile?: PassProfile;      // live name, role, location, email, links
  education?: PassEducation;  // first entry -> UITS · CSE + period
};
```

The card is data-driven; the fallbacks below keep it populated when the host
passes no props. Facts currently shown:

| Field | Value |
|---|---|
| Card name | `profile.name` → `SHAHRIAR / SRABON` |
| Role | `profile.role` → `FULL-STACK / DEVELOPER · MERN` |
| Education | first `education` entry → `UITS · CSE` + period |
| Country | `profile.location` → `BANGLADESH` |
| Legal name (back) | `profile.name` |
| Email / links | `profile.email`, `profile.github`, `profile.linkedin` |
| Based (back) | `profile.location` |
| ID | `ID / 001` (static) |
| Status | `Open to junior full-stack roles and internships` (static) |

The QR asset is fixed at `pass-qr.png`; regenerate it if the contact target
changes.

---

## 8. Assets

### Portrait — `srabon-pass.webp`

Baked from a cutout so it sits on the card's paper panel:

- **900×1061** (ratio 0.848, matches the photo panel), **alpha**, ~113 KB.
- ~6 % headroom above the head.
- Torso is cut exactly at the panel's bottom edge (no visible crop line).
- Displayed with `object-fit: cover; object-position: 50% 0`.

To swap the portrait: export a cutout PNG with transparent background at
roughly this ratio, trim at the waist, then convert:

```bash
npx sharp-cli -i portrait.png -o srabon-pass.webp --format webp --quality 86
# or with the project's sharp:
node -e "require('sharp')('portrait.png').resize(900,1061,{fit:'cover',position:'top'}).webp({quality:86}).toFile('srabon-pass.webp')"
```

### Webbing — generated

The ribbon weave is an SVG `<pattern>` built from `--pass-strap`,
`--pass-stitch` and `--pass-fold`, so it follows the host theme and needs no
raster asset. Change those tokens to reskin the lanyard.

### QR — `pass-qr.png`

240×240, dark modules on light, `mailto:srabon361@gmail.com`. Regenerate with
any QR tool if the email changes. Rendered at `26cqw` inside a sage pad.

---

## 9. Design tokens

Scoped to `.pass-stage` so the host palette cannot leak in:

| Token | Source |
|---|---|
| `--pass-card` | `var(--color-surface)` |
| `--pass-card-2` | surface mixed 8% toward mint (back face) |
| `--pass-text` | `var(--color-text)` |
| `--pass-muted` | `var(--color-muted)` |
| `--pass-line` | 14% text |
| `--pass-line-strong` | 30% text |
| `--pass-band` | `var(--color-mint)` (sage band / QR pad) |
| `--pass-strap` | `var(--color-ink)` (near-black light, steel dark) |
| `--pass-stitch` | 55% mint |
| `--pass-fold` | 40% page background |
| `--pass-sans` | Archivo → Helvetica/system sans |
| `--pass-mono` | host mono → system mono |

Override any of these on `.pass-stage` to reskin without editing rules. The
metal clip gradient lives in the SVG and uses the same tokens.

---

## 10. Gotchas that already bit us

Read these before "fixing" the layout.

1. **`cqw` resolves against the query container, not the viewport.**
   `.pass-face` is the container (`container-type: inline-size`), so `cqw`
   inside it is relative to the *card*. But `.pass-front` is itself a
   `.pass-face` — its own `cqw` would resolve against whatever contains it.
   That is why `.pass-front`'s padding is `%` and everything else is `cqw`.
   Change it to `cqw` and you get 152 px of padding in a 279 px card.
2. **Never scale the card.** The transform is translate + rotate only. Any `scale()`
   (including from a host hover transition) makes it look stretched while
   moving. If the host has `transition-transform`/`group-hover:scale-*` on
   ancestors, keep them off this subtree.
3. **The card must not be clipped vertically.** `overflow: hidden` on the
   hero traps the card. Use `overflow-x: clip`.
4. **Stacking order is per-container.** Raising `main` or the hero raises
   the pass too. Raise the copy column and each section's inner wrapper.
5. **`transform-style: preserve-3d` is required** on `.pass-card` and
   `.pass-flip`; without it the back face shows through / flattens.
6. **`backface-visibility: hidden`** on both faces prevents mirrored text.
7. **Pointer capture** is set on the card, but move/up listeners are on
   `window` so the drag survives leaving the card. Do not move them onto the
   card.
8. **Touch drag is enabled**, matching the mouse: `touch-action: none` is
   set on the card so the lanyard follows a finger, and a tap (moved < 5 px,
   held < 350 ms) still flips. The page does not scroll while dragging the
   card.
9. **The physics measures after paint.** If an ancestor animates in with a
   transform, the first `getBoundingClientRect()` can be off; remove reveal
   transforms on the pass wrapper.
10. **`next/image` with `fill`** injects `position:absolute; inset:0`. The
    plain variant relies on the kit's `.pass-photo img` rule instead — keep
    that rule if you rewrite the CSS.
11. **The strap is pinned and clipped at the nav.** `.pass-strap` needs
    `overflow: visible` for the short rise above the hanger, and the sticky nav
    must sit above the pass. The SVG clip at the nav's bottom edge gives the
    ribbon a clean horizontal start instead of showing its end cap.
12. **Reduced motion must still flip.** The JS turns off simulation but the
    button click must keep working; only the CSS transition is removed.

---

## 11. QA

### Automated

```bash
# install once in the target repo if needed
npm i -D playwright
npx playwright install chromium

# run against the dev server
URL=http://localhost:3000 node pass-kit/scripts/verify.mjs
```

It checks:

- no console/page errors, no horizontal overflow
- card aspect ratio is 3/4 and **offsetWidth/offsetHeight do not change
  while dragged** (the rigid-body requirement)
- transform contains rotation but **no `scale`**
- the intro starts on the right of the nav anchor and settles at rest
- drag moves the card, release returns it to identity
- click flips to the back and back to the front
- `prefers-reduced-motion` starts at identity and still flips
- prints the measured geometry for the record

It uses the dev-only `window.__passDebug()` / `window.__passIntro()` hooks
exposed by the Next component in development. If you run against a production
build, the hooks are absent and those assertions are skipped gracefully.

### Manual sweep

- [ ] 1440, 1180, 1024, 900, 800, 760, 750, 749, 480, 390, 360 px widths.
- [ ] Drag the card to each window edge; no stretch, no clipping, no
      scrollbar; text stays on top.
- [ ] Release from a hard pull: springs back, does not bank velocity.
- [ ] Flip, then drag the back face; portrait/back stay crisp.
- [ ] Touch device: swipe scrolls, tap flips.
- [ ] Reduced motion: static card, tap still flips.
- [ ] Tab to the card, press Enter/Space; focus ring visible.
- [ ] Zoom 200 %; card text remains legible and does not overflow the face.

Expected desktop measurements (1440×900, from the source site):

```json
{ "stage": {"w":486.6,"h":690}, "hanger": {"w":330,"h":644.1},
  "card": {"w":278.8,"h":371.8}, "restSpan": 200, "theta": 0 }
```

---

## 12. What is deliberately *not* included

- The rest of the Field Pass site (nav, sections, case studies, footer).
- Fonts themselves (only the family names + fallbacks).
- The portfolio's token file, grain overlay, or Tailwind config.
- The CMS/admin work — this kit is the public hero widget only.
- Any analytics or tracking.

This keeps the kit small enough to audit and drop into the existing site
without importing the whole design system.

---

## 13. Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| Card renders 0×0 or the rope is wrong | parent has no width | give the wrapper a column width (`minmax(300px, .78fr)` or ≥248 px) |
| Card is clipped at the hero edge | `overflow: hidden` on hero | `overflow-x: clip`; leave Y visible |
| Card appears above the headline | z-index of copy column missing | `relative z-10` on copy, `relative z-0` on pass |
| Text looks 2× too padded | `.pass-front` padding changed to `cqw` | keep it `%` (see §10.1) |
| Back face is mirrored | missing `backface-visibility` / `preserve-3d` | restore both rules |
| Card stretches on drag | a `scale` transition on an ancestor, or the rigid clamp removed | remove host scale; keep the translate + rotate transform |
| Drag does nothing | `touch-action` / pointer handlers moved, or reduced-motion active | keep handlers on window; check `prefers-reduced-motion` |
| Strap does not reach the nav | `.pass-strap` clipped, or nav not above the pass | restore `overflow: visible`; keep nav z-index above the stage |
| Flip snaps instead of animating | global reduced-motion CSS sets `transition-duration: 0.01ms` | expected in reduced mode; exclude `.pass-flip` if undesired |
| Fonts wrong | Archivo / JetBrains Mono not loaded | load per §3.4 or accept fallbacks |

---

## 14. Provenance / differences from the source site

- Component logic is a straight copy of
  `components/Pass.tsx` @ `ad91345`. The only API change is the added
  `basePath` / `className` props and template-literal asset URLs.
- CSS is extracted from `app/globals.css` (pass block + 1180/750/680 px
  overrides), with `var(--ink|paper|signal|…)` rewritten to scoped
  `--pass-*` tokens and a reduced-motion rule added for standalone use.
- The portrait/QR/webbing assets are byte-identical copies from `public/`.
- `Pass.plain.tsx` is generated from `Pass.tsx`: `next/image` → `<img>`,
  dev debug hook removed.
- The source site's pass sits in `.hero-pass`; that wrapper and the z-index
  rules are in `hero-integration.css`, not in `pass.css`, so the widget
  itself has no opinion about the host grid.

The source repository's final pass commit is `ad91345`
(*Pass: restore full-rope stretch allowance after rigid-card fix*), which
keeps the **rigid card** and the **elastic full-length lanyard**.
