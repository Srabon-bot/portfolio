#!/usr/bin/env node
/* Field Pass — automated sanity check.
 *
 *   npm i -D playwright && npx playwright install chromium
 *   URL=http://localhost:3000 node pass-kit/scripts/verify.mjs
 *
 * Asserts the thing that regressed repeatedly: the card is rigid while it
 * is dragged (fixed width/height, rotate-only transform), the lanyard
 * springs back, the flip works, and reduced motion still flips.
 *
 * The Next component exposes window.__passDebug() in development. When it
 * is absent (production build) those two assertions are skipped.
 */

import { chromium } from "playwright";

const URL = process.env.URL || "http://localhost:3000";
const results = [];
let failed = false;

const check = (name, ok, detail) => {
  results.push({ name, ok: Boolean(ok), detail });
  if (!ok) failed = true;
};

const readCard = () =>
  ({
    w: document.querySelector(".pass-card").offsetWidth,
    h: document.querySelector(".pass-card").offsetHeight,
    transform: getComputedStyle(document.querySelector(".pass-card")).transform,
    overflowX: document.documentElement.scrollWidth - window.innerWidth,
    debug:
      typeof window.__passDebug === "function" ? window.__passDebug() : null,
  });

const browser = await chromium.launch();

/* ---------------- desktop ---------------- */
const desktop = await browser.newContext({
  viewport: { width: 1440, height: 900 },
});
const page = await desktop.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
page.on("console", (m) => {
  if (m.type() === "error") errors.push(`console: ${m.text()}`);
});

await page.goto(URL, { waitUntil: "networkidle" });
await page.waitForTimeout(1800);

const card = page.locator(".pass-card");
check(".pass-card rendered", (await card.count()) === 1);

const rest = await page.evaluate(readCard);
const aspect = rest.w / rest.h;
check("card aspect ≈ 3/4", Math.abs(aspect - 3 / 4) < 0.02, {
  w: rest.w,
  h: rest.h,
  aspect: +aspect.toFixed(4),
});
check("no horizontal overflow", rest.overflowX <= 1, rest.overflowX);

/* intro sweep: seeded to the right, then reeled home to the rest hinge */
const introStart = await page.evaluate(() => {
  if (typeof window.__passIntro !== "function") return null;
  window.__passIntro();
  const d = window.__passDebug();
  return {
    active: d.introActive,
    hingeX: d.hinge.x,
    anchorX: d.anchorX,
  };
});
if (introStart) {
  check(
    "intro starts to the right",
    introStart.active && introStart.hingeX > introStart.anchorX + 100,
    introStart
  );
  await page.waitForTimeout(1600);
  const introEnd = await page.evaluate(readCard);
  check(
    "intro settles at rest",
    Boolean(introEnd.debug) &&
      Math.abs(
        introEnd.debug.span -
          (introEnd.debug.restSpan ?? introEnd.debug.restLen)
      ) < 2 &&
      Math.abs(introEnd.debug.theta) < 0.01,
    introEnd.debug
      ? {
          span: +introEnd.debug.span.toFixed(2),
          restSpan: +(introEnd.debug.restSpan ?? introEnd.debug.restLen).toFixed(2),
          theta: +introEnd.debug.theta.toFixed(4),
        }
      : introEnd.transform
  );
}

/* drag far enough to exercise the elastic lanyard */
const box = await card.boundingBox();
const cx = box.x + box.width / 2;
const cy = box.y + box.height / 2;
await page.mouse.move(cx, cy);
await page.mouse.down();
const sizes = [];
for (let i = 1; i <= 30; i += 1) {
  await page.mouse.move(cx - i * 10, cy + i * 4);
  await page.waitForTimeout(16);
  if (i % 6 === 0 || i === 30) {
    sizes.push(
      await page.evaluate(() => {
        const el = document.querySelector(".pass-card");
        return { w: el.offsetWidth, h: el.offsetHeight };
      })
    );
  }
}
await page.waitForTimeout(300);
const held = await page.evaluate(readCard);
const rigid = sizes.every((s) => s.w === sizes[0].w && s.h === sizes[0].h);
check("card size constant while dragged", rigid, sizes);
check("transform has no scale()", !/scale/.test(held.transform), held.transform);
check(
  "card moved while dragged",
  held.debug ? Math.hypot(held.debug.hinge.x - held.debug.anchorX, held.debug.hinge.y - held.debug.restLen) > 8 : held.transform !== "matrix(1, 0, 0, 1, 0, 0)",
  held.debug?.hinge ?? held.transform
);

await page.mouse.up();
await page.waitForTimeout(2600);
const after = await page.evaluate(readCard);
check("card size after release", after.w === rest.w && after.h === rest.h, {
  before: [rest.w, rest.h],
  after: [after.w, after.h],
});
if (after.debug) {
  check(
    "release returns to identity",
    Math.abs(
      after.debug.span - (after.debug.restSpan ?? after.debug.restLen)
    ) < 2 &&
      Math.abs(after.debug.theta) < 0.01,
    {
      span: +after.debug.span.toFixed(2),
      restSpan: +(after.debug.restSpan ?? after.debug.restLen).toFixed(2),
      theta: +after.debug.theta.toFixed(4),
    }
  );
}

/* flip front → back → front */
await card.click();
await page.waitForTimeout(900);
let flip = await page.evaluate(() => ({
  pressed: document.querySelector(".pass-card").getAttribute("aria-pressed"),
  style: document.querySelector(".pass-flip").style.transform,
}));
check("click flips to back", flip.pressed === "true", flip);

await card.click();
await page.waitForTimeout(900);
flip = await page.evaluate(() => ({
  pressed: document.querySelector(".pass-card").getAttribute("aria-pressed"),
  style: document.querySelector(".pass-flip").style.transform,
}));
check("click flips to front", flip.pressed === "false", flip);

check("no console/page errors", errors.length === 0, errors);
await desktop.close();

/* ---------------- reduced motion + mobile ---------------- */
const reducedCtx = await browser.newContext({
  viewport: { width: 390, height: 844 },
  reducedMotion: "reduce",
});
const reduced = await reducedCtx.newPage();
const reducedErrors = [];
reduced.on("pageerror", (e) => reducedErrors.push(e.message));
await reduced.goto(URL, { waitUntil: "networkidle" });
await reduced.waitForTimeout(1200);

const red = await reduced.evaluate(readCard);
check(
  "reduced motion starts at identity",
  red.transform === "none" ||
    /matrix\(1, 0, 0, 1, 0, 0\)/.test(red.transform),
  red.transform
);
check("no overflow at 390px", red.overflowX <= 1, red.overflowX);

await reduced.locator(".pass-card").click();
await reduced.waitForTimeout(400);
const redFlip = await reduced.evaluate(() => ({
  pressed: document.querySelector(".pass-card").getAttribute("aria-pressed"),
  transition: getComputedStyle(document.querySelector(".pass-flip")).transition,
}));
check("reduced motion still flips", redFlip.pressed === "true", redFlip);
check("no errors in reduced mode", reducedErrors.length === 0, reducedErrors);
await reducedCtx.close();

await browser.close();

/* ---------------- report ---------------- */
for (const r of results) {
  const mark = r.ok ? "PASS" : "FAIL";
  const detail =
    r.detail === undefined
      ? ""
      : `  ${typeof r.detail === "string" ? r.detail : JSON.stringify(r.detail)}`;
  console.log(`${mark}  ${r.name}${detail}`);
}
const passed = results.filter((r) => r.ok).length;
console.log(`\n${passed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
