import { PALETTE } from '../../palette';
import type { Formation, FormationPointer, FrameContext, LayoutContext, ParticleBuffers } from '../../types';
import { clamp01, hex, type RGB, smoothstep } from '../../util';
import { type FieldSample, InteractionField } from './field';
import { OWL, Whirlpool } from './whirlpool';

/**
 * Top-down ocean of digits. Particles sit on a jittered grid that drifts with the current
 * (wrapping off-screen), displaced by Gerstner-style directional waves. Height drives colour
 * (crests → pearlescent), size and the digit itself, so wave fronts read as rolling numbers.
 *
 * With `shore`, depth shallows towards the bottom anchor edge: waves shorten, steepen and bend
 * parallel to the beach, and the waterline swashes up and down. Digits get lighter as the water
 * shoals, then dissolve (alpha, size and a per-digit threshold) before the waterline, so the shore
 * is drawn by negative space only: there is no foam line.
 */

export interface OceanOptions {
  id: string;
  /** Anchor whose bottom edge is the shoreline. Without it the water fills the viewport (no shore). */
  shoreAnchor?: string;
  interactive: boolean;
  /** Wave energy multiplier (1 = landing). */
  energy: number;
  /** Global alpha multiplier. */
  opacity: number;
  /** Optional anchor whose area is dimmed so DOM text above it stays legible. */
  quietAnchor?: string;
}

interface Wave {
  kx: number;
  ky: number;
  omega: number;
  amp: number;
  /** Horizontal (Gerstner) displacement in px along the travel direction. */
  push: number;
  dx: number;
  dy: number;
  phase: number;
}

/** Digit colours by depth, deep → shallow (deep: mallard; shallow: lighter, sky-leaning mallard). */
const DEPTH_STOPS: readonly RGB[] = [
  hex('#3a9d86'),
  hex('#43a891'),
  hex('#4fb59f'),
  hex('#68c4bb'),
  hex('#8dd5d6'),
  hex('#b4e4ee'),
];
const LUT_SIZE = 64;
const DEPTH_LUT = (() => {
  const lut = new Float32Array(LUT_SIZE * 3);
  for (let k = 0; k < LUT_SIZE; k++) {
    const t = (k / (LUT_SIZE - 1)) * (DEPTH_STOPS.length - 1);
    const s = Math.min(DEPTH_STOPS.length - 2, Math.floor(t));
    const f = t - s;
    for (let c = 0; c < 3; c++) lut[k * 3 + c] = DEPTH_STOPS[s][c] + (DEPTH_STOPS[s + 1][c] - DEPTH_STOPS[s][c]) * f;
  }
  return lut;
})();

/** Owl palette by mask class: r, g, b, alpha, size multiplier. */
const OWL_STYLE = (() => {
  const t = new Float32Array(7 * 5);
  const set = (cls: number, c: RGB, alpha: number, size: number) => t.set([c[0], c[1], c[2], alpha, size], cls * 5);
  set(OWL.body, hex('#6fcdb6'), 1, 1.18);
  set(OWL.wing, hex('#2f8a76'), 0.8, 1.05);
  set(OWL.face, hex('#a9e0d0'), 1, 1.18);
  set(OWL.eye, PALETTE.crest, 1, 1.3);
  set(OWL.pupil, PALETTE.bg, 0.03, 1);
  set(OWL.beak, PALETTE.copper, 1, 1.2);
  return t;
})();

const SHORE_BINS = 192;
const [pearlR, pearlG, pearlB] = PALETTE.pearlLight;
const [skyR, skyG, skyB] = PALETTE.pearlSky;
const [foamR, foamG, foamB] = PALETTE.foam;

export class OceanFormation implements Formation {
  readonly id: string;
  readonly pointer?: FormationPointer;
  private readonly opts: OceanOptions;
  private readonly shore: boolean;
  private n = 0;
  private used = 0;
  private bx = new Float32Array(0);
  private by = new Float32Array(0);
  private seed = new Float32Array(0);
  private digit = new Uint8Array(0);
  private x0 = 0;
  private y0 = 0;
  private domW = 1;
  private domH = 1;
  private spacing = 10;
  private waves: Wave[] = [];
  private current = { x: 0, y: 0 };
  private shoreBase = new Float32Array(SHORE_BINS);
  private swash = new Float32Array(SHORE_BINS);
  private swashMax = 0;
  private shelf = 1;
  private fadeLen = 1;
  private depthSpan = 1;
  private quiet: { left: number; right: number; top: number; bottom: number; feather: number } | null = null;
  private readonly field = new InteractionField();
  private readonly whirl = new Whirlpool();
  private readonly sample: FieldSample = { height: 0, pushX: 0, pushY: 0, wake: 0, foam: 0 };
  private drag: { x: number; y: number; moved: boolean } | null = null;
  private lastTime = 0;

  constructor(opts: OceanOptions) {
    this.opts = opts;
    this.id = opts.id;
    this.shore = !!opts.shoreAnchor;
    if (opts.interactive) this.pointer = this.createPointer();
  }

  layout(ctx: LayoutContext, out: ParticleBuffers): void {
    const { width: W, height: H } = ctx.viewport;
    const rect = this.opts.shoreAnchor ? ctx.anchor(this.opts.shoreAnchor) : null;
    const top = H / 2;
    const shoreY = this.shore && rect ? rect.bottom : -H / 2;
    const oceanH = top - shoreY;
    this.swashMax = this.shore ? Math.max(16, oceanH * 0.06) : 0;
    this.shelf = Math.max(120, oceanH * 0.5);
    this.fadeLen = Math.max(90, oceanH * 0.2);
    this.depthSpan = Math.max(1, oceanH * 0.95);

    // Gentle beach curve (static world-space seabed); the waterline swashes around it.
    for (let b = 0; b < SHORE_BINS; b++) {
      const x = -W / 2 + (b / (SHORE_BINS - 1)) * W;
      // Never below the anchor's bottom edge, even at full swash: the shore text stays clear.
      this.shoreBase[b] = this.shore
        ? shoreY + this.swashMax + H * 0.028 + H * 0.022 * Math.sin(x * 0.0026 + 0.8) + H * 0.011 * Math.sin(x * 0.0067 - 1.9) + H * 0.004 * Math.sin(x * 0.019)
        : shoreY - H;
    }

    // Particle grid over the drift domain (viewport + margins, down to the lowest swash). Digits keep a
    // readable minimum pitch: on big or small screens only as many particles as fit are shown.
    this.n = ctx.count;
    const margin = Math.max(W, H) * 0.04;
    const bottom = this.shore ? shoreY - 4 : -H / 2 - margin;
    this.x0 = -W / 2 - margin;
    this.y0 = bottom;
    this.domW = W + margin * 2;
    const domTop = top + margin;
    const area = this.domW * (domTop - bottom);
    const minPitch = ctx.viewport.mobile ? 9 : Math.min(14, Math.max(10.5, W / 150));
    let s = Math.max(minPitch, Math.sqrt(area / this.n));
    let cols = Math.ceil(this.domW / s);
    let rows = Math.ceil((domTop - bottom) / s);
    while (cols * rows > this.n) {
      s *= 1.01;
      cols = Math.ceil(this.domW / s);
      rows = Math.ceil((domTop - bottom) / s);
    }
    this.spacing = s;
    this.domW = cols * s;
    this.domH = rows * s;
    this.used = cols * rows;
    this.bx = new Float32Array(this.n);
    this.by = new Float32Array(this.n);
    this.seed = new Float32Array(this.n);
    this.digit = new Uint8Array(this.n);
    for (let k = 0; k < this.n; k++) {
      const c = k % cols;
      const r = Math.floor(k / cols);
      this.bx[k] = (c + 0.5 + (ctx.random() - 0.5) * 0.45) * s;
      this.by[k] = (r + 0.5 + (ctx.random() - 0.5) * 0.45) * s;
      this.seed[k] = ctx.random();
      this.digit[k] = Math.floor(ctx.random() * 10);
      out.glyph[k] = this.digit[k];
      out.alpha[k] = 0;
      // Spare particles (beyond the grid) idle invisibly at the bottom centre.
      if (k >= this.used) {
        out.position[k * 3] = (ctx.random() - 0.5) * W * 0.5;
        out.position[k * 3 + 1] = shoreY;
        out.position[k * 3 + 2] = 0;
        out.size[k] = s;
      }
    }

    // Waves: mostly travelling down towards the shore; lengths scale with the screen.
    const e = this.opts.energy;
    const L = Math.max(W, H * 1.3);
    const spec: [deg: number, len: number, amp: number][] = this.shore
      ? [
          [-8, 0.22, 0.4],
          [13, 0.145, 0.3],
          [-24, 0.095, 0.2],
          [31, 0.06, 0.13],
          [3, 0.038, 0.1],
        ]
      : [
          [-40, 0.3, 0.34],
          [25, 0.19, 0.27],
          [-75, 0.12, 0.18],
          [60, 0.075, 0.13],
          [5, 0.045, 0.1],
        ];
    this.waves = spec.map(([deg, len, amp], k) => {
      const a = (deg * Math.PI) / 180;
      const lambda = len * L;
      const kk = (Math.PI * 2) / lambda;
      const dx = Math.sin(a);
      const dy = -Math.cos(a);
      const speed = 4.2 * Math.sqrt(lambda) * (this.shore ? 1 : 0.7);
      return {
        kx: kk * dx,
        ky: kk * dy,
        omega: kk * speed,
        amp: amp * e,
        push: lambda * 0.06 * amp * e,
        dx,
        dy,
        phase: k * 1.93,
      };
    });
    this.current = this.shore ? { x: 6, y: -13 } : { x: 8, y: 3 };

    const q = this.opts.quietAnchor ? ctx.anchor(this.opts.quietAnchor) : null;
    this.quiet = q ? { left: q.left, right: q.right, top: q.top, bottom: q.bottom, feather: Math.min(W, H) * 0.1 } : null;

    if (this.opts.interactive) {
      this.field.resize(-W / 2, W / 2, shoreY - this.swashMax, top, Math.max(9, s * 0.95));
      this.whirl.configure(W, oceanH);
    }
  }

  update(frame: FrameContext, out: ParticleBuffers): void {
    const t = frame.time;
    const { opts, waves, field, whirl, sample } = this;
    const interactive = opts.interactive && !frame.reducedMotion;
    if (interactive) {
      field.step(frame.dt, t);
      if (whirl.justReleased(this.lastTime, t)) field.burst(whirl.cx, whirl.cy, whirl.radius * 0.7, t);
    }
    const spin = interactive ? whirl.advance(frame.dt, t) : 0;
    const whirlEnv = interactive ? whirl.envelope(t) : 0;
    const reveal = interactive ? whirl.reveal(t) : 0;
    const release = interactive ? whirl.release(t) : 0;
    this.lastTime = t;
    const fieldOn = interactive && field.active;

    const W = frame.viewport.width;
    const shore = this.shore;
    const shelf = this.shelf;
    const beta = 1.7;
    const betaL3 = (beta * shelf) / 3;

    // Swash per shore bin: the waterline rides up the beach on each arriving crest.
    if (shore) {
      const w0 = waves[0];
      const w1 = waves[1];
      for (let b = 0; b < SHORE_BINS; b++) {
        const x = -W / 2 + (b / (SHORE_BINS - 1)) * W;
        const psi = betaL3; // ψ at the shoreline (u = 0, s = 1)
        const p = w0.amp * Math.sin(w0.kx * 0.35 * x + w0.ky * psi - w0.omega * t + w0.phase - 0.6) +
          w1.amp * Math.sin(w1.kx * 0.35 * x + w1.ky * psi - w1.omega * t + w1.phase - 0.6);
        const norm = Math.max(0, Math.min(1, 0.5 + p / ((w0.amp + w1.amp) * 1.4)));
        // Uneven reach along the beach: some stretches wash further up than others.
        const reach = 0.65 + 0.35 * Math.sin(x * 0.0047 + t * 0.13) * Math.sin(x * 0.0113 - 0.4);
        this.swash[b] = this.swashMax * reach * (norm * norm * (3 - 2 * norm)) + 3 * Math.sin(x * 0.019 + t * 0.55);
      }
    }

    const { bx, by, seed, digit, x0, y0, domW, domH, fadeLen, depthSpan } = this;
    const cx = this.current.x * t;
    const cy = this.current.y * t;
    const pos = out.position;
    const col = out.color;
    const s = this.spacing;
    const baseSize = s * 1.42;
    const eddy = s * 0.55;
    const opacity = opts.opacity;
    const binScale = (SHORE_BINS - 1) / W;
    const quiet = this.quiet;
    const whirlR = whirl.radius;
    const whirlR2 = whirlR * whirlR * 1.6;
    const iridT = t * 0.35;

    for (let i = 0; i < this.used; i++) {
      // Drift with the current, wrapping inside the (off-screen-margined) domain.
      let x = bx[i] + cx;
      let y = by[i] + cy;
      x = x0 + (((x % domW) + domW) % domW);
      y = y0 + (((y % domH) + domH) % domH);
      x += eddy * Math.sin(y * 0.0043 + t * 0.21 + 1.7);
      y += eddy * Math.sin(x * 0.0037 - t * 0.17);

      // Shore geometry.
      let bin = ((x + W / 2) * binScale) | 0;
      bin = bin < 0 ? 0 : bin >= SHORE_BINS ? SHORE_BINS - 1 : bin;
      const shoreY = this.shoreBase[bin];
      const u = y - shoreY;
      let sh = 0; // 0 offshore → 1 at the beach
      let psi = y;
      if (shore) {
        sh = u <= 0 ? 1 : u >= shelf ? 0 : 1 - u / shelf;
        psi = u + betaL3 * (1 - sh * sh * sh) + (u < 0 ? beta * u : 0);
      }
      const refract = 1 - 0.65 * sh;
      const grow = 1 + 0.85 * sh * sh;

      // Directional waves (height + Gerstner push along each wave's direction).
      let h = 0;
      let px = 0;
      let py = 0;
      for (let k = 0; k < waves.length; k++) {
        const w = waves[k];
        const ph = w.kx * refract * x + w.ky * psi - w.omega * t + w.phase;
        const sn = Math.sin(ph);
        const cs = Math.cos(ph);
        h += w.amp * sn;
        px += w.push * cs * w.dx;
        py += w.push * cs * w.dy;
      }
      h *= grow;
      x += px * grow;
      y += py * grow;

      // Interaction field: ripple rings (crest = lit, trough = dark), Kelvin arms, foam trail.
      let foam = 0;
      let wake = 0;
      let ringLit = 0;
      let ringDark = 0;
      if (fieldOn) {
        field.sample(x, y, sample);
        const rh = sample.height;
        h += rh * 0.5;
        wake = sample.wake;
        foam = sample.foam > 1.5 ? 1.5 : sample.foam;
        if (rh > 0) ringLit = rh > 0.8 ? 1 : rh * 1.25;
        else ringDark = rh < -0.8 ? 1 : -rh * 1.25;
        // Digits slide with the ripple, so the rings visibly compress and stretch the grid.
        x += sample.pushX;
        y += sample.pushY;
        if (foam > 0.02) {
          const jit = foam * s * 0.5;
          x += jit * Math.sin(t * 5.1 + seed[i] * 40);
          y += jit * Math.cos(t * 4.3 + seed[i] * 57);
        }
      }

      // Easter-egg vortex: differential rotation + inward pull around the loop's centroid; the owl
      // mask is read at the digit's swirled position.
      let owl = 0;
      let inWhirl = 0;
      if (whirlEnv > 0) {
        const dx = x - whirl.cx;
        const dy = y - whirl.cy;
        const d2 = dx * dx + dy * dy;
        if (d2 < whirlR2) {
          const d = Math.sqrt(d2);
          const fall = 1 - smoothstep(whirlR * 0.85, whirlR * 1.25, d);
          inWhirl = fall * whirlEnv;
          const ang = (spin * fall * whirlEnv) / (d / whirlR + 0.3);
          const pull = 1 - 0.2 * inWhirl * (1 - d / (whirlR * 1.25));
          const ca = Math.cos(ang);
          const sa = Math.sin(ang);
          x = whirl.cx + (dx * ca - dy * sa) * pull;
          y = whirl.cy + (dx * sa + dy * ca) * pull;
          h -= inWhirl * 0.9 * (1 - d / (whirlR * 1.25));
          if (release > 0 && d > 1e-3) {
            // The vortex lets go: digits fly outward, the middle fastest.
            const k = release * (1 - release * 0.35) * whirlR * 0.42 * (0.5 + seed[i]) * fall;
            x += (dx / d) * k;
            y += (dy / d) * k;
          }
          if (reveal > 0) owl = whirl.maskAt(x, y);
        }
      }

      // Colour: depth LUT (seabed variation is static in world space) → crest pearl → shoal lift.
      const seabed = 0.06 * Math.sin(x * 0.0041 + 1.3) * Math.sin(y * 0.0033 - 0.7);
      const depth = shore
        ? clamp01(0.03 + 0.94 * clamp01(1 - u / depthSpan) ** 1.4 + seabed)
        : clamp01(0.3 + seabed * 1.8 + 0.1 * Math.sin(x * 0.0017 - y * 0.0021));
      const li = Math.min(LUT_SIZE - 1, (depth * (LUT_SIZE - 1)) | 0) * 3;
      let r = DEPTH_LUT[li];
      let g = DEPTH_LUT[li + 1];
      let b = DEPTH_LUT[li + 2];

      // Brightness patches ride the current (they are keyed to the drifting grid), so the flow reads.
      const patch = 0.5 + 0.5 * Math.sin(bx[i] * 0.0105 + by[i] * 0.0078) * Math.sin(by[i] * 0.0061 - bx[i] * 0.0049 + 1.3);
      const crest = smoothstep(0.05, 0.8, h);
      const hc = h > 1.1 ? 1 : h < -1.1 ? -1 : h / 1.1;
      const shade = (0.88 + 0.2 * hc) * (0.92 + 0.16 * patch) * (1 - 0.55 * ringDark);
      const irid = 0.5 + 0.5 * Math.sin(x * 0.0062 + y * 0.0041 + iridT);
      const hr = pearlR + (skyR - pearlR) * irid;
      const hg = pearlG + (skyG - pearlG) * irid;
      const hb = pearlB + (skyB - pearlB) * irid;
      const ck = Math.min(1, crest * (0.55 - 0.35 * sh) + ringLit * 1.4 + wake * 0.7);
      r = (r + (hr - r) * ck) * shade;
      g = (g + (hg - g) * ck) * shade;
      b = (b + (hb - b) * ck) * shade;

      let alpha = (0.84 + 0.14 * crest + 0.06 * depth) * (0.86 + 0.14 * hc) * (0.93 + 0.07 * Math.sin(t * 1.3 + seed[i] * 60));
      alpha *= 1 - 0.55 * ringDark;
      const glint = ringLit > wake ? ringLit : wake;
      alpha += (1 - alpha) * glint;
      let size = baseSize * (1 + 0.1 * h + 0.35 * ringLit + 0.25 * wake - 0.1 * ringDark);
      let glyph = (digit[i] + (Math.max(0, (h + 1.6) * 2.3) | 0)) % 10;

      // Shoreline: digits lighten as the water shoals (most where a crest arrives), then dissolve over
      // `fadeLen` before the waterline: gradually, each digit at its own threshold, never as a bright line.
      let washOut = 1;
      if (shore) {
        const q = clamp01((y - (shoreY - this.swash[bin])) / fadeLen);
        const th = seed[i] * 0.62;
        washOut = smoothstep(th, th + 0.38, q);
        const lift = 4 * q * (1 - q) * (0.3 + 0.7 * smoothstep(-0.2, 0.7, h)) * (0.55 + 0.45 * ((seed[i] * 13.7) % 1)) * 0.6;
        r += (pearlR - r) * lift;
        g += (pearlG - g) * lift;
        b += (pearlB - b) * lift;
        size *= 0.72 + 0.28 * washOut;
      }

      // Turbulent trail: foam whitens, jitters and scrambles the digits.
      const froth = foam * 0.7 + wake * 0.85;
      if (froth > 0.01) {
        const f = froth > 1 ? 1 : froth;
        r += (foamR - r) * f * 0.85;
        g += (foamG - g) * f * 0.85;
        b += (foamB - b) * f * 0.85;
        alpha += (1 - alpha) * f * 0.85;
        if (foam > 0.2) glyph = (digit[i] + ((t * (4 + 10 * foam) + seed[i] * 10) | 0)) % 10;
      }

      if (inWhirl > 0) {
        if (owl > 0) {
          const m = reveal * Math.min(1, inWhirl * 2);
          const o = owl * 5;
          r += (OWL_STYLE[o] - r) * m;
          g += (OWL_STYLE[o + 1] - g) * m;
          b += (OWL_STYLE[o + 2] - b) * m;
          alpha += (OWL_STYLE[o + 3] - alpha) * m;
          size *= 1 + (OWL_STYLE[o + 4] - 1) * m;
          if (m > 0.4 && owl === OWL.eye) glyph = 0;
        } else {
          alpha *= 1 - 0.8 * reveal * inWhirl;
        }
      }

      if (quiet && x > quiet.left - quiet.feather && x < quiet.right + quiet.feather &&
        y < quiet.top + quiet.feather && y > quiet.bottom - quiet.feather) {
        const fx = Math.min(x - (quiet.left - quiet.feather), quiet.right + quiet.feather - x) / quiet.feather;
        const fy = Math.min(y - (quiet.bottom - quiet.feather), quiet.top + quiet.feather - y) / quiet.feather;
        alpha *= 1 - 0.62 * smoothstep(0, 1, Math.min(fx, fy));
      }

      const i3 = i * 3;
      pos[i3] = x;
      pos[i3 + 1] = y;
      pos[i3 + 2] = h * s * 0.9;
      col[i3] = r;
      col[i3 + 1] = g;
      col[i3 + 2] = b;
      alpha *= washOut;
      out.alpha[i] = alpha > 1 ? opacity : alpha * opacity;
      out.size[i] = size;
      out.glyph[i] = glyph;
    }
  }

  private createPointer(): FormationPointer {
    return {
      down: (x, y) => {
        this.drag = { x, y, moved: false };
        this.whirl.beginPath(x, y);
      },
      move: (x, y, time) => {
        const d = this.drag;
        if (!d) return;
        if (!d.moved) {
          if (Math.hypot(x - d.x, y - d.y) < 8) return;
          d.moved = true;
          this.field.dragStart(d.x, d.y, time);
        }
        this.field.dragMove(x, y, time);
        this.whirl.extendPath(x, y, time);
      },
      up: (x, y, time) => {
        const d = this.drag;
        this.drag = null;
        if (!d) return;
        if (d.moved) this.field.dragEnd();
        else this.field.ripple(x, y, time);
      },
      cancel: () => {
        this.drag = null;
        this.field.dragCancel();
      },
    };
  }
}
