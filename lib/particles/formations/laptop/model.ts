import { PALETTE } from '../../palette';
import type { RGB } from '../../util';

/**
 * Point-cloud laptop in unit space: width 1, base lying in the xz plane with the top surface at
 * y = 0, hinge along x at z = 0, front edge at z = depth. The lid lives in its own frame
 * (x, ly, d): `ly` is the thickness axis (the screen face is at ly = -lidThickness / 2) and `d`
 * the distance from the hinge, so opening the lid is a rotation of the lid frame about the hinge.
 */
export const LAPTOP = {
  width: 1,
  depth: 0.62,
  thickness: 0.032,
  lid: 0.6,
  lidThickness: 0.02,
  hingeY: 0.012,
} as const;

/** Hinge angle of the finished pose (rad). */
export const LID_OPEN = (110 * Math.PI) / 180;
/** Camera-relative pose: tilt down onto the keyboard, yaw so the screen turns towards the deck. */
export const VIEW = { pitch: 0.42, yaw: 0.3, closedPitch: 0.03 } as const;

/** Screen inset inside the lid outline (lid frame). */
export const SCREEN = { x0: -0.47, x1: 0.47, d0: 0.062, d1: 0.556 } as const;
/** Mock source shown on the screen: [indent, length] per row, in screen u. */
export const CODE: readonly (readonly [number, number])[] = [
  [0.0, 0.34],
  [0.07, 0.52],
  [0.07, 0.4],
  [0.14, 0.28],
  [0.07, 0.62],
  [0.0, 0.18],
  [0.0, 0.46],
  [0.07, 0.66],
  [0.14, 0.34],
  [0.14, 0.21],
  [0.07, 0.5],
  [0.0, 0.28],
  [0.0, 0.58],
  [0.07, 0.3],
  [0.14, 0.44],
  [0.07, 0.26],
];

/** Share of the particle budget each surface gets; the remainder parks hidden inside the base. */
const BUDGET = {
  screen: 0.34,
  bezel: 0.055,
  keys: 0.25,
  pad: 0.042,
  lip: 0.06,
  sides: 0.032,
  edges: 0.028,
  palm: 0.018,
  hinge: 0.018,
  rim: 0.014,
} as const;

export interface LaptopPoints {
  count: number;
  /** Model-space position per particle (lid particles use the lid frame). */
  x: Float32Array;
  y: Float32Array;
  z: Float32Array;
  /** 0 = base, 1 = lid. */
  part: Uint8Array;
  /** Lit colour; the screen cross-fades from `offColor`. */
  color: Float32Array;
  alpha: Float32Array;
  /** Glyph cell edge in unit space (multiply by the fitted scale). */
  size: Float32Array;
  glyph: Float32Array;
  /** 0..1 height on the screen (power-on sweep order), -1 for body particles. */
  screenV: Float32Array;
}

const mix = (a: RGB, b: RGB, t: number): RGB => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/** Jittered grid over a rectangle; `cb` gets the cell pitch (glyph size follows it). */
function grid(
  x0: number,
  x1: number,
  z0: number,
  z1: number,
  count: number,
  rand: () => number,
  cb: (x: number, z: number, pitch: number) => void,
): void {
  const pitch = Math.sqrt(((x1 - x0) * (z1 - z0)) / Math.max(1, count));
  const nx = Math.max(1, Math.round((x1 - x0) / pitch));
  const nz = Math.max(1, Math.round((z1 - z0) / pitch));
  const dx = (x1 - x0) / nx;
  const dz = (z1 - z0) / nz;
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      cb(x0 + (i + 0.5 + (rand() - 0.5) * 0.45) * dx, z0 + (j + 0.5 + (rand() - 0.5) * 0.45) * dz, Math.max(dx, dz));
    }
  }
}

/** Walks a rectangle's outline with roughly `count` samples. */
function outline(
  x0: number,
  x1: number,
  z0: number,
  z1: number,
  count: number,
  rand: () => number,
  cb: (x: number, z: number, stride: number) => void,
): void {
  const w = x1 - x0;
  const d = z1 - z0;
  const stride = (2 * (w + d)) / Math.max(1, count);
  const sides: readonly (readonly [number, number, number, number])[] = [
    [x0, z0, x1, z0],
    [x1, z0, x1, z1],
    [x1, z1, x0, z1],
    [x0, z1, x0, z0],
  ];
  for (const [ax, az, bx, bz] of sides) {
    const len = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.round(len / stride));
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n;
      cb(
        ax + (bx - ax) * t + (rand() - 0.5) * stride * 0.25,
        az + (bz - az) * t + (rand() - 0.5) * stride * 0.25,
        stride,
      );
    }
  }
}

/** Builds every surface of the laptop, scaled to `count` particles. */
export function buildLaptop(count: number, rand: () => number): LaptopPoints {
  const px: number[] = [];
  const py: number[] = [];
  const pz: number[] = [];
  const part: number[] = [];
  const co: number[] = [];
  const al: number[] = [];
  const sz: number[] = [];
  const gl: number[] = [];
  const sv: number[] = [];

  const put = (x: number, y: number, z: number, p: 0 | 1, c: RGB, a: number, size: number, screen = -1) => {
    px.push(x);
    py.push(y);
    pz.push(z);
    part.push(p);
    co.push(c[0], c[1], c[2]);
    al.push(a);
    sz.push(size);
    gl.push(Math.floor(rand() * 10));
    sv.push(screen);
  };

  const { depth, thickness, lidThickness, hingeY } = LAPTOP;
  const half = LAPTOP.width / 2;
  const lidScreenY = -lidThickness / 2;

  // — Screen: a lit code page. Rows read top-down, background rows are a dim wash. —
  const rows = CODE.length;
  grid(SCREEN.x0, SCREEN.x1, SCREEN.d0, SCREEN.d1, count * BUDGET.screen, rand, (x, d, pitch) => {
    const v = (d - SCREEN.d0) / (SCREEN.d1 - SCREEN.d0);
    const row = Math.min(rows - 1, Math.floor((1 - v) * rows));
    const inRow = (1 - v) * rows - row;
    const u = (x - SCREEN.x0) / (SCREEN.x1 - SCREEN.x0);
    const [indent, len] = CODE[row];
    const onLine = inRow > 0.16 && inRow < 0.8 && u > indent + 0.012 && u < indent + len;
    const keyword = onLine && u < indent + 0.085;
    if (onLine) {
      const c = keyword ? PALETTE.crest : mix(PALETTE.crestDeep, PALETTE.copper, rand() * 0.7);
      put(x, lidScreenY, d, 1, c, keyword ? 0.95 : 0.5 + rand() * 0.4, pitch * 1.2, v);
    } else {
      put(x, lidScreenY, d, 1, PALETTE.crestDeep, 0.055 + rand() * 0.04, pitch * 1.1, v);
    }
  });

  // — Bezel: mallard frame, brighter right against the glass. —
  const bezel = count * BUDGET.bezel;
  const panel = (x0: number, x1: number, d0: number, d1: number, share: number) => {
    grid(x0, x1, d0, d1, bezel * share, rand, (x, d, pitch) => {
      const dist = Math.hypot(
        Math.max(SCREEN.x0 - x, 0, x - SCREEN.x1),
        Math.max(SCREEN.d0 - d, 0, d - SCREEN.d1),
      );
      const rim = dist < 0.012;
      put(
        x,
        0,
        d,
        1,
        rim ? PALETTE.pearlLight : mix(PALETTE.mallardLight, PALETTE.pearl, dist / 0.05),
        rim ? 0.85 : 0.5,
        pitch * 1.15,
      );
    });
  };
  const area = (w: number, h: number) => w * h;
  const side = area(0.03, 0.6) * 2;
  const top = area(0.94, 0.044);
  const chin = area(0.94, 0.062);
  const total = side + top + chin;
  panel(-0.5, -0.47, 0, 0.6, area(0.03, 0.6) / total);
  panel(0.47, 0.5, 0, 0.6, area(0.03, 0.6) / total);
  panel(-0.47, 0.47, 0.556, 0.6, top / total);
  panel(-0.47, 0.47, 0, 0.062, chin / total);

  // — Lid rim: the lid's own thickness, so it reads as a slab, not a plane. —
  const rim = count * BUDGET.rim;
  outline(-0.5, 0.5, 0, 0.6, rim * 0.7, rand, (x, d, stride) => {
    put(x, (rand() - 0.5) * lidThickness, d, 1, PALETTE.pearl, 0.42, stride * 1.1);
  });
  grid(-0.5, 0.5, 0.596, 0.6, rim * 0.3, rand, (x, d, pitch) => {
    put(x, lidThickness / 2, d, 1, PALETTE.pearl, 0.3, pitch);
  });

  // — Keyboard: 15 slots per row, a wide spacebar on the bottom row. —
  const kx0 = -0.43;
  const kx1 = 0.43;
  const kz0 = 0.06;
  const kz1 = 0.34;
  const rowsOf = 5;
  const slots = 15;
  const slotW = (kx1 - kx0) / slots;
  const rowD = (kz1 - kz0) / rowsOf;
  const keyBudget = count * BUDGET.keys;
  const slotBudget = keyBudget / (slots * rowsOf);
  const rowSpans: number[][] = [];
  for (let j = 0; j < rowsOf; j++) rowSpans.push(j === 0 ? [5, 6, 4] : new Array<number>(slots).fill(1));

  for (let j = 0; j < rowsOf; j++) {
    let slot = 0;
    const cz = kz0 + (j + 0.5) * rowD;
    for (const span of rowSpans[j]) {
      const cx = kx0 + (slot + span / 2) * slotW;
      const hw = (span * slotW * 0.88) / 2;
      const hd = (rowD * 0.84) / 2;
      const budget = slotBudget * span;
      outline(cx - hw, cx + hw, cz - hd, cz + hd, budget * 0.55, rand, (x, z, stride) => {
        const warm = rand();
        put(x, 0.001, z, 0, warm > 0.82 ? PALETTE.pearl : PALETTE.mallardLight, 0.75, stride * 1.15);
      });
      grid(cx - hw, cx + hw, cz - hd, cz + hd, budget * 0.45, rand, (x, z, pitch) => {
        put(x, 0.001, z, 0, PALETTE.mallardDeep, 0.16 + rand() * 0.14, pitch * 1.05);
      });
      slot += span;
    }
  }

  // — Trackpad: bright rim, near-empty glass. —
  const padX = 0.115;
  const padZ0 = 0.385;
  const padZ1 = 0.575;
  const padBudget = count * BUDGET.pad;
  outline(-padX, padX, padZ0, padZ1, padBudget * 0.7, rand, (x, z, stride) => {
    put(x, 0.001, z, 0, PALETTE.pearl, 0.6, stride * 1.15);
  });
  grid(-padX, padX, padZ0, padZ1, padBudget * 0.3, rand, (x, z, pitch) => {
    put(x, 0.001, z, 0, PALETTE.mallardDeep, 0.1, pitch * 1.1);
  });

  // — Palm rest: a thin fill so the deck reads as a surface. —
  grid(-0.46, 0.46, 0.36, 0.6, count * BUDGET.palm, rand, (x, z, pitch) => {
    if (Math.abs(x) < padX + 0.012 && z > padZ0 - 0.012 && z < padZ1 + 0.012) return;
    put(x, 0, z, 0, PALETTE.mallardDeep, 0.14, pitch * 1.05);
  });

  // — Base thickness: front lip, flanks, top edge. —
  const lip = count * BUDGET.lip;
  grid(-half, half, -thickness, 0, lip, rand, (x, y, pitch) => {
    const t = 1 + y / thickness; // 1 at the top chamfer, 0 at the bottom
    put(x, y, depth - 0.001, 0, mix(PALETTE.mallard, PALETTE.pearl, t * t * 0.55), 0.55 + t * 0.35, pitch * 1.1);
  });
  const sideBudget = count * BUDGET.sides;
  for (const sx of [-half, half]) {
    grid(0, depth, -thickness, 0, sideBudget * 0.5, rand, (z, y, pitch) => {
      const t = 1 + y / thickness;
      put(sx + (sx < 0 ? -0.001 : 0.001), y, z, 0, mix(PALETTE.mallardDeep, PALETTE.mallardLight, t * 0.8), 0.45 + t * 0.3, pitch * 1.1);
    });
  }
  const edgeBudget = count * BUDGET.edges;
  for (const sx of [-half, half]) {
    for (let k = 0; k < edgeBudget * 0.2; k++) {
      put(sx, 0.002, rand() * depth, 0, PALETTE.pearl, 0.75, 0.012);
    }
  }
  for (let k = 0; k < edgeBudget * 0.5; k++) {
    put(-half + rand() * LAPTOP.width, 0.002, depth, 0, PALETTE.pearlLight, 0.9, 0.012);
  }

  // — Hinge: a tube at the back, crest-tinted where the barrels are. —
  const hinge = count * BUDGET.hinge;
  for (let k = 0; k < hinge; k++) {
    const x = -0.4 + rand() * 0.8;
    const ang = rand() * Math.PI * 2;
    const r = 0.011;
    put(
      x,
      hingeY + Math.sin(ang) * r,
      0.017 + Math.cos(ang) * r,
      0,
      Math.abs(x) > 0.37 ? PALETTE.crestDeep : PALETTE.pearl,
      0.4 + rand() * 0.3,
      0.011,
    );
  }


  // — Ballast: hidden particles parked inside the base so the funnel stays compact. —
  const n = Math.min(count, px.length);
  const out: LaptopPoints = {
    count,
    x: new Float32Array(count),
    y: new Float32Array(count),
    z: new Float32Array(count),
    part: new Uint8Array(count),
    color: new Float32Array(count * 3),
    alpha: new Float32Array(count),
    size: new Float32Array(count),
    glyph: new Float32Array(count),
    screenV: new Float32Array(count),
  };
  for (let i = 0; i < n; i++) {
    out.x[i] = px[i];
    out.y[i] = py[i];
    out.z[i] = pz[i];
    out.part[i] = part[i];
    out.color[i * 3] = co[i * 3];
    out.color[i * 3 + 1] = co[i * 3 + 1];
    out.color[i * 3 + 2] = co[i * 3 + 2];
    out.alpha[i] = al[i];
    out.size[i] = sz[i];
    out.glyph[i] = gl[i];
    out.screenV[i] = sv[i];
  }
  for (let i = n; i < count; i++) {
    out.x[i] = (rand() - 0.5) * 0.86;
    out.y[i] = -thickness * 0.4;
    out.z[i] = 0.06 + rand() * 0.5;
    out.part[i] = 0;
    out.color[i * 3] = PALETTE.mallardDeep[0];
    out.color[i * 3 + 1] = PALETTE.mallardDeep[1];
    out.color[i * 3 + 2] = PALETTE.mallardDeep[2];
    out.alpha[i] = 0;
    out.size[i] = 0.01;
    out.glyph[i] = Math.floor(rand() * 10);
    out.screenV[i] = -1;
  }
  return out;
}

export interface Bounds {
  w: number;
  h: number;
  cx: number;
  cy: number;
}

/** Extent of the finished pose in unit space, for fitting the anchor. */
export function posedBounds(pitch: number, yaw: number): Bounds {
  const ca = Math.cos(pitch);
  const sa = Math.sin(pitch);
  const cb = Math.cos(yaw);
  const sb = Math.sin(yaw);
  const ct = Math.cos(LID_OPEN);
  const st = Math.sin(LID_OPEN);
  const { depth, thickness, lid, lidThickness, hingeY } = LAPTOP;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  const add = (x: number, y: number, z: number, isLid: boolean) => {
    let ly = y;
    let lz = z;
    if (isLid) {
      ly = hingeY + y * ct + z * st;
      lz = -y * st + z * ct;
    }
    const y1 = ly * ca - lz * sa;
    const z1 = ly * sa + lz * ca;
    const x2 = x * cb + z1 * sb;
    minX = Math.min(minX, x2);
    maxX = Math.max(maxX, x2);
    minY = Math.min(minY, y1);
    maxY = Math.max(maxY, y1);
  };
  for (const sx of [-0.5, 0.5]) {
    for (const sy of [-thickness, 0]) {
      for (const z of [0, depth]) add(sx, sy, z, false);
    }
    for (const ly of [-lidThickness / 2, lidThickness / 2]) {
      for (const d of [0, lid]) add(sx, ly, d, true);
    }
  }
  return { w: maxX - minX, h: maxY - minY, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 };
}
