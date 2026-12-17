# Plan — Feature Themely, demote BazarDor

Status: proposed · Created: 17 Dec 2026
Source project: `/home/srabon/Projects/theme app/` (Themely — live: https://themely-steel.vercel.app · repo: https://github.com/Srabon-bot/Themely)

## Goal

Add **Themely** (the e-commerce storefront theme customizer) to the portfolio as the
frontend-heavy featured project, and move **BazarDor** from featured to the
`/projects` index. Update the resume page and the downloadable CV to match.

Why: the home page currently features 4 `full-stack` projects and the **Frontend**
filter on `/projects` has zero featured entries. Themely adds a different signal
(React state architecture, live preview, undo/redo, drag-reorder, 5 presets,
43 Vitest tests, axe 0 violations, Lighthouse 95/100/100/100) with no overlap
with the full-stack CRUD apps. BazarDor and Shomaj Shathi are the closest pair
architecturally (Next.js + BetterAuth + MongoDB + Tailwind), so BazarDor is the
cleanest one to demote.

## 1. Home page featured (3–4 max, keep 4)

| Project | Type | Featured |
|---|---|---|
| Haal Khata | full-stack | ✅ |
| Yardclub | full-stack | ✅ |
| Shomaj Shathi | full-stack | ✅ |
| **Themely** | **frontend** | ✅ (new) |
| BazarDor | full-stack | ❌ (moves to `/projects` index + keeps its case study) |

Caveat / alternative: BazarDor has the strongest "real problem for Bangladesh"
story (daily commodity prices). If that narrative matters more than
Shomaj Shathi's, swap the two instead — same count (3 full-stack + 1 frontend).

## 2. Themely project entry (for `/admin` → Projects, or `web/src/lib/seed-data.ts`)

- **Title:** Themely — Theme Customizer
- **Slug:** `themely`
- **Type:** `frontend`
- **Featured:** `true`
- **Status:** `published`
- **Tagline:** E-commerce storefront theme editor with live preview
- **Problem:** Small storefronts need to restyle their shop (colors, fonts,
  header, hero, products, footer) without touching code or waiting on a deploy.
- **Stack:** Next.js 16, React 19, TypeScript, Tailwind CSS v4, Zod, Vitest
- **Live:** https://themely-steel.vercel.app
- **Repo:** https://github.com/Srabon-bot/Themely
- **Screenshots:** reuse `docs/screenshots/desktop-loaded.png`,
  `device-mobile.png`, `device-tablet.png` from the Themely repo
  (2–4 required in the case-study gallery).
- **Case-study README shape** (per `docs/ADD_PROJECTS_FROM_GITHUB.md`):
  Title · Live demo · Tech stack · Setup · What I'd improve.

### Features (case-study bullets)

- Editor panel with 5 tabs (General, Header, Hero Section, Featured Products,
  Footer) restyling an isolated storefront preview instantly.
- Undo/redo with per-field coalescing (buttons + Ctrl+Z / Ctrl+Shift+Z).
- Drag-and-drop section reorder with keyboard/button alternatives.
- Five full style presets (palette, type, shapes, layout, density change together).
- JSON backup/export + restore/import, local image upload preview.
- Desktop / Tablet / Mobile preview frames with animated transitions.

### Architecture flow (for `architectureFlow` / `architectureNotes`)

```
Editor panel (dynamic form fields from lib/form-config)
  └─▶ single useReducer (ThemeProvider) + {past, present, future} history
        └─▶ zod schema validates every value before it enters state
              └─▶ ThemeConfig → --store-* CSS variables scoped to the preview wrapper
                    └─▶ StorefrontPreview (Announcement / Header / Hero / Featured / Footer)
Persistence: localStorage draft (300ms debounce, hydration-safe) + explicit saved copy
Safety: WCAG luminance picks on-primary text; unsafe URLs rejected; broken images fall back to tiles
```

### What I'd improve (needed section)

- Move mock products and persistence behind a real API / account so drafts sync
  across devices.
- Add a shared preset import/export (link or code) so teams can hand off a theme.
- Expand preset coverage (RTL, more type pairings) and add visual regression tests
  on top of the current Vitest + axe/Lighthouse gates.

## 3. Resume

`web/src/app/resume/page.tsx` hardcodes 4 projects in `PROJECTS`. Mirror the home
page: Haal Khata, Yardclub, Shomaj Shathi, **Themely** (drop BazarDor to stay
1-page and consistent with featured). Suggested entry:

- **Themely** — *E-commerce storefront theme editor*
- Stack: Next.js 16, React 19, TypeScript, Tailwind CSS v4, Zod, Vitest
- Bullets:
  - Built a live theme editor where every panel change (colors, fonts, header,
    hero, featured products, footer) restyles an isolated storefront preview instantly.
  - Undo/redo with per-field coalescing, drag-and-drop section reorder with
    keyboard alternatives, five full style presets, and JSON backup/restore.
  - Zod-validated single-reducer state, hydration-safe local persistence,
    43 Vitest tests, 0 axe accessibility violations, Lighthouse 95/100/100/100.
- Links: Live `https://themely-steel.vercel.app` · GitHub `https://github.com/Srabon-bot/Themely`

**Also:** the downloadable CV files in `web/public/`
(`Shahriar_Hossain_Srabon_Resume.pdf`, `resume.pdf`,
`Shahriar_Hossain_Srabon_Resume.docx`) are dated 25 Nov 2026 and predate Themely.
Regenerate them from the CV source so HTML resume and PDF agree.

## 4. Files to touch

| File | Change |
|---|---|
| `web/src/lib/seed-data.ts` (or `/admin` on the deployed site) | Add Themely project, `featured: true`, `type: "frontend"`; set BazarDor `featured: false` |
| `web/src/app/resume/page.tsx` | Add Themely to `PROJECTS` (replace BazarDor) |
| `web/public/Shahriar_Hossain_Srabon_Resume.{pdf,docx}` · `resume.pdf` | Regenerate with Themely entry |
| Themely repo `README.md` | Add "What I'd improve" section and confirm 5-section shape |

## 5. Notes / guardrails

- Do **not** change the portfolio's own theme (Clay Playful / Palette C stays).
  Themely's editor look lives inside the project only.
- Frame the project as "Themely — Theme Customizer", not "QubeGrid assessment".
  The assessment brief in `theme app/requirements.md` contains no NDA clause;
  keeping the brief unmentioned on the portfolio is the cleaner framing.
- Not rendered on the home page: BazarDor remains reachable from `/projects`
  and its case-study route.
