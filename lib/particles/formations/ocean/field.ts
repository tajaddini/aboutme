/**
 * Interaction field of the landing ocean.
 *  - ripples: analytic expanding wave packets (a few concentric crests behind a moving front) that
 *    decay with age and distance. Any number can be alive; their heights simply add, so rings from
 *    different clicks cross and superpose until they have died out.
 *  - wake:    explicit Kelvin wake on a coarse world-space grid. Every recent trail sample radiates two
 *    arms whose lateral offset is (distance travelled since) · tan(19.47°), so the V keeps the Kelvin
 *    angle at any speed; the arms carry diverging-wave cusps and fade after a couple of seconds.
 *  - foam:    turbulent centre trail, deposited along the path; diffuses and decays over several seconds.
 */

const SIM_HZ = 60;
const FOAM_DECAY = 0.9915;
const KELVIN = Math.tan((19.47 * Math.PI) / 180);
const TRAIL_LIFE = 3.4; // seconds a trail sample keeps radiating
const COAST_DECAY = 0.55; // s, e-folding time of the boat's speed after release
const COAST_MAX = 2.2; // s, longest drift after release
const COAST_MIN_SPEED = 45; // px/s, below this the boat has stopped
const ARM_REACH = 400; // px of path behind the pointer over which the V arms stay bright
const MAX_RIPPLES = 12;
const RIPPLE_LIFE = 6.5;
const RIPPLE_DECAY = 2.3; // seconds (e-folding)
const RIPPLE_TAIL = 4.2; // wavelengths of trailing crests behind the front

interface Ripple {
  x: number;
  y: number;
  t0: number;
  strength: number;
  /** Radius of the wave front, amplitude and splash height; refreshed each step. */
  front: number;
  amp: number;
  flash: number;
  outer2: number;
}

interface TrailPoint {
  x: number;
  y: number;
  /** Unit normal of the path at this sample. */
  nx: number;
  ny: number;
  /** Path length at this sample. */
  dist: number;
  time: number;
  /** 0..1 speed factor when the sample was laid. */
  power: number;
}

export interface FieldSample {
  /** Ripple height (signed; crests > 0). */
  height: number;
  /** Radial displacement from the ripples, in px. */
  pushX: number;
  pushY: number;
  wake: number;
  foam: number;
}

export class InteractionField {
  cell = 10;
  cols = 0;
  rows = 0;
  private x0 = 0;
  private y0 = 0;
  private wake = new Float32Array(0);
  private foam = new Float32Array(0);
  private foamTmp = new Float32Array(0);
  private acc = 0;
  private ripples: Ripple[] = [];
  private speed = 150;
  private wavelength = 50;
  private tail = 200;
  private trail: TrailPoint[] = [];
  private head: { x: number; y: number; vx: number; vy: number; clock: number; carry: number } | null = null;
  /** Total distance dragged (all drags); trail samples measure their wake spread against it. */
  private odometer = 0;
  /** True when anything is alive; lets the ocean skip sampling when the water is undisturbed. */
  active = false;
  private quietFor = 0;
  private coasting = false;
  private coastFor = 0;

  /** Covers the world rect [left, right] × [bottom, top] with cells of ~`cell` px. */
  resize(left: number, right: number, bottom: number, top: number, cell: number): void {
    this.cell = cell;
    this.x0 = left;
    this.y0 = bottom;
    this.cols = Math.max(4, Math.ceil((right - left) / cell) + 1);
    this.rows = Math.max(4, Math.ceil((top - bottom) / cell) + 1);
    const n = this.cols * this.rows;
    this.wake = new Float32Array(n);
    this.foam = new Float32Array(n);
    this.foamTmp = new Float32Array(n);
    this.speed = cell * 15;
    this.wavelength = cell * 5.2;
    this.tail = this.wavelength * RIPPLE_TAIL;
    this.ripples = [];
    this.trail = [];
    this.head = null;
    this.active = false;
  }

  /** Adds a gaussian bump of `amount` to the foam grid. */
  private stampFoam(x: number, y: number, amount: number, sigmaCells: number): void {
    const { cols, rows, foam } = this;
    const gx = (x - this.x0) / this.cell;
    const gy = (y - this.y0) / this.cell;
    const r = Math.ceil(sigmaCells * 2.5);
    const ci = Math.round(gx);
    const cj = Math.round(gy);
    const inv = 1 / (2 * sigmaCells * sigmaCells);
    for (let j = Math.max(1, cj - r); j <= Math.min(rows - 2, cj + r); j++) {
      const dy = j - gy;
      for (let i = Math.max(1, ci - r); i <= Math.min(cols - 2, ci + r); i++) {
        const dx = i - gx;
        foam[j * cols + i] += amount * Math.exp(-(dx * dx + dy * dy) * inv);
      }
    }
    this.active = true;
    this.quietFor = 0;
  }

  /** A click: rings expand from (x, y), losing energy as they go. */
  ripple(x: number, y: number, time: number, strength = 1): void {
    if (this.ripples.length >= MAX_RIPPLES) this.ripples.shift();
    this.ripples.push({ x, y, t0: time, strength, front: 0, amp: strength * 1.5, flash: strength, outer2: 0 });
    this.stampFoam(x, y, 0.55 * strength, 1.4);
  }

  /** Foamy ring plus a strong wave, used when the easter-egg whirlpool lets go. */
  burst(x: number, y: number, radius: number, time: number): void {
    this.ripple(x, y, time, 1.7);
    const steps = Math.max(12, Math.round((radius * Math.PI * 2) / (this.cell * 1.5)));
    for (let k = 0; k < steps; k++) {
      const a = (k / steps) * Math.PI * 2;
      this.stampFoam(x + Math.cos(a) * radius * 0.85, y + Math.sin(a) * radius * 0.85, 0.55, 1.8);
    }
  }

  dragStart(x: number, y: number, time: number): void {
    this.coasting = false;
    this.head = { x, y, vx: 0, vy: 0, clock: performance.now() / 1000, carry: 0 };
    this.trail = this.trail.filter((p) => time - p.time < TRAIL_LIFE);
  }

  dragMove(x: number, y: number, time: number): void {
    const h = this.head;
    if (!h) return;
    const dx = x - h.x;
    const dy = y - h.y;
    const len = Math.hypot(dx, dy);
    if (len < 0.5) return;
    // Velocity uses wall-clock time: several pointer events can land within one simulation frame.
    const clock = performance.now() / 1000;
    const dt = Math.max(1 / 240, clock - h.clock);
    h.clock = clock;
    h.vx += (dx / dt - h.vx) * 0.35;
    h.vy += (dy / dt - h.vy) * 0.35;
    const power = Math.min(1, Math.hypot(h.vx, h.vy) / 900);
    // Samples sit a fixed distance apart along the path, however many pointer events it took.
    const step = this.cell * 0.5;
    const ux = dx / len;
    const uy = dy / len;
    const nx = -uy;
    const ny = ux;
    let at = step - h.carry;
    while (at <= len) {
      const px = h.x + ux * at;
      const py = h.y + uy * at;
      this.stampFoam(px, py, 0.09 + 0.15 * power, 1.3);
      this.trail.push({ x: px, y: py, nx, ny, dist: this.odometer + at, time, power: 0.4 + 0.6 * power });
      at += step;
    }
    h.carry = len - (at - step);
    h.x = x;
    h.y = y;
    this.odometer += len;
    if (this.trail.length > 900) this.trail.splice(0, this.trail.length - 900);
  }

  /** Released: the boat keeps going along its last heading, slowing down until its wake fades out. */
  dragEnd(): void {
    const h = this.head;
    if (!h) return;
    // Velocity is only refreshed by moves; a pause before release means the boat had already stopped.
    const idle = performance.now() / 1000 - h.clock;
    const k = Math.exp(-idle / 0.06);
    h.vx *= k;
    h.vy *= k;
    if (Math.hypot(h.vx, h.vy) < COAST_MIN_SPEED) {
      this.head = null;
      return;
    }
    this.coasting = true;
    this.coastFor = 0;
  }

  /** Stops at once (no drift), e.g. when the section is left. */
  dragCancel(): void {
    this.head = null;
    this.coasting = false;
  }

  private coast(dt: number, time: number): void {
    const h = this.head;
    if (!h) return;
    this.coastFor += dt;
    const decay = Math.exp(-dt / COAST_DECAY);
    const vx = h.vx * decay;
    const vy = h.vy * decay;
    if (Math.hypot(vx, vy) < COAST_MIN_SPEED || this.coastFor > COAST_MAX) {
      this.dragCancel();
      return;
    }
    this.dragMove(h.x + vx * dt, h.y + vy * dt, time);
    // dragMove re-estimates velocity from wall-clock time; keep the analytic decay instead.
    h.vx = vx;
    h.vy = vy;
  }

  /** Advances the field; the foam diffuses at a fixed 60 Hz. */
  step(dt: number, time: number): void {
    if (!this.active) return;
    const { ripples, cell } = this;
    if (this.coasting) this.coast(dt, time);
    for (let k = ripples.length - 1; k >= 0; k--) {
      const rp = ripples[k];
      const age = time - rp.t0;
      if (age > RIPPLE_LIFE) {
        ripples.splice(k, 1);
        continue;
      }
      rp.front = Math.max(0, age) * this.speed;
      rp.amp = rp.strength * 1.5 * Math.exp(-age / RIPPLE_DECAY);
      rp.flash = rp.strength * Math.exp(-age / 0.3);
      const reach = rp.front + cell * 3;
      rp.outer2 = reach * reach;
    }
    this.acc = Math.min(this.acc + dt, 4 / SIM_HZ);
    while (this.acc >= 1 / SIM_HZ) {
      this.acc -= 1 / SIM_HZ;
      this.foamStep();
    }
    this.buildWake(time);
    this.quietFor = !this.head && ripples.length === 0 && this.trail.length === 0 && this.foamEnergy() < 2e-3 ? this.quietFor + dt : 0;
    if (this.quietFor > 0.5) {
      this.active = false;
      this.foam.fill(0);
      this.wake.fill(0);
    }
  }

  private foamStep(): void {
    const { cols, rows, foam, foamTmp } = this;
    for (let j = 1; j < rows - 1; j++) {
      const row = j * cols;
      for (let i = 1; i < cols - 1; i++) {
        const k = row + i;
        const blur = (foam[k - 1] + foam[k + 1] + foam[k - cols] + foam[k + cols]) * 0.25;
        foamTmp[k] = (foam[k] * 0.86 + blur * 0.14) * FOAM_DECAY;
      }
    }
    this.foam = foamTmp;
    this.foamTmp = foam;
  }

  private buildWake(time: number): void {
    this.wake.fill(0);
    const trail = this.trail;
    if (trail.length === 0) return;
    let live = 0;
    for (let k = 0; k < trail.length; k++) if (time - trail[k].time < TRAIL_LIFE) trail[live++] = trail[k];
    trail.length = live;
    const cell = this.cell;
    const hull = cell * 0.9;
    for (let k = 0; k < live; k += 2) {
      const p = trail[k];
      const age = time - p.time;
      const since = this.odometer - p.dist;
      const lateral = since * KELVIN + age * 16;
      if (lateral < hull) continue;
      const fade = Math.exp(-age / 1.7) * Math.exp(-since / ARM_REACH) * p.power * (1 - Math.exp(-(lateral - hull) / (cell * 2)));
      // Diverging-wave cusps along each arm.
      const amp = 1.5 * fade * (0.72 + 0.28 * Math.sin(since * 0.11));
      const sigma = 1.05 + lateral / (cell * 32);
      this.stampWake(p.x + p.nx * lateral, p.y + p.ny * lateral, amp, sigma);
      this.stampWake(p.x - p.nx * lateral, p.y - p.ny * lateral, amp, sigma);
    }
  }

  private stampWake(x: number, y: number, amount: number, sigma: number): void {
    const gx = (x - this.x0) / this.cell;
    const gy = (y - this.y0) / this.cell;
    const ci = Math.round(gx);
    const cj = Math.round(gy);
    if (ci < 1 || cj < 1 || ci > this.cols - 2 || cj > this.rows - 2) return;
    const r = Math.ceil(sigma * 2);
    const inv = 1 / (2 * sigma * sigma);
    const { wake, cols } = this;
    for (let j = Math.max(0, cj - r); j <= Math.min(this.rows - 1, cj + r); j++) {
      const dy = j - gy;
      for (let i = Math.max(0, ci - r); i <= Math.min(cols - 1, ci + r); i++) {
        const dx = i - gx;
        const v = amount * Math.exp(-(dx * dx + dy * dy) * inv);
        const idx = j * cols + i;
        if (v > wake[idx]) wake[idx] = v;
      }
    }
  }

  private foamEnergy(): number {
    let e = 0;
    const foam = this.foam;
    for (let k = 0; k < foam.length; k += 5) if (foam[k] > e) e = foam[k];
    return e;
  }

  /** Ripple heights and radial displacement at a world point, plus bilinear wake and foam. */
  sample(x: number, y: number, out: FieldSample): void {
    let h = 0;
    let px = 0;
    let py = 0;
    const ripples = this.ripples;
    for (let k = 0; k < ripples.length; k++) {
      const rp = ripples[k];
      const dx = x - rp.x;
      const dy = y - rp.y;
      const r2 = dx * dx + dy * dy;
      if (r2 > rp.outer2) continue;
      const r = Math.sqrt(r2);
      // Splash at the point of impact, quickly sinking.
      const c = this.cell * 1.6;
      let hh = rp.flash * 1.4 * Math.exp(-r2 / (2 * c * c));
      const d = rp.front - r; // distance behind the front
      if (d > 0 && d < this.tail) {
        const u = d / this.tail;
        const rise = u < 0.14 ? u / 0.14 : 1;
        const fall = u < 0.45 ? 1 : 1 - (u - 0.45) / 0.55;
        const env = rise * rise * (3 - 2 * rise) * fall * fall * (3 - 2 * fall);
        hh += (rp.amp * env * Math.cos((d * Math.PI * 2) / this.wavelength)) / Math.sqrt(1 + r / (this.cell * 14));
      }
      h += hh;
      if (r > 1e-3) {
        const push = hh * this.cell * 0.55;
        px += (dx / r) * push;
        py += (dy / r) * push;
      }
    }
    out.height = h;
    out.pushX = px;
    out.pushY = py;

    const gx = (x - this.x0) / this.cell;
    const gy = (y - this.y0) / this.cell;
    const i = Math.floor(gx);
    const j = Math.floor(gy);
    if (i < 0 || j < 0 || i >= this.cols - 1 || j >= this.rows - 1) {
      out.wake = 0;
      out.foam = 0;
      return;
    }
    const fx = gx - i;
    const fy = gy - j;
    const k = j * this.cols + i;
    const k2 = k + this.cols;
    const w00 = (1 - fx) * (1 - fy);
    const w10 = fx * (1 - fy);
    const w01 = (1 - fx) * fy;
    const w11 = fx * fy;
    const w = this.wake;
    out.wake = w[k] * w00 + w[k + 1] * w10 + w[k2] * w01 + w[k2 + 1] * w11;
    const f = this.foam;
    out.foam = f[k] * w00 + f[k + 1] * w10 + f[k2] * w01 + f[k2 + 1] * w11;
  }
}
