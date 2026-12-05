import { PALETTE } from '../../palette';
import type { RGB } from '../../util';

/** Particle flags read by the skills formation each frame. */
export const FLAG_BLINK = 1;
export const FLAG_SHEEN = 2;
export const FLAG_STROKE = 4;

/**
 * One filled region of an icon. Icons are drawn on a 24 × 24 unit canvas (y down) with the path
 * filled/stroked in white; later layers overwrite earlier ones, `cut` layers punch holes.
 */
export interface IconLayer {
  draw(ctx: CanvasRenderingContext2D): void;
  /** Colour at the start of the gradient; `to` (optional) is reached along `axis`. */
  color?: RGB;
  to?: RGB;
  /** Gradient direction in icon units: t = clamp01(((x, y) − from) · dir / |dir|²). */
  axis?: readonly [x0: number, y0: number, x1: number, y1: number];
  alpha?: number;
  flag?: number;
  cut?: boolean;
}

export type IconId = 'data' | 'development' | 'consulting' | 'office' | 'english' | 'persian' | 'design';

const TEXT_FONT = '"Vazirmatn Variable", "Vazirmatn", system-ui, sans-serif';

function stroke(ctx: CanvasRenderingContext2D, width: number, path: (c: CanvasRenderingContext2D) => void): void {
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  path(ctx);
  ctx.stroke();
}

function fill(ctx: CanvasRenderingContext2D, path: (c: CanvasRenderingContext2D) => void): void {
  ctx.beginPath();
  path(ctx);
  ctx.fill();
}

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.moveTo(x + r, y);
  ctx.arc(x, y, r, 0, Math.PI * 2);
}

/**
 * One Python snake (the upper one): rounded head with the mouth notch, neck down the right side,
 * body sweeping left and down. The other snake is the same outline rotated 180° about (12, 12).
 */
function snake(c: CanvasRenderingContext2D): void {
  c.moveTo(6.18, 5.41);
  c.lineTo(6.18, 3.1);
  c.arcTo(6.18, 0.18, 9.1, 0.18, 2.9);
  c.lineTo(14.9, 0.18);
  c.arcTo(17.82, 0.18, 17.82, 3.1, 2.9);
  c.lineTo(17.82, 8.5);
  c.arcTo(17.82, 11.64, 14.7, 11.64, 3.1);
  c.lineTo(8.8, 11.64);
  c.arcTo(5.4, 11.64, 5.4, 15.0, 3.3);
  c.lineTo(5.4, 17.93);
  c.lineTo(3.2, 17.93);
  c.bezierCurveTo(1.0, 17.93, -0.06, 15.3, -0.06, 12.0);
  c.bezierCurveTo(-0.06, 8.6, 1.2, 6.24, 3.8, 6.24);
  c.lineTo(12.02, 6.24);
  c.lineTo(12.02, 5.41);
  c.closePath();
}

/** Applies the 180° turn that maps the upper snake onto the lower one. */
function turned(ctx: CanvasRenderingContext2D, draw: () => void): void {
  ctx.save();
  ctx.translate(24, 24);
  ctx.rotate(Math.PI);
  draw();
  ctx.restore();
}

/** Fits the 24.1-unit-wide logo into the canvas with a small margin. */
function logoSpace(ctx: CanvasRenderingContext2D, draw: () => void): void {
  ctx.save();
  ctx.translate(12, 12);
  ctx.scale(0.94, 0.94);
  ctx.translate(-12, -12);
  draw();
  ctx.restore();
}

const python: IconLayer[] = [
  {
    draw: (ctx) => logoSpace(ctx, () => fill(ctx, snake)),
    color: PALETTE.shallow,
    to: PALETTE.mallardLight,
    axis: [4, 1, 12, 16],
    alpha: 1,
  },
  {
    draw: (ctx) => logoSpace(ctx, () => turned(ctx, () => fill(ctx, snake))),
    color: PALETTE.crest,
    to: PALETTE.crestDeep,
    axis: [12, 8, 20, 23],
    alpha: 1,
  },
  {
    draw: (ctx) =>
      logoSpace(ctx, () => {
        fill(ctx, (c) => circle(c, 8.69, 2.9, 1.08));
        turned(ctx, () => fill(ctx, (c) => circle(c, 8.69, 2.9, 1.08)));
      }),
    cut: true,
  },
];

const terminal: IconLayer[] = [
  {
    // Window frame.
    draw: (ctx) => stroke(ctx, 0.95, (c) => c.roundRect(1.6, 3.4, 20.8, 17.2, 1.8)),
    color: PALETTE.pearl,
    to: PALETTE.mallardLight,
    axis: [12, 3, 12, 21],
    alpha: 0.95,
  },
  {
    // Title bar.
    draw: (ctx) => fill(ctx, (c) => c.roundRect(1.6, 3.4, 20.8, 2.9, [1.8, 1.8, 0, 0])),
    color: PALETTE.mallardLight,
    alpha: 0.95,
  },
  {
    draw: (ctx) => fill(ctx, (c) => [3.9, 5.75, 7.6].forEach((x) => circle(c, x, 4.85, 0.6))),
    cut: true,
  },
  {
    draw: (ctx) => fill(ctx, (c) => circle(c, 3.9, 4.85, 0.6)),
    color: PALETTE.crest,
    alpha: 1,
  },
  {
    draw: (ctx) => fill(ctx, (c) => [5.75, 7.6].forEach((x) => circle(c, x, 4.85, 0.6))),
    color: PALETTE.pearlLight,
    alpha: 0.85,
  },
  {
    // Prompt chevron.
    draw: (ctx) =>
      stroke(ctx, 1.55, (c) => {
        c.moveTo(5.4, 9.4);
        c.lineTo(9.3, 12.75);
        c.lineTo(5.4, 16.1);
      }),
    color: PALETTE.pearlLight,
    to: PALETTE.pearl,
    axis: [5, 9, 9, 16],
    alpha: 1,
  },
  {
    // Blinking cursor.
    draw: (ctx) => fill(ctx, (c) => c.rect(11.0, 15.0, 6.4, 1.6)),
    color: PALETTE.crest,
    alpha: 1,
    flag: FLAG_BLINK,
  },
];

const LENS = { x: 9.6, y: 9.6, outer: 7.4, inner: 5.75 } as const;

const magnifier: IconLayer[] = [
  {
    // Glass: a faint body so the lens reads as glass, not a hole.
    draw: (ctx) => fill(ctx, (c) => circle(c, LENS.x, LENS.y, LENS.inner)),
    color: PALETTE.pearlSky,
    to: PALETTE.mallard,
    axis: [5, 5, 14, 14],
    alpha: 0.16,
  },
  {
    // Sheen: a crescent highlight along the upper-left of the glass.
    draw: (ctx) =>
      stroke(ctx, 0.85, (c) => {
        c.arc(LENS.x, LENS.y, LENS.inner - 1.25, Math.PI * 1.08, Math.PI * 1.42);
      }),
    color: PALETTE.pearlLight,
    alpha: 0.72,
    flag: FLAG_SHEEN,
  },
  {
    draw: (ctx) => fill(ctx, (c) => circle(c, LENS.x - 2.15, LENS.y - 4.05 + 1.2, 0.42)),
    color: PALETTE.pearlLight,
    alpha: 0.6,
    flag: FLAG_SHEEN,
  },
  {
    // Ring.
    draw: (ctx) =>
      fill(ctx, (c) => {
        c.arc(LENS.x, LENS.y, LENS.outer, 0, Math.PI * 2);
        c.moveTo(LENS.x + LENS.inner, LENS.y);
        c.arc(LENS.x, LENS.y, LENS.inner, 0, Math.PI * 2, true);
      }),
    color: PALETTE.pearlLight,
    to: PALETTE.pearl,
    axis: [3, 3, 16, 16],
    alpha: 1,
  },
  {
    // Collar joining ring and handle.
    draw: (ctx) =>
      stroke(ctx, 2.5, (c) => {
        c.moveTo(15.2, 15.2);
        c.lineTo(16.4, 16.4);
      }),
    color: PALETTE.mallardLight,
    to: PALETTE.shallow,
    axis: [15, 15, 17, 17],
    alpha: 1,
  },
  {
    draw: (ctx) =>
      stroke(ctx, 3.1, (c) => {
        c.moveTo(17.6, 17.6);
        c.lineTo(21.6, 21.6);
      }),
    color: PALETTE.crest,
    to: PALETTE.copper,
    axis: [17, 17, 23, 23],
    alpha: 1,
  },
];

/** Spreadsheet card with a bar chart, in front of a folded-corner document. */
const office: IconLayer[] = [
  {
    // Back document outline with folded corner.
    draw: (ctx) =>
      stroke(ctx, 0.85, (c) => {
        c.moveTo(8.6, 1.6);
        c.lineTo(17.2, 1.6);
        c.lineTo(21.4, 5.8);
        c.lineTo(21.4, 17.4);
        c.lineTo(8.6, 17.4);
        c.closePath();
        c.moveTo(17.2, 1.6);
        c.lineTo(17.2, 5.8);
        c.lineTo(21.4, 5.8);
      }),
    color: PALETTE.pearl,
    to: PALETTE.mallardLight,
    axis: [10, 2, 20, 17],
    alpha: 0.85,
  },
  {
    // Text lines on the visible part of the document.
    draw: (ctx) => fill(ctx, (c) => [8.6, 10.6, 12.6].forEach((y, i) => c.roundRect(17.4, y, i === 1 ? 2.6 : 2.0, 0.75, 0.35))),
    color: PALETTE.pearl,
    alpha: 0.8,
  },
  {
    // Clearance around the spreadsheet so the two sheets stay distinct.
    draw: (ctx) => fill(ctx, (c) => c.roundRect(1.4, 6.4, 15.8, 16.6, 1.6)),
    cut: true,
  },
  {
    draw: (ctx) => stroke(ctx, 0.8, (c) => c.roundRect(2.6, 7.6, 13.4, 14.2, 1.0)),
    color: PALETTE.pearlLight,
    to: PALETTE.pearl,
    axis: [3, 8, 15, 22],
    alpha: 1,
  },
  {
    // Header row.
    draw: (ctx) => fill(ctx, (c) => c.roundRect(2.6, 7.6, 13.4, 2.4, [1.0, 1.0, 0, 0])),
    color: PALETTE.mallardLight,
    to: PALETTE.shallow,
    axis: [3, 8, 16, 8],
    alpha: 1,
  },
  {
    // Cells: two rows × three columns, the gaps read as grid lines.
    draw: (ctx) =>
      fill(ctx, (c) => {
        for (const y of [10.6, 12.6]) {
          c.rect(3.4, y, 2.9, 1.5);
          c.rect(6.8, y, 4.0, 1.5);
          c.rect(11.3, y, 3.9, 1.5);
        }
      }),
    color: PALETTE.pearl,
    to: PALETTE.mallardLight,
    axis: [3, 10, 15, 14],
    alpha: 0.7,
  },
  {
    // Bar chart.
    draw: (ctx) =>
      fill(ctx, (c) => {
        const base = 20.6;
        [2.4, 4.1, 3.2, 5.4].forEach((h, i) => c.roundRect(4.0 + i * 3.0, base - h, 2.1, h, [0.5, 0.5, 0, 0]));
        c.rect(3.4, base + 0.15, 11.8, 0.5);
      }),
    color: PALETTE.crest,
    to: PALETTE.copper,
    axis: [3, 15, 3, 21],
    alpha: 1,
    flag: FLAG_STROKE,
  },
];

function language(text: string): IconLayer[] { return [
  {
    draw: (ctx) => {
      ctx.font = `900 13.5px ${TEXT_FONT}`;
      ctx.direction = 'ltr';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      const m = ctx.measureText(text);
      const scale = Math.min(1, 21.5 / m.width);
      const h = (m.actualBoundingBoxAscent + m.actualBoundingBoxDescent) * scale;
      ctx.save();
      ctx.translate(12, 12 + h / 2 - m.actualBoundingBoxDescent * scale);
      ctx.scale(scale, scale);
      ctx.fillText(text, 0, 0);
      ctx.restore();
    },
    color: PALETTE.pearlLight,
    to: PALETTE.pearl,
    axis: [12, 6, 12, 18],
    alpha: 1,
  },
]; }

/** Brush drawn upright about (12, 12), then laid diagonally: handle up-right, bristles down-left. */
function brushSpace(ctx: CanvasRenderingContext2D, draw: () => void): void {
  ctx.save();
  ctx.translate(13.8, 9.6);
  ctx.rotate(0.72);
  ctx.scale(0.8, 0.8);
  ctx.translate(-12, -12);
  draw();
  ctx.restore();
}

const paintbrush: IconLayer[] = [
  {
    // Paint stroke leaving the tip.
    draw: (ctx) =>
      stroke(ctx, 1.7, (c) => {
        c.moveTo(1.9, 21.4);
        c.bezierCurveTo(3.6, 17.6, 5.9, 22.6, 8.4, 18.3);
      }),
    color: PALETTE.copper,
    to: PALETTE.crest,
    axis: [2, 21, 8, 18],
    alpha: 1,
    flag: FLAG_STROKE,
  },
  {
    // Handle, tapering towards the end, with a hanging hole.
    draw: (ctx) =>
      brushSpace(ctx, () =>
        fill(ctx, (c) => {
          c.moveTo(11.0, 1.4);
          c.quadraticCurveTo(12, 0.3, 13.0, 1.4);
          c.lineTo(13.7, 11.4);
          c.lineTo(10.3, 11.4);
          c.closePath();
        }),
      ),
    color: PALETTE.shallow,
    to: PALETTE.mallardLight,
    axis: [18, 2, 12, 10],
    alpha: 1,
  },
  {
    draw: (ctx) => brushSpace(ctx, () => fill(ctx, (c) => circle(c, 12, 2.7, 0.5))),
    cut: true,
  },
  {
    // Ferrule with two crimp lines.
    draw: (ctx) => brushSpace(ctx, () => fill(ctx, (c) => c.roundRect(10.0, 11.9, 4.0, 3.7, 0.4))),
    color: PALETTE.pearlLight,
    to: PALETTE.pearl,
    axis: [10, 12, 14, 15],
    alpha: 1,
  },
  {
    draw: (ctx) =>
      brushSpace(ctx, () =>
        fill(ctx, (c) => {
          c.rect(9.8, 12.85, 4.4, 0.42);
          c.rect(9.8, 13.85, 4.4, 0.42);
        }),
      ),
    cut: true,
  },
  {
    // Bristles, loaded with paint at the tip.
    draw: (ctx) =>
      brushSpace(ctx, () =>
        fill(ctx, (c) => {
          c.moveTo(10.1, 16.1);
          c.lineTo(13.9, 16.1);
          c.bezierCurveTo(14.5, 18.3, 13.8, 20.6, 12, 23.0);
          c.bezierCurveTo(10.2, 20.6, 9.5, 18.3, 10.1, 16.1);
        }),
      ),
    color: PALETTE.crest,
    to: PALETTE.copper,
    axis: [13, 11, 9, 17],
    alpha: 1,
  },
];

/** Icon layers per skill, in skill order. */
export const ICONS: Record<IconId, IconLayer[]> = {
  data: python,
  development: terminal,
  consulting: magnifier,
  office,
  english: language('En'),
  persian: language('Fa'),
  design: paintbrush,
};

export const ICON_IDS = Object.keys(ICONS) as IconId[];
