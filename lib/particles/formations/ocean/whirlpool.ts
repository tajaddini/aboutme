/**
 * Landing easter egg (documented only in docs/EASTER_EGG.md): a drag that closes a loop around a
 * roomy, roundish area turns the water inside into a whirlpool whose digits briefly form an owl.
 */

const DURATION = 6.4;
const COOLDOWN = 9;
const MASK = 160;
/** Side of the owl's square canvas, in whirlpool radii. */
const SPAN = 2.4;

/** Owl mask classes (0 = outside). */
export const OWL = { none: 0, body: 1, face: 2, wing: 3, eye: 4, pupil: 5, beak: 6 } as const;

interface LoopPoint {
  x: number;
  y: number;
  /** Path length up to this point. */
  d: number;
}

export class Whirlpool {
  cx = 0;
  cy = 0;
  radius = 0;
  private startedAt = -Infinity;
  private spin = 0;
  private path: LoopPoint[] = [];
  private mask: Uint8Array | null = null;
  private minArea = 0;
  private closeDist = 0;

  configure(oceanWidth: number, oceanHeight: number): void {
    const m = Math.min(oceanWidth, oceanHeight);
    this.minArea = Math.max(24000, oceanWidth * oceanHeight * 0.045);
    this.closeDist = Math.max(22, m * 0.035);
  }

  /** 0..1 strength of the vortex at `time`. */
  envelope(time: number): number {
    const t = time - this.startedAt;
    if (t < 0 || t > DURATION) return 0;
    const rise = Math.min(1, t / 1.1);
    const fall = t > DURATION - 2 ? (DURATION - t) / 2 : 1;
    return rise * rise * (3 - 2 * rise) * fall * fall * (3 - 2 * fall);
  }

  /** 0..1 visibility of the owl inside the vortex. */
  reveal(time: number): number {
    const t = time - this.startedAt;
    const a = Math.min(1, Math.max(0, (t - 1.4) / 0.9));
    const b = Math.min(1, Math.max(0, (t - 4.0) / 0.8));
    return a * (1 - b);
  }

  /** 0..1 outward scatter of the digits once the owl has shown. */
  release(time: number): number {
    const t = Math.min(1, Math.max(0, (time - this.startedAt - 4.2) / 1.6));
    return t * t * (3 - 2 * t);
  }

  /** Accumulated rotation (radians at the core); advanced once per frame. The swirl slows while the owl shows. */
  advance(dt: number, time: number): number {
    const env = this.envelope(time);
    this.spin = env > 0 ? this.spin + dt * env * 4.2 * (1 - 0.8 * this.reveal(time)) : 0;
    return this.spin;
  }

  /** True during the whole effect, including the release. */
  isActive(time: number): boolean {
    return time - this.startedAt < DURATION;
  }

  /** Releasing frame: the moment the vortex lets go (used to emit a ring wave once). */
  justReleased(prevTime: number, time: number): boolean {
    const end = this.startedAt + 4.4;
    return prevTime < end && time >= end;
  }

  beginPath(x: number, y: number): void {
    this.path = [{ x, y, d: 0 }];
  }

  /** Feeds a drag point; returns true when this point closed a qualifying loop (and starts the vortex). */
  extendPath(x: number, y: number, time: number): boolean {
    const last = this.path[this.path.length - 1];
    if (!last) return false;
    const step = Math.hypot(x - last.x, y - last.y);
    if (step < 6) return false;
    const d = last.d + step;
    this.path.push({ x, y, d });
    if (this.path.length > 600) this.path.shift();
    if (time - this.startedAt < COOLDOWN + DURATION) return false;
    const minPerimeter = Math.sqrt(this.minArea * 4 * Math.PI);
    for (let j = 0; j < this.path.length - 8; j++) {
      const p = this.path[j];
      if (d - p.d < minPerimeter) break;
      if (Math.hypot(x - p.x, y - p.y) > this.closeDist) continue;
      if (this.tryLoop(j, d - p.d, time)) return true;
    }
    return false;
  }

  private tryLoop(from: number, perimeter: number, time: number): boolean {
    let area = 0;
    let sx = 0;
    let sy = 0;
    const pts = this.path;
    const n = pts.length;
    for (let k = from; k < n; k++) {
      const a = pts[k];
      const b = pts[k + 1 < n ? k + 1 : from];
      const cross = a.x * b.y - b.x * a.y;
      area += cross;
      sx += (a.x + b.x) * cross;
      sy += (a.y + b.y) * cross;
    }
    area /= 2;
    const abs = Math.abs(area);
    // Roundness: 1 for a circle, ~0.79 for a square, low for slivers and figure-eights.
    const roundness = (4 * Math.PI * abs) / (perimeter * perimeter);
    if (abs < this.minArea || roundness < 0.42) return false;
    this.cx = sx / (6 * area);
    this.cy = sy / (6 * area);
    this.radius = Math.sqrt(abs / Math.PI) * 1.05;
    this.startedAt = time;
    this.spin = 0;
    this.path = [];
    return true;
  }

  /** Owl mask class (see `OWL`) at a world point; `OWL.none` outside the silhouette. */
  maskAt(x: number, y: number): number {
    const mask = this.mask ?? (this.mask = buildMask());
    const span = this.radius * SPAN;
    const i = ((x - this.cx) / span + 0.5) * MASK;
    const j = (0.5 - (y - this.cy) / span) * MASK;
    if (i < 0 || j < 0 || i >= MASK || j >= MASK) return OWL.none;
    return mask[(j | 0) * MASK + (i | 0)];
  }
}

type Draw = (g: CanvasRenderingContext2D) => void;

/** Rasterises `draw` (in unit coordinates, y down) and returns its coverage. */
function raster(draw: Draw): Uint8ClampedArray {
  const canvas = document.createElement('canvas');
  canvas.width = MASK;
  canvas.height = MASK;
  const g = canvas.getContext('2d', { willReadFrequently: true })!;
  g.scale(MASK, MASK);
  g.fillStyle = '#fff';
  draw(g);
  const data = g.getImageData(0, 0, MASK, MASK).data;
  const out = new Uint8ClampedArray(MASK * MASK);
  for (let k = 0; k < out.length; k++) out[k] = data[k * 4 + 3];
  return out;
}

function ellipse(g: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number, rot = 0): void {
  g.beginPath();
  g.ellipse(cx, cy, rx, ry, rot, 0, Math.PI * 2);
  g.fill();
}

function polygon(g: CanvasRenderingContext2D, pts: readonly number[]): void {
  g.beginPath();
  g.moveTo(pts[0], pts[1]);
  for (let k = 2; k < pts.length; k += 2) g.lineTo(pts[k], pts[k + 1]);
  g.closePath();
  g.fill();
}

/**
 * A front-facing owl: wide head with ear tufts, egg-shaped body with folded wings and a pale chest,
 * a pale facial disc holding two big round eyes (pupils are holes), a small hooked beak and feet.
 * Later layers win where they overlap.
 */
function buildMask(): Uint8Array {
  const mirror = (g: CanvasRenderingContext2D, draw: Draw) => {
    draw(g);
    g.save();
    g.translate(1, 0);
    g.scale(-1, 1);
    draw(g);
    g.restore();
  };
  const layers: [number, Uint8ClampedArray][] = [
    [
      OWL.body,
      raster((g) => {
        ellipse(g, 0.5, 0.64, 0.27, 0.34);
        ellipse(g, 0.5, 0.37, 0.31, 0.24);
        mirror(g, (m) => polygon(m, [0.17, 0.02, 0.26, 0.38, 0.45, 0.2]));
        mirror(g, (m) => ellipse(m, 0.41, 0.975, 0.075, 0.03));
      }),
    ],
    [OWL.wing, raster((g) => mirror(g, (m) => ellipse(m, 0.3, 0.7, 0.08, 0.24, 0.12)))],
    [OWL.face, raster((g) => {
      ellipse(g, 0.5, 0.38, 0.29, 0.2);
      ellipse(g, 0.5, 0.72, 0.115, 0.2);
    })],
    [OWL.beak, raster((g) => polygon(g, [0.455, 0.43, 0.545, 0.43, 0.5, 0.57]))],
    [OWL.eye, raster((g) => mirror(g, (m) => ellipse(m, 0.365, 0.38, 0.115, 0.115)))],
    [OWL.pupil, raster((g) => mirror(g, (m) => ellipse(m, 0.365, 0.38, 0.062, 0.062)))],
  ];
  const out = new Uint8Array(MASK * MASK);
  for (const [cls, cover] of layers) for (let k = 0; k < out.length; k++) if (cover[k] > 110) out[k] = cls;
  return out;
}
