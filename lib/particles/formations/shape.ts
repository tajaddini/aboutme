import type { LayoutContext, ParticleBuffers, WorldRect } from '../types';
import type { RGB } from '../util';

export interface ShapeFill {
  /** World rect the shape is fitted into. */
  rect: WorldRect;
  /** Inside test in normalised rect coords (u: 0 left → 1 right, v: 0 bottom → 1 top). */
  inside(u: number, v: number): boolean;
  color: RGB;
  alpha: number;
  /** Fraction of particles to use (the rest are hidden inside the shape). Default 1. */
  density?: number;
}

/**
 * Fills a 2D shape with particles on a jittered grid sized so the visible ones cover it evenly.
 * Unused particles are parked inside the shape with alpha 0 (so transitions stay compact).
 * Returns the number of visible particles.
 */
export function fillShape(ctx: LayoutContext, out: ParticleBuffers, fill: ShapeFill): number {
  const { rect, inside } = fill;
  const target = Math.floor(ctx.count * (fill.density ?? 1));
  // Estimate shape coverage, then size the grid so the inside cells ≈ target.
  let hits = 0;
  const probe = 48;
  for (let j = 0; j < probe; j++) for (let i = 0; i < probe; i++) if (inside((i + 0.5) / probe, (j + 0.5) / probe)) hits++;
  const coverage = Math.max(0.01, hits / (probe * probe));
  const cell = Math.sqrt((rect.width * rect.height * coverage) / target);
  const cols = Math.max(1, Math.floor(rect.width / cell));
  const rows = Math.max(1, Math.floor(rect.height / cell));
  const cells: number[] = [];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const u = (i + 0.5 + (ctx.random() - 0.5) * 0.5) / cols;
      const v = (j + 0.5 + (ctx.random() - 0.5) * 0.5) / rows;
      if (inside(u, v)) cells.push(u, v);
    }
  }
  const visible = Math.min(ctx.count, cells.length / 2);
  const [r, g, b] = fill.color;
  for (let k = 0; k < ctx.count; k++) {
    const c = k < visible ? k : Math.floor(ctx.random() * Math.max(1, visible));
    const u = cells[c * 2] ?? 0.5;
    const v = cells[c * 2 + 1] ?? 0.5;
    out.position[k * 3] = rect.left + u * rect.width;
    out.position[k * 3 + 1] = rect.bottom + v * rect.height;
    out.position[k * 3 + 2] = 0;
    out.color[k * 3] = r;
    out.color[k * 3 + 1] = g;
    out.color[k * 3 + 2] = b;
    out.alpha[k] = k < visible ? fill.alpha : 0;
    out.size[k] = cell * 1.35;
    out.glyph[k] = Math.floor(ctx.random() * 10);
  }
  return visible;
}

/** Rect fallback when an anchor is missing: a centred box of the given viewport fractions. */
export function centredRect(ctx: LayoutContext, fw: number, fh: number): WorldRect {
  const w = ctx.viewport.width * fw;
  const h = ctx.viewport.height * fh;
  return { left: -w / 2, right: w / 2, top: h / 2, bottom: -h / 2, width: w, height: h, cx: 0, cy: 0 };
}
