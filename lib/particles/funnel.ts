import { PALETTE } from './palette';
import type { ParticleBuffers, Viewport } from './types';
import { clamp01, copyBuffers, createBuffers, createRandom, easeInOutCubic, easeOutCubic } from './util';

/**
 * The signature section transition. Every particle
 *   1. gathers from where it is now into a vortex funnel (staggered by distance to the funnel),
 *   2. orbits down the funnel while it drains, speeding up towards the neck,
 *   3. leaves the neck inside a falling drop (exits are clustered into drops),
 *   4. bursts out of its drop and flies to its target.
 * Exit order follows the target's height, so the next formation assembles bottom-up.
 *
 * All phases are fractions of the transition duration D, so the choreography scales with it.
 */

const GATHER_SPREAD = 0.11; // gather start stagger (×D)
const GATHER = 0.3; // gather length (×D)
const DRAIN_START = 0.24;
const DRAIN = 0.42;
const FALL = 0.07;
const FLIGHT = 0.25;
const RANK_BINS = 256;

/** Alpha-weighted centre and extent of the visible particles of a formation (world units). */
export function artBounds(buf: ParticleBuffers): { cx: number; cy: number; top: number; bottom: number; left: number; right: number } {
  const p = buf.position;
  let sx = 0;
  let sy = 0;
  let sw = 0;
  let top = -Infinity;
  let bottom = Infinity;
  let left = Infinity;
  let right = -Infinity;
  for (let i = 0; i < buf.count; i++) {
    const a = buf.alpha[i];
    if (a < 0.05) continue;
    const x = p[i * 3];
    const y = p[i * 3 + 1];
    sx += x * a;
    sy += y * a;
    sw += a;
    if (y > top) top = y;
    if (y < bottom) bottom = y;
    if (x < left) left = x;
    if (x > right) right = x;
  }
  if (sw === 0) return { cx: 0, cy: 0, top: 0, bottom: 0, left: 0, right: 0 };
  return { cx: sx / sw, cy: sy / sw, top, bottom, left, right };
}

/** Writes the empirical CDF (0..1) of `values` into `out` with a histogram: O(n). */
export function cdfRank(values: Float32Array, out: Float32Array, bins = 256): void {
  const n = values.length;
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < n; i++) {
    if (values[i] < min) min = values[i];
    if (values[i] > max) max = values[i];
  }
  const span = Math.max(1e-6, max - min);
  const hist = new Float32Array(bins + 1);
  for (let i = 0; i < n; i++) hist[Math.min(bins - 1, Math.floor(((values[i] - min) / span) * bins)) + 1]++;
  for (let b = 1; b <= bins; b++) hist[b] += hist[b - 1];
  for (let i = 0; i < n; i++) {
    const pos = ((values[i] - min) / span) * bins;
    const b = Math.min(bins - 1, Math.floor(pos));
    out[i] = (hist[b] + (hist[b + 1] - hist[b]) * (pos - b)) / n;
  }
}

/** A section transition: snapshot what is on screen, then blend it into the destination formation. */
export interface SectionTransition {
  begin(current: ParticleBuffers, target: ParticleBuffers, viewport: Viewport, durationSec: number): void;
  step(elapsed: number, target: ParticleBuffers, out: ParticleBuffers): boolean;
}

const [mr, mg, mb] = PALETTE.mallardLight;
const [pr, pg, pb] = PALETTE.pearlLight;
const [cr, cg, cb] = PALETTE.crest;

export class FunnelTransition implements SectionTransition {
  private readonly src: ParticleBuffers;
  private readonly rank: Float32Array;
  private readonly start: Float32Array;
  private readonly exit: Float32Array;
  private readonly level: Float32Array;
  private readonly theta0: Float32Array;
  private readonly seed: Float32Array;
  private readonly dropFrac: Float32Array;
  private duration = 1;
  private fx = 0;
  private neckY = 0;
  private mouthY = 0;
  private radius = 0;
  private dropRadius = 6;

  constructor(readonly count: number) {
    this.src = createBuffers(count);
    this.rank = new Float32Array(count);
    this.start = new Float32Array(count);
    this.exit = new Float32Array(count);
    this.level = new Float32Array(count);
    this.theta0 = new Float32Array(count);
    this.seed = new Float32Array(count);
    this.dropFrac = new Float32Array(count);
  }

  /** Snapshots `current` (what is on screen) and plans every particle's route to `target`. */
  begin(current: ParticleBuffers, target: ParticleBuffers, viewport: Viewport, durationSec: number): void {
    const n = this.count;
    const rnd = createRandom(0x5eed ^ Math.floor(performance.now()));
    copyBuffers(this.src, current);
    this.duration = durationSec;
    const { width: w, height: h } = viewport;
    const tp = target.position;
    // Drip above the destination's art (the portrait, the laptop, the skill icon), not the screen centre:
    // the neck sits just over the art's top, the cone stays on screen.
    const art = artBounds(target);
    this.radius = Math.min(w * 0.22, h * 0.3);
    const margin = this.radius * 1.05;
    this.fx = Math.max(-w / 2 + margin, Math.min(w / 2 - margin, art.cx));
    this.neckY = Math.max(-h * 0.1, Math.min(h * 0.14, art.top + h * 0.03));
    this.mouthY = this.neckY + h * 0.3;
    this.dropRadius = Math.max(4, Math.min(w, h) * 0.008);

    // Exit order = empirical CDF of target height (+ jitter), computed with a histogram: O(n).
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < n; i++) {
      const y = tp[i * 3 + 1];
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const span = Math.max(1, maxY - minY);
    const key = this.rank;
    const hist = new Float32Array(RANK_BINS + 1);
    for (let i = 0; i < n; i++) {
      const v = clamp01((tp[i * 3 + 1] - minY) / span + (rnd() - 0.5) * 0.06);
      key[i] = v;
      hist[Math.min(RANK_BINS - 1, Math.floor(v * RANK_BINS)) + 1]++;
    }
    for (let b = 1; b <= RANK_BINS; b++) hist[b] += hist[b - 1];
    for (let i = 0; i < n; i++) {
      const pos = key[i] * RANK_BINS;
      const b = Math.min(RANK_BINS - 1, Math.floor(pos));
      key[i] = (hist[b] + (hist[b + 1] - hist[b]) * (pos - b)) / n;
    }

    const drops = viewport.mobile ? 16 : 24;
    const sp = current.position;
    const maxDist = Math.hypot(w, h) * 0.6;
    for (let i = 0; i < n; i++) {
      const dx = sp[i * 3] - this.fx;
      const dy = sp[i * 3 + 1] - this.mouthY;
      const d = Math.min(1, Math.hypot(dx, dy) / maxDist);
      this.start[i] = (d * 0.8 + rnd() * 0.2) * GATHER_SPREAD;
      const x = this.rank[i] * drops;
      const k = Math.min(drops - 1, Math.floor(x));
      const f = x - k;
      this.dropFrac[i] = f;
      const scheduled = DRAIN_START + ((k + f * 0.3) / drops) * DRAIN;
      this.exit[i] = Math.max(scheduled, this.start[i] + GATHER + 0.03);
      this.level[i] = clamp01(0.12 + 0.88 * Math.sqrt(this.rank[i]) + (rnd() - 0.5) * 0.08);
      this.theta0[i] = Math.atan2(dy, dx) + (rnd() - 0.5) * 0.6;
      this.seed[i] = rnd();
    }
  }

  /** Writes the blended state at `elapsed` seconds into `out`. Returns true once finished. */
  step(elapsed: number, target: ParticleBuffers, out: ParticleBuffers): boolean {
    const D = this.duration;
    const t = elapsed / D;
    const { src, fx, neckY, mouthY, radius } = this;
    const depth = mouthY - neckY;
    const rNeck = 3;
    const tp = target.position;
    const tc = target.color;
    const sp = src.position;
    const sc = src.color;
    const op = out.position;
    const oc = out.color;
    const spinRate = 2.6 * D; // radians per unit of normalised time

    for (let i = 0; i < this.count; i++) {
      const i3 = i * 3;
      const s = this.start[i];
      const e = this.exit[i];
      const seed = this.seed[i];
      let x: number;
      let y: number;
      let z: number;
      let r: number;
      let g: number;
      let b: number;
      let a: number;
      let size: number;
      const meanSize = (src.size[i] + target.size[i]) * 0.5;

      if (t <= e) {
        // Phases 1–2: gathering into / orbiting down the funnel.
        const arrive = s + GATHER;
        let lvl = this.level[i];
        if (t > arrive) lvl *= ((e - t) / Math.max(1e-3, e - arrive)) ** 0.75;
        const theta = this.theta0[i] + Math.max(0, t - s) * spinRate + 6.5 * (1 - lvl) * (1 - lvl);
        const fr = rNeck + (radius - rNeck) * lvl ** 1.7;
        const ct = Math.cos(theta);
        const st = Math.sin(theta);
        const bx = fx + fr * ct;
        const by = neckY + lvl * depth;
        const bz = fr * st * 0.85;
        // Funnel tint: mallard rim → pearl → crest at the neck; the far side is dimmer.
        const k = 1 - lvl;
        const shade = 0.62 + 0.38 * (0.5 + 0.5 * st);
        const fr0 = (k < 0.6 ? mr + (pr - mr) * (k / 0.6) : pr + (cr - pr) * ((k - 0.6) / 0.4)) * shade;
        const fg0 = (k < 0.6 ? mg + (pg - mg) * (k / 0.6) : pg + (cg - pg) * ((k - 0.6) / 0.4)) * shade;
        const fb0 = (k < 0.6 ? mb + (pb - mb) * (k / 0.6) : pb + (cb - pb) * ((k - 0.6) / 0.4)) * shade;
        const funnelSize = meanSize * (0.7 + 0.25 * lvl);
        if (t < arrive) {
          const u = clamp01((t - s) / GATHER);
          const m = easeInOutCubic(u);
          const swirl = Math.sin(Math.PI * u) * 0.18 * (seed < 0.5 ? -1 : 1);
          const dx = bx - sp[i3];
          const dy = by - sp[i3 + 1];
          x = sp[i3] + dx * m - dy * swirl;
          y = sp[i3 + 1] + dy * m + dx * swirl;
          z = sp[i3 + 2] + (bz - sp[i3 + 2]) * m;
          r = sc[i3] + (fr0 - sc[i3]) * m;
          g = sc[i3 + 1] + (fg0 - sc[i3 + 1]) * m;
          b = sc[i3 + 2] + (fb0 - sc[i3 + 2]) * m;
          a = src.alpha[i] + (0.85 - src.alpha[i]) * m;
          size = src.size[i] + (funnelSize - src.size[i]) * m;
        } else {
          x = bx;
          y = by;
          z = bz;
          r = fr0;
          g = fg0;
          b = fb0;
          a = 0.85;
          size = funnelSize;
        }
        out.glyph[i] = Math.floor(seed * 10 + t * 14) % 10;
      } else {
        // Phase 3: falling inside a drop (later exits sit higher → teardrop shape).
        const tf = (t - e) * D;
        const fallT = Math.min(tf, FALL * D);
        const angle = seed * Math.PI * 2;
        const spread = this.dropRadius * (1 - this.dropFrac[i] * 0.55) * Math.sqrt((seed * 7.31) % 1);
        const fallY = neckY - 40 * fallT - 2400 * fallT * fallT;
        const dropX = fx + Math.cos(angle) * spread;
        const dropY = fallY + Math.sin(angle) * spread * 1.4 + this.dropFrac[i] * this.dropRadius * 2.2;
        const flight = clamp01((t - e - FALL) / FLIGHT);
        if (flight <= 0) {
          x = dropX;
          y = dropY;
          z = 0;
          r = cr;
          g = cg;
          b = cb;
          a = 0.95;
          size = meanSize * 0.7;
          out.glyph[i] = Math.floor(seed * 10 + t * 14) % 10;
        } else {
          // Phase 4: flight to the target along a curved (quadratic) path.
          const m = easeOutCubic(flight);
          const tx = tp[i3];
          const ty = tp[i3 + 1];
          const tz = tp[i3 + 2];
          const dx = tx - dropX;
          const dy = ty - dropY;
          const bend = (seed - 0.5) * 0.7;
          const cx = dropX + dx * 0.5 - dy * bend;
          const cy = dropY + dy * 0.5 + dx * bend;
          const im = 1 - m;
          x = im * im * dropX + 2 * im * m * cx + m * m * tx;
          y = im * im * dropY + 2 * im * m * cy + m * m * ty;
          z = tz * m;
          r = cr + (tc[i3] - cr) * m;
          g = cg + (tc[i3 + 1] - cg) * m;
          b = cb + (tc[i3 + 2] - cb) * m;
          a = 0.95 + (target.alpha[i] - 0.95) * m;
          size = meanSize * 0.7 + (target.size[i] - meanSize * 0.7) * m;
          out.glyph[i] = m > 0.6 ? target.glyph[i] : Math.floor(seed * 10 + t * 14) % 10;
        }
      }
      op[i3] = x;
      op[i3 + 1] = y;
      op[i3 + 2] = z;
      oc[i3] = r;
      oc[i3 + 1] = g;
      oc[i3 + 2] = b;
      out.alpha[i] = a;
      out.size[i] = size;
    }
    return t >= 1;
  }
}
