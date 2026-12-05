import { artBounds, type SectionTransition } from './funnel';
import { PALETTE } from './palette';
import type { ParticleBuffers, Viewport } from './types';
import { clamp01, copyBuffers, createBuffers, createRandom, easeInOutCubic, smoothstep } from './util';

/**
 * Into the closing ocean: the current art collapses into one drop, which hits the water and sends a
 * ring wave outward. Each particle rides the expanding front until it reaches its place in the ocean,
 * then bobs there in a damped oscillation, so rings keep spreading behind the front.
 *
 * Timeline (fractions of D): splash 0..0.3 (staggered collapse into the drop), ring 0.3..0.8, ringing to 1.
 */

const SPLASH = 0.3;
const COLLAPSE = 0.2;
const RING = 0.5;

const [cr, cg, cb] = PALETTE.crest;
const [pr, pg, pb] = PALETTE.pearlLight;

export class RippleTransition implements SectionTransition {
  private readonly src: ParticleBuffers;
  private readonly start: Float32Array;
  private readonly dist: Float32Array;
  private readonly jitter: Float32Array;
  private readonly seed: Float32Array;
  private duration = 1;
  private ox = 0;
  private oy = 0;
  private maxDist = 1;
  private band = 10;
  private blob = 10;

  constructor(readonly count: number) {
    this.src = createBuffers(count);
    this.start = new Float32Array(count);
    this.dist = new Float32Array(count);
    this.jitter = new Float32Array(count);
    this.seed = new Float32Array(count);
  }

  begin(current: ParticleBuffers, target: ParticleBuffers, viewport: Viewport, durationSec: number): void {
    const n = this.count;
    const rnd = createRandom(0x71bb ^ Math.floor(performance.now()));
    copyBuffers(this.src, current);
    this.duration = durationSec;
    const { width: w, height: h } = viewport;
    const art = artBounds(current);
    this.ox = Math.max(-w * 0.35, Math.min(w * 0.35, art.cx));
    this.oy = Math.max(-h * 0.3, Math.min(h * 0.3, art.cy));
    this.blob = Math.min(w, h) * 0.035;
    const sp = current.position;
    const tp = target.position;
    let maxDist = 1;
    let maxSrc = 1;
    for (let i = 0; i < n; i++) {
      const i3 = i * 3;
      const d = Math.hypot(tp[i3] - this.ox, tp[i3 + 1] - this.oy);
      this.dist[i] = d;
      if (d > maxDist) maxDist = d;
      const s = Math.hypot(sp[i3] - this.ox, sp[i3 + 1] - this.oy);
      this.start[i] = s;
      if (s > maxSrc) maxSrc = s;
    }
    this.maxDist = maxDist;
    this.band = maxDist * 0.07;
    for (let i = 0; i < n; i++) {
      // Far particles start collapsing first, so all reach the drop together.
      this.start[i] = (1 - this.start[i] / maxSrc) * (SPLASH - COLLAPSE) * 0.9 + rnd() * 0.02;
      this.jitter[i] = rnd();
      this.seed[i] = rnd();
    }
  }

  step(elapsed: number, target: ParticleBuffers, out: ParticleBuffers): boolean {
    const D = this.duration;
    const t = elapsed / D;
    const { src, ox, oy, maxDist, band, blob } = this;
    const sp = src.position;
    const sc = src.color;
    const tp = target.position;
    const tcol = target.color;
    const op = out.position;
    const oc = out.color;
    const front = maxDist * clamp01((t - SPLASH) / RING) + band;
    const finish = 1 - smoothstep(0.9, 1, t);

    for (let i = 0; i < this.count; i++) {
      const i3 = i * 3;
      const seed = this.seed[i];
      const gx = tp[i3];
      const gy = tp[i3 + 1];
      const d = this.dist[i];
      const ux = d > 1e-3 ? (gx - ox) / d : Math.cos(seed * 6.283);
      const uy = d > 1e-3 ? (gy - oy) / d : Math.sin(seed * 6.283);
      const meanSize = (src.size[i] + target.size[i]) * 0.5;
      const flyGlyph = Math.floor(seed * 10 + t * 14) % 10;
      const ridingAlpha = 0.9 * Math.min(1, 0.3 + target.alpha[i] * 3);

      if (t < SPLASH) {
        // Collapse into the drop (a small disc), pulsing as it gathers.
        const m = easeInOutCubic(clamp01((t - this.start[i]) / COLLAPSE));
        const r = blob * Math.sqrt(this.jitter[i]) * (1 + 0.15 * Math.sin(elapsed * 9));
        const bx = ox + Math.cos(seed * 6.283) * r;
        const by = oy + Math.sin(seed * 6.283) * r;
        op[i3] = sp[i3] + (bx - sp[i3]) * m;
        op[i3 + 1] = sp[i3 + 1] + (by - sp[i3 + 1]) * m;
        op[i3 + 2] = sp[i3 + 2] * (1 - m);
        oc[i3] = sc[i3] + (pr - sc[i3]) * m;
        oc[i3 + 1] = sc[i3 + 1] + (pg - sc[i3 + 1]) * m;
        oc[i3 + 2] = sc[i3 + 2] + (pb - sc[i3 + 2]) * m;
        out.alpha[i] = src.alpha[i] + (ridingAlpha - src.alpha[i]) * m;
        out.size[i] = src.size[i] + (meanSize * 0.75 - src.size[i]) * m;
        out.glyph[i] = m > 0.5 ? flyGlyph : src.glyph[i];
        continue;
      }

      const rr = front - this.jitter[i] * band;
      if (rr < d) {
        // Riding the ring front (a band of digits, brightest at its leading edge).
        const r = Math.max(0, rr);
        const lead = this.jitter[i];
        const lift = Math.sin(Math.PI * lead) * band * 0.25;
        op[i3] = ox + ux * r;
        op[i3 + 1] = oy + uy * r + lift;
        op[i3 + 2] = tp[i3 + 2] * (d > 0 ? r / d : 1);
        const k = 1 - lead;
        oc[i3] = pr + (cr - pr) * k;
        oc[i3 + 1] = pg + (cg - pg) * k;
        oc[i3 + 2] = pb + (cb - pb) * k;
        out.alpha[i] = ridingAlpha;
        out.size[i] = meanSize * (0.75 + 0.25 * k);
        out.glyph[i] = flyGlyph;
      } else {
        // Arrived: damped radial bob around the live target, fading into the ocean's own look.
        const since = ((rr - d) / Math.max(1, maxDist)) * RING * D; // seconds since the front passed
        const settle = clamp01(since / 0.5);
        const bob = band * 0.5 * Math.sin(since * 11) * Math.exp(-since / 0.4) * finish;
        op[i3] = gx + ux * bob;
        op[i3 + 1] = gy + uy * bob;
        op[i3 + 2] = tp[i3 + 2];
        oc[i3] = pr + (tcol[i3] - pr) * settle;
        oc[i3 + 1] = pg + (tcol[i3 + 1] - pg) * settle;
        oc[i3 + 2] = pb + (tcol[i3 + 2] - pb) * settle;
        out.alpha[i] = ridingAlpha + (target.alpha[i] - ridingAlpha) * settle;
        out.size[i] = meanSize * 0.75 + (target.size[i] - meanSize * 0.75) * settle;
        out.glyph[i] = settle > 0.5 ? target.glyph[i] : flyGlyph;
      }
    }
    return t >= 1;
  }
}
