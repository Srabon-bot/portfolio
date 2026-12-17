/*
 * card.ts — paints the two faces of the lanyard pass.
 *
 * The pass is a 1024 × 1550 texture mapped onto a rounded ID card, so every
 * face is drawn at that resolution and stays crisp when the card swings close
 * to the camera. The design follows the site's "Paper & Signal" system:
 * warm paper, ink, one cobalt signal, and the peach riso tint for the
 * portrait well.
 *
 * The slot at the top is punched in the same place the 3D clip passes
 * through (HOLE_Y in world units, see SLOT_CY), so the card hangs off the
 * clip exactly like a real badge.
 */

export const CARD_W = 1024;
export const CARD_H = 1550;

/* Slot centre as a fraction of card height. The 3D world puts the slot
 * 0.11 units below the card's top edge on a 2.421875-unit-tall card. */
const SLOT_CY = (0.11 / (1.6 * CARD_H / CARD_W)) * CARD_H;

const PAPER = "#FBF8F0";
const INK = "#16130E";
const MUTED = "#5A5446";
const COBALT = "#2B4EFF";
const PEACH = "#FFC9B8";

export type CardFonts = { display: string; sans: string; mono: string };
export type CardAssets = { portrait: HTMLImageElement; qr: HTMLImageElement };

/* Read the next/font families off the document so the card speaks in the
 * same typefaces as the page around it. Candidate variables keep this
 * portable between checkouts with different font sets. */
export function cardFonts(): CardFonts {
  const cs = getComputedStyle(document.documentElement);
  const pick = (vars: string[], fallback: string) => {
    for (const v of vars) {
      const val = cs.getPropertyValue(v).trim();
      if (val) return val;
    }
    return fallback;
  };
  return {
    display: pick(
      ["--font-bricolage", "--font-archivo", "--font-fredoka", "--font-display"],
      "Arial, sans-serif"
    ),
    sans: pick(["--font-instrument", "--font-nunito", "--font-sans"], "Arial, sans-serif"),
    mono: 'ui-monospace, "SFMono-Regular", "Cascadia Code", Consolas, monospace',
  };
}

/* Wait for the webfonts to be usable in canvas. Races a timeout so a slow
 * font network never blocks the pass from appearing. */
export async function fontsReady(f: CardFonts): Promise<void> {
  const first = (stack: string) => stack.split(",")[0].replace(/["']/g, "").trim();
  try {
    await Promise.race([
      Promise.all([
        document.fonts.load(`700 100px "${first(f.display)}"`),
        document.fonts.load(`400 40px "${first(f.sans)}"`),
        document.fonts.load(`700 40px "${first(f.sans)}"`),
      ]),
      new Promise((r) => setTimeout(r, 2500)),
    ]);
  } catch {
    /* canvas falls back to the next family in the stack */
  }
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function spaced(ctx: CanvasRenderingContext2D, px: number) {
  /* letterSpacing is Chrome 99+; harmless where unsupported */
  if ("letterSpacing" in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${px}px`;
}

function mono(ctx: CanvasRenderingContext2D, size: number, weight: 400 | 700, f: CardFonts, color = INK) {
  ctx.font = `${weight} ${size}px ${f.mono}`;
  ctx.fillStyle = color;
  spaced(ctx, size * 0.08);
}

function hairline(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, color = INK, alpha = 0.22) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, 2);
  ctx.restore();
}

/* The punched slot with a brushed-metal gradient, matching the clip above. */
export function drawSlot(ctx: CanvasRenderingContext2D, W: number) {
  const sw = W * 0.2;
  const sh = W * 0.034;
  const sx = (W - sw) / 2;
  roundRectPath(ctx, sx, SLOT_CY - sh / 2, sw, sh, sh / 2);
  const g = ctx.createLinearGradient(0, SLOT_CY - sh / 2, 0, SLOT_CY + sh / 2);
  g.addColorStop(0, "#bdbbb5");
  g.addColorStop(1, "#e4e2dc");
  ctx.fillStyle = g;
  ctx.fill();
}

function header(ctx: CanvasRenderingContext2D, f: CardFonts) {
  mono(ctx, 26, 400, f);
  ctx.textAlign = "left";
  ctx.fillText("FIELD PASS / 2026", 72, 158);
  ctx.textAlign = "right";
  ctx.fillText("NO. 001", CARD_W - 72, 158);
  ctx.textAlign = "left";
  spaced(ctx, 0);
  hairline(ctx, 72, 180, CARD_W - 144);
}

/* Front: portrait well, masthead name, role, QR. */
export function paintFront(ctx: CanvasRenderingContext2D, a: CardAssets, f: CardFonts) {
  const W = CARD_W;
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, W, CARD_H);
  header(ctx, f);

  /* portrait well */
  const wx = 72;
  const wy = 214;
  const ww = W - 144;
  const wh = 648;
  const wr = 18;
  roundRectPath(ctx, wx, wy, ww, wh, wr);
  ctx.fillStyle = PEACH;
  ctx.fill();
  ctx.save();
  roundRectPath(ctx, wx, wy, ww, wh, wr);
  ctx.clip();
  /* faint dot grid on the tint */
  ctx.fillStyle = "rgba(22,19,14,0.10)";
  for (let yy = wy + 14; yy < wy + wh; yy += 18) {
    for (let xx = wx + 14; xx < wx + ww; xx += 18) ctx.fillRect(xx, yy, 2, 2);
  }
  /* the cutout sits on the well's floor, centred */
  const p = a.portrait;
  const ph = wh;
  const pw = (p.width * ph) / p.height;
  ctx.drawImage(p, wx + (ww - pw) / 2, wy + wh - ph, pw, ph);
  ctx.restore();

  /* name */
  ctx.fillStyle = INK;
  ctx.font = `700 124px ${f.display}`;
  spaced(ctx, -4);
  ctx.fillText("Shahriar", 72, 1046);
  ctx.fillText("Srabon", 72, 1174);
  const nameW = ctx.measureText("Srabon").width;
  ctx.fillStyle = COBALT;
  ctx.fillText(".", 72 + nameW, 1174);
  spaced(ctx, 0);

  /* role */
  mono(ctx, 27, 700, f, MUTED);
  ctx.fillText("FULL-STACK DEVELOPER", 72, 1240);
  spaced(ctx, 0);
  ctx.font = `400 25px ${f.sans}`;
  ctx.fillStyle = MUTED;
  ctx.fillText("MERN & Next.js — Dhaka, Bangladesh", 72, 1276);

  hairline(ctx, 72, 1316, W - 144);

  /* bottom row */
  mono(ctx, 22, 400, f, INK);
  ctx.fillText("PORTFOLIO / 2026", 72, 1372);
  mono(ctx, 22, 400, f, MUTED);
  ctx.fillText("DHAKA, BANGLADESH", 72, 1404);
  spaced(ctx, 0);

  /* QR (mailto) at the bottom right */
  ctx.drawImage(a.qr, W - 72 - 130, 1338, 130, 130);

  drawSlot(ctx, W);
}

/* Back: halftone echo of the portrait, a short statement, location. */
export function paintBack(ctx: CanvasRenderingContext2D, f: CardFonts) {
  const W = CARD_W;
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, W, CARD_H);
  header(ctx, f);

  /* halftone field, echoing the portrait on the front */
  for (let yy = 250; yy < 940; yy += 18) {
    for (let xx = 70; xx < W - 60; xx += 18) {
      const t = (yy - 250) / 690;
      const n = Math.sin(xx * 0.012 + yy * 0.006) * 0.5 + 0.5;
      const r = Math.max(0, (1 - t) * 7.5 * (0.35 + 0.65 * n));
      if (r < 0.6) continue;
      ctx.beginPath();
      ctx.arc(xx, yy, r, 0, Math.PI * 2);
      ctx.fillStyle = INK;
      ctx.fill();
    }
  }

  ctx.fillStyle = INK;
  ctx.font = `700 108px ${f.display}`;
  spaced(ctx, -3);
  ["Full-stack,", "MERN &", "Next.js,", "engineer."].forEach((line, i) => {
    ctx.fillText(line, 72, 1078 + i * 108);
  });
  spaced(ctx, 0);

  hairline(ctx, 72, 1432, W - 144);
  mono(ctx, 22, 400, f, MUTED);
  ctx.fillText("PORTFOLIO / 2026", 72, 1478);
  ctx.textAlign = "right";
  ctx.fillText("DHAKA, BANGLADESH", W - 72, 1478);
  ctx.textAlign = "left";
  spaced(ctx, 0);
  ctx.fillStyle = COBALT;
  ctx.fillRect(72, 1494, 64, 6);

  drawSlot(ctx, W);
}
