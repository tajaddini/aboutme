import { artBounds, cdfRank, type SectionTransition } from './funnel';
import { PALETTE } from './palette';
import type { ParticleBuffers, Viewport } from './types';
import { clamp01, copyBuffers, createBuffers, createRandom, easeInOutCubic, easeOutCubic } from './util';

/**
 * Going back up: every particle leaves the current art, joins one river of digits that winds up the
 * screen and pours into the destination, where it spreads out to its target. The river is a cubic
 * Bézier with a travelling meander; particles enter it in turn, so it flows continuously.
 *
 * Timeline (fractions of D): enter the river at 0.16..0.58 after a 0.16 gather, flow for 0.20, fly 0.22.
 */

const GATHER = 0.16;
const ENTER0 = 0.16;
const ENTER_SPREAD = 0.42;
const FLOW = 0.2;
const FLIGHT = 0.22;

const [mr, mg, mb] = PALETTE.mallardLight;
const [pr, pg, pb] = PALETTE.pearlLight;

export class StreamTransition implements SectionTransition {
  private readonly src: ParticleBuffers;
  private readonly enter: Float32Array;
  private readonly lane: Float32Array;
  private readonly seed: Float32Array;
  private readonly tmpA: Float32Array;
  private readonly tmpB: Float32Array;
  private duration = 1;
  // Bézier control points of the river centreline.
  private x0 = 0;
  private y0 = 0;
  private x1 = 0;
  private y1 = 0;
  private x2 = 0;
  private y2 = 0;
  private x3 = 0;
  private y3 = 0;
  private width = 20;
  private meander = 20;

  constructor(readonly count: number) {
    this.src = createBuffers(count);
    this.enter = new Float32Array(count);
    this.lane = new Float32Array(count);
    this.seed = new Float32Array(count);
    this.tmpA = new Float32Array(count);
    this.tmpB = new Float32Array(count);
  }

  begin(current: ParticleBuffers, target: ParticleBuffers, viewport: Viewport, durationSec: number): void {
    const n = this.count;
    const rnd = createRandom(0x51ea ^ Math.floor(performance.now()));
    copyBuffers(this.src, current);
    this.duration = durationSec;
    const { width: w, height: h } = viewport;
    const from = artBounds(current);
    const to = artBounds(target);
    const side = rnd() < 0.5 ? -1 : 1;
    this.x0 = from.cx * 0.6;
    this.y0 = -h * 0.42;
    this.x3 = Math.max(-w * 0.4, Math.min(w * 0.4, to.cx));
    this.y3 = Math.max(-h * 0.2, Math.min(h * 0.4, to.cy));
    const dy = this.y3 - this.y0;
    this.x1 = this.x0 + side * w * 0.2;
    this.y1 = this.y0 + dy * 0.35;
    this.x2 = this.x3 - side * w * 0.2;
    this.y2 = this.y0 + dy * 0.7;
    this.width = Math.max(10, Math.min(w, h) * 0.035);
    this.meander = Math.min(w, h) * 0.05;

    // Entry order: particles near the river's source leave first, and the art fills from the mouth outward.
    const sp = current.position;
    const tp = target.position;
    for (let i = 0; i < n; i++) {
      const i3 = i * 3;
      this.tmpA[i] = Math.hypot(sp[i3] - this.x0, sp[i3 + 1] - this.y0);
      this.tmpB[i] = Math.hypot(tp[i3] - this.x3, tp[i3 + 1] - this.y3);
    }
    cdfRank(this.tmpA, this.tmpA);
    cdfRank(this.tmpB, this.tmpB);
    for (let i = 0; i < n; i++) {
      const key = clamp01(0.45 * this.tmpA[i] + 0.55 * this.tmpB[i] + (rnd() - 0.5) * 0.08);
      this.enter[i] = ENTER0 + key * ENTER_SPREAD;
      this.lane[i] = (rnd() + rnd() + rnd() - 1.5) / 1.5;
      this.seed[i] = rnd();
    }
  }

  step(elapsed: number, target: ParticleBuffers, out: ParticleBuffers): boolean {
    const D = this.duration;
    const t = elapsed / D;
    const tc = elapsed; // seconds, for travelling waves
    const { src, x0, y0, x1, y1, x2, y2, x3, y3, width, meander } = this;
    const sp = src.position;
    const sc = src.color;
    const tp = target.position;
    const tcol = target.color;
    const op = out.position;
    const oc = out.color;

    for (let i = 0; i < this.count; i++) {
      const i3 = i * 3;
      const e = this.enter[i];
      const gs = e - GATHER;
      const seed = this.seed[i];
      const lane = this.lane[i];
      if (t <= gs) {
        op[i3] = sp[i3];
        op[i3 + 1] = sp[i3 + 1];
        op[i3 + 2] = sp[i3 + 2];
        oc[i3] = sc[i3];
        oc[i3 + 1] = sc[i3 + 1];
        oc[i3 + 2] = sc[i3 + 2];
        out.alpha[i] = src.alpha[i];
        out.size[i] = src.size[i];
        out.glyph[i] = src.glyph[i];
        continue;
      }
      const flow = (t - e) / FLOW;
      const p = flow <= 0 ? 0 : flow >= 1 ? 1 : flow * (0.65 + 0.35 * flow);
      // River point at parameter p for this particle's lane.
      const q = 1 - p;
      const bx = q * q * q * x0 + 3 * q * q * p * x1 + 3 * q * p * p * x2 + p * p * p * x3;
      const by = q * q * q * y0 + 3 * q * q * p * y1 + 3 * q * p * p * y2 + p * p * p * y3;
      let tx = 3 * q * q * (x1 - x0) + 6 * q * p * (x2 - x1) + 3 * p * p * (x3 - x2);
      let ty = 3 * q * q * (y1 - y0) + 6 * q * p * (y2 - y1) + 3 * p * p * (y3 - y2);
      const tl = Math.hypot(tx, ty) || 1;
      tx /= tl;
      ty /= tl;
      const belly = Math.sin(Math.PI * p);
      const off =
        lane * width * (0.45 + 0.55 * belly) +
        Math.sin(p * 9 - tc * 3.2) * meander * belly +
        Math.sin(seed * 40 + tc * 6) * width * 0.12;
      const rx = bx - ty * off;
      const ry = by + tx * off;
      const rz = Math.sin(seed * 13 + p * 6) * width * 0.6;
      const glint = Math.max(0, Math.sin(p * 14 - tc * 8 + lane * 2)) ** 3;
      const wr = mr + (pr - mr) * glint;
      const wg = mg + (pg - mg) * glint;
      const wb = mb + (pb - mb) * glint;
      const meanSize = (src.size[i] + target.size[i]) * 0.5;
      const riverSize = meanSize * 0.8;
      const riverGlyph = Math.floor(seed * 10 + t * 14) % 10;

      if (t < e) {
        // Gather: leave the art for the river's source.
        const m = easeInOutCubic(clamp01((t - gs) / GATHER));
        op[i3] = sp[i3] + (rx - sp[i3]) * m;
        op[i3 + 1] = sp[i3 + 1] + (ry - sp[i3 + 1]) * m;
        op[i3 + 2] = sp[i3 + 2] + (rz - sp[i3 + 2]) * m;
        oc[i3] = sc[i3] + (wr - sc[i3]) * m;
        oc[i3 + 1] = sc[i3 + 1] + (wg - sc[i3 + 1]) * m;
        oc[i3 + 2] = sc[i3 + 2] + (wb - sc[i3 + 2]) * m;
        out.alpha[i] = src.alpha[i] + (0.85 - src.alpha[i]) * m;
        out.size[i] = src.size[i] + (riverSize - src.size[i]) * m;
        out.glyph[i] = m > 0.4 ? riverGlyph : src.glyph[i];
      } else if (flow < 1) {
        op[i3] = rx;
        op[i3 + 1] = ry;
        op[i3 + 2] = rz;
        oc[i3] = wr;
        oc[i3 + 1] = wg;
        oc[i3 + 2] = wb;
        out.alpha[i] = 0.85;
        out.size[i] = riverSize;
        out.glyph[i] = riverGlyph;
      } else {
        // Leave the mouth and spread out to the target along a curved path.
        const m = easeOutCubic(clamp01((t - e - FLOW) / FLIGHT));
        const gx = tp[i3];
        const gy = tp[i3 + 1];
        const dx = gx - rx;
        const dy = gy - ry;
        const bend = (seed - 0.5) * 0.6;
        const cx = rx + dx * 0.5 - dy * bend;
        const cy = ry + dy * 0.5 + dx * bend;
        const im = 1 - m;
        op[i3] = im * im * rx + 2 * im * m * cx + m * m * gx;
        op[i3 + 1] = im * im * ry + 2 * im * m * cy + m * m * gy;
        op[i3 + 2] = rz + (tp[i3 + 2] - rz) * m;
        oc[i3] = wr + (tcol[i3] - wr) * m;
        oc[i3 + 1] = wg + (tcol[i3 + 1] - wg) * m;
        oc[i3 + 2] = wb + (tcol[i3 + 2] - wb) * m;
        out.alpha[i] = 0.85 + (target.alpha[i] - 0.85) * m;
        out.size[i] = riverSize + (target.size[i] - riverSize) * m;
        out.glyph[i] = m > 0.6 ? target.glyph[i] : riverGlyph;
      }
    }
    return t >= 1;
  }
}
