import { PALETTE } from '../palette';
import type { Formation, LayoutContext, ParticleBuffers } from '../types';
import { clamp01, type RGB, smoothstep } from '../util';
import { keepProbability, portraitMap } from './portrait/map';
import { centredRect } from './shape';

/** Digits ordered from lightest to heaviest ink: brighter skin shows heavier digits. */
const GLYPH_BY_WEIGHT = [1, 7, 4, 3, 2, 5, 9, 6, 0, 8];
/** Share of N the portrait may use; the rest park hidden inside it. */
const BUDGET = 0.72;
/** Smallest grid pitch (CSS px) so digits stay digits rather than dust. */
const MIN_PITCH_DESKTOP = 4.2;
const MIN_PITCH_MOBILE = 3.4;
/** Faint particles that give the head its mass where the skin is dark (eye sockets, beard). */
const SILHOUETTE_KEEP = 0.2;
/** Fraction of the anchor the portrait fills (keeps a margin so the art never kisses its box edge). */
const DRAW = 0.96;
/** Share of lit ink digits drawn large (2.2–3× size) so the numbers are legible as numbers. */
const HERO_SHARE = 0.035;
const SHEEN_PERIOD = 9; // s between pearlescent sweeps
const BREATH_PERIOD = 7; // s

/**
 * About: the owner's portrait drawn in digits (flat 2D). Skin brightness → digit density, size, alpha
 * and weight; a pearlescent sheen sweeps across it, digits breathe, shimmer and occasionally change.
 * `frame.state.veil` (0..1) dims it when content scrolls over it on small screens.
 */
export function createAboutFormation(): Formation {
  let visible = 0;
  let baseAlpha = new Float32Array(0);
  let baseSize = new Float32Array(0);
  let baseColor = new Float32Array(0);
  let tone = new Float32Array(0);
  let sheenAt = new Float32Array(0);
  let phase = new Float32Array(0);
  let warm = new Float32Array(0);
  let seed = 0x2545f491;
  let lastVeil = -1;
  let flipCarry = 0;

  const rand = () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 4294967296;
  };

  const glyphFor = (t: number, jitter: number) =>
    GLYPH_BY_WEIGHT[Math.min(9, Math.max(0, Math.round(t * 9 + jitter)))];

  function layout(ctx: LayoutContext, out: ParticleBuffers) {
    const map = portraitMap();
    const rect = ctx.anchor('about-portrait') ?? centredRect(ctx, 0.3, 0.62);
    const pw = Math.min(rect.width * DRAW, rect.height * DRAW * map.aspect);
    const ph = pw / map.aspect;
    const left = rect.cx - pw / 2;
    const bottom = rect.cy - ph / 2;

    const budget = ctx.count * BUDGET;
    const minPitch = ctx.viewport.mobile ? MIN_PITCH_MOBILE : MIN_PITCH_DESKTOP;
    const pitch = Math.max(minPitch, Math.sqrt((pw * ph * map.meanKeep) / budget));
    const cols = Math.max(1, Math.floor(pw / pitch));
    const rows = Math.max(1, Math.floor(ph / pitch));

    const n = ctx.count;
    if (baseAlpha.length !== n) {
      baseAlpha = new Float32Array(n);
      baseSize = new Float32Array(n);
      baseColor = new Float32Array(n * 3);
      tone = new Float32Array(n);
      sheenAt = new Float32Array(n);
      phase = new Float32Array(n);
      warm = new Float32Array(n);
    }

    // Ink first (always kept), silhouette fill after it (dropped first if N runs short).
    const ink: number[] = [];
    const fill: number[] = [];
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const u = (i + 0.5 + (ctx.random() - 0.5) * 0.7) / cols;
        const v = (j + 0.5 + (ctx.random() - 0.5) * 0.7) / rows;
        const t = map.tone(u, v);
        const roll = ctx.random();
        if (roll < keepProbability(t)) ink.push(u, v, t);
        else if (map.inside(u, v) && roll > 1 - SILHOUETTE_KEEP) fill.push(u, v, 0);
      }
    }
    const inkCount = Math.min(n, ink.length / 3);
    visible = Math.min(n, inkCount + fill.length / 3);

    for (let k = 0; k < n; k++) {
      const src = k < inkCount ? ink : fill;
      const s = k < inkCount ? k : k < visible ? k - inkCount : -1;
      const park = s < 0 ? Math.floor(ctx.random() * Math.max(1, inkCount)) : s;
      const from = s < 0 ? ink : src;
      const u = from[park * 3] ?? 0.5;
      const v = from[park * 3 + 1] ?? 0.5;
      const t = s < 0 ? 0 : from[park * 3 + 2];
      const isInk = k < inkCount;

      out.position[k * 3] = left + u * pw;
      out.position[k * 3 + 1] = bottom + v * ph;
      out.position[k * 3 + 2] = 0;

      tone[k] = t;
      sheenAt[k] = clamp01(u * 0.55 + (1 - v) * 0.45);
      phase[k] = ctx.random() * Math.PI * 2;
      // Golden crest: a warm hint on the brightest skin at the crown of the head.
      warm[k] = isInk ? smoothstep(0.62, 0.95, t) * smoothstep(0.74, 0.9, v) * 0.55 : 0;

      const c = isInk ? toneColor(t, u, v, warm[k]) : PALETTE.mallardDeep;
      baseColor[k * 3] = c[0];
      baseColor[k * 3 + 1] = c[1];
      baseColor[k * 3 + 2] = c[2];
      baseAlpha[k] = s < 0 ? 0 : isInk ? 0.38 + 0.62 * t ** 0.85 : 0.16;
      baseSize[k] = pitch * (isInk ? 1.12 + 0.8 * t : 1.05);
      // A sprinkle of large digits on lit skin, so the portrait visibly reads as numbers.
      if (isInk && t > 0.35 && ctx.random() < HERO_SHARE) {
        baseSize[k] *= 2.2 + ctx.random() * 0.8;
        baseAlpha[k] = Math.max(baseAlpha[k], 0.8);
      }
      out.glyph[k] = isInk ? glyphFor(t, (ctx.random() - 0.5) * 2.2) : Math.floor(ctx.random() * 10);
    }
    out.color.set(baseColor);
    out.alpha.set(baseAlpha);
    out.size.set(baseSize);
    lastVeil = -1;
  }

  return {
    id: 'about',
    layout,
    update(frame, out) {
      const veil = clamp01(typeof frame.state.veil === 'number' ? frame.state.veil : 0);
      const dim = 1 - 0.85 * veil;
      if (frame.reducedMotion) {
        if (veil === lastVeil) return false;
        lastVeil = veil;
        for (let k = 0; k < visible; k++) out.alpha[k] = baseAlpha[k] * dim;
        return true;
      }
      const amp = smoothstep(0.82, 1, frame.arrival);
      const time = frame.time;
      const sweep = ((time / SHEEN_PERIOD) % 1) * 1.9 - 0.45;
      const breath = Math.sin((time / BREATH_PERIOD) * Math.PI * 2) * amp;
      const [pr, pg, pb] = PALETTE.pearlLight;
      const [cr, cg, cb] = PALETTE.crest;
      for (let k = 0; k < visible; k++) {
        const t = tone[k];
        const d = sheenAt[k] - sweep;
        const w = d > -0.2 && d < 0.2 ? Math.exp(-d * d * 140) * amp : 0;
        const twinkle = Math.sin(time * (0.7 + t * 0.9) + phase[k]) * amp;
        out.alpha[k] = Math.min(1, (baseAlpha[k] * (1 + 0.16 * twinkle + 0.05 * breath) + w * 0.3 * t) * dim);
        out.size[k] = baseSize[k] * (1 + 0.04 * breath * (0.4 + t) + 0.16 * w * t);
        const k3 = k * 3;
        if (w > 0) {
          // Sheen: pearl highlight, glinting golden on the brightest skin.
          const g = smoothstep(0.55, 0.95, t) * 0.5 + warm[k] * 0.3;
          const m = w * (0.35 + 0.5 * t);
          out.color[k3] = baseColor[k3] + m * (pr + (cr - pr) * g - baseColor[k3]);
          out.color[k3 + 1] = baseColor[k3 + 1] + m * (pg + (cg - pg) * g - baseColor[k3 + 1]);
          out.color[k3 + 2] = baseColor[k3 + 2] + m * (pb + (cb - pb) * g - baseColor[k3 + 2]);
        } else {
          out.color[k3] = baseColor[k3];
          out.color[k3 + 1] = baseColor[k3 + 1];
          out.color[k3 + 2] = baseColor[k3 + 2];
        }
      }
      // A few digits change value each frame (~0.5 per digit per minute).
      flipCarry += visible * frame.dt * 0.008 * amp;
      const flips = Math.floor(flipCarry);
      flipCarry -= flips;
      for (let f = 0; f < flips; f++) {
        const k = Math.floor(rand() * visible);
        out.glyph[k] = (out.glyph[k] + 1 + Math.floor(rand() * 9)) % 10;
      }
      return true;
    },
  };
}

const RAMP: readonly (readonly [number, RGB])[] = [
  [0, PALETTE.mallard],
  [0.3, PALETTE.mallardLight],
  [0.62, PALETTE.pearl],
  [0.86, PALETTE.pearlLight],
  [1, PALETTE.foam],
];
const scratch: [number, number, number] = [0, 0, 0];

/** Tone → mallard ramp with a pearlescent hue drift (pearl ↔ sky) and an optional warm crest tint. */
function toneColor(t: number, u: number, v: number, warm: number): RGB {
  let i = 1;
  while (i < RAMP.length - 1 && t > RAMP[i][0]) i++;
  const [t0, a] = RAMP[i - 1];
  const [t1, b] = RAMP[i];
  const f = clamp01((t - t0) / (t1 - t0));
  const iris = (0.5 + 0.5 * Math.sin(u * 4.3 + v * 2.6 + 1.1)) * smoothstep(0.35, 0.8, t) * 0.4;
  for (let c = 0; c < 3; c++) {
    const ramp = a[c] + (b[c] - a[c]) * f;
    const pearly = ramp + (PALETTE.pearlSky[c] - ramp) * iris;
    scratch[c] = pearly + (PALETTE.crest[c] - pearly) * warm;
  }
  return scratch;
}
