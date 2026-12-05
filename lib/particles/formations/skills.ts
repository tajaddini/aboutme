import { PALETTE } from '../palette';
import type { Formation, FrameContext, LayoutContext, ParticleBuffers } from '../types';
import { clamp01, createRandom, easeInOutCubic } from '../util';
import { FLAG_BLINK, FLAG_SHEEN, FLAG_STROKE, ICONS, ICON_IDS, type IconId } from './skills/icons';
import { rasterIcon, sampleIcon, type IconRaster, type IconSamples } from './skills/raster';
import { centredRect } from './shape';

const MORPH_SECONDS = 0.9;
const TAU = Math.PI * 2;
/** Grid resolution cap: the icon raster is 384², so a finer sampling grid gains nothing. */
const MAX_CELLS = 384;
const ICON_ID_SET = new Set<string>(ICON_IDS);

const rasters = new Map<IconId, IconRaster>();
const sampleCache = new Map<string, IconSamples>();

function iconRaster(id: IconId): IconRaster {
  let raster = rasters.get(id);
  if (!raster) rasters.set(id, (raster = rasterIcon(ICONS[id])));
  return raster;
}

/** Samples cached per icon + grid resolution; the sampling PRNG is fixed, so resizes reuse them. */
function iconSamples(id: IconId, cells: number): IconSamples {
  const key = `${id}:${cells}`;
  let samples = sampleCache.get(key);
  if (!samples) {
    const random = createRandom(0x85ebca6b * cells + ICON_IDS.indexOf(id) * 0x9e3779b1);
    sampleCache.set(key, (samples = sampleIcon(iconRaster(id), cells, random)));
  }
  return samples;
}

/**
 * Sampling grid dense enough for `count` particles. Icons with little ink (the "EN" lettering)
 * need a finer grid than solid ones to reach the same number of samples.
 */
function iconGrid(id: IconId, count: number): { cells: number; samples: IconSamples } {
  let cells = Math.min(MAX_CELLS, Math.max(24, Math.round(Math.sqrt(count / 0.24))));
  let samples = iconSamples(id, cells);
  while (samples.count < count && cells < MAX_CELLS) {
    cells = Math.min(MAX_CELLS, Math.round(cells * 1.28));
    samples = iconSamples(id, cells);
  }
  return { cells, samples };
}

/** Terminal cursor rhythm: solid for ~62 % of the beat, then a quick fade to a faint ghost. */
function cursorBlink(time: number): number {
  const phase = (time % 1.15) / 1.15;
  return phase < 0.62 ? 1 : 1 - clamp01((phase - 0.62) / 0.14);
}

/**
 * Per-skill particle icon, driven by `frame.state.selected` (published by the Skills section).
 * Particles live in icon space (u, v: 0..1, v up) so a selection change can swirl, particle by
 * particle, from the current icon to the next one; a gentle idle drift and the icon's own flags
 * (blinking cursor, lens sheen) animate the rest.
 */
export function createSkillsFormation(): Formation {
  let selected: IconId = ICON_IDS[0];
  let skill: IconId = selected;
  let count = 0;
  let cx = 0;
  let cy = 0;
  let side = 0;
  let spacing = 1;
  let morphing = false;
  let morphT = 0;
  let changed = false;
  let u = new Float32Array(0);
  let v = new Float32Array(0);
  let rgb = new Float32Array(0);
  let alpha = new Float32Array(0);
  let glyph = new Float32Array(0);
  let phase = new Float32Array(0);
  let tu = new Float32Array(0);
  let tv = new Float32Array(0);
  let trgb = new Float32Array(0);
  let ta = new Float32Array(0);
  let tflag = new Uint8Array(0);
  let r0 = new Float32Array(0);
  let a0 = new Float32Array(0);
  let dr = new Float32Array(0);
  let da = new Float32Array(0);
  let fromRgb = new Float32Array(0);
  let fromAlpha = new Float32Array(0);

  const alloc = (n: number) => {
    count = n;
    u = new Float32Array(n);
    v = new Float32Array(n);
    rgb = new Float32Array(n * 3);
    alpha = new Float32Array(n);
    glyph = new Float32Array(n);
    phase = new Float32Array(n);
    tu = new Float32Array(n);
    tv = new Float32Array(n);
    trgb = new Float32Array(n * 3);
    ta = new Float32Array(n);
    tflag = new Uint8Array(n);
    r0 = new Float32Array(n);
    a0 = new Float32Array(n);
    dr = new Float32Array(n);
    da = new Float32Array(n);
    fromRgb = new Float32Array(n * 3);
    fromAlpha = new Float32Array(n);
  };

  /** Fills the target arrays from the icon's samples; spare particles are parked, invisible. */
  const buildTarget = (id: IconId) => {
    const { cells, samples } = iconGrid(id, count);
    spacing = side / cells;
    if (!samples.count) {
      // No ink at all (a font that failed to rasterise): leave every particle hidden.
      for (let i = 0; i < count; i++) {
        tu[i] = tv[i] = 0.5;
        ta[i] = 0;
        tflag[i] = 0;
      }
      return;
    }
    const stride = samples.count > count ? samples.count / count : 1;
    const last = samples.count - 1;
    for (let i = 0; i < count; i++) {
      const spare = i >= samples.count;
      const s = spare ? i % samples.count : Math.min(last, Math.floor(i * stride));
      const k = spare ? 0.84 : 1;
      const c = i * 3;
      const sc = s * 3;
      tu[i] = 0.5 + (samples.u[s] - 0.5) * k;
      tv[i] = 0.5 + (samples.v[s] - 0.5) * k;
      trgb[c] = samples.rgb[sc];
      trgb[c + 1] = samples.rgb[sc + 1];
      trgb[c + 2] = samples.rgb[sc + 2];
      ta[i] = spare ? 0 : samples.alpha[s];
      tflag[i] = spare ? 0 : samples.flag[s];
    }
  };

  const jump = () => {
    u.set(tu);
    v.set(tv);
    rgb.set(trgb);
    alpha.set(ta);
    morphing = false;
  };

  /** Swirl seeds: every particle keeps its radius/angle and turns by the shortest arc. */
  const beginMorph = () => {
    for (let i = 0; i < count; i++) {
      const du = u[i] - 0.5;
      const dv = v[i] - 0.5;
      r0[i] = Math.hypot(du, dv);
      a0[i] = Math.atan2(dv, du);
      const eut = tu[i] - 0.5;
      const evt = tv[i] - 0.5;
      const r1 = Math.hypot(eut, evt);
      let turn = Math.atan2(evt, eut) - a0[i];
      turn = (((turn + Math.PI) % TAU) + TAU) % TAU - Math.PI;
      dr[i] = r1 - r0[i];
      da[i] = turn;
    }
    fromRgb.set(rgb);
    fromAlpha.set(alpha);
    morphT = 0;
    morphing = true;
  };

  const write = (out: ParticleBuffers, time: number, reduced: boolean) => {
    const e = morphing ? easeInOutCubic(morphT) : 1;
    const swirl = morphing ? 0.45 * Math.sin(Math.PI * e) : 0;
    const wobble = reduced ? 0 : Math.min(1.1, spacing * 0.2);
    const size = Math.max(2.2, Math.min(8.5, spacing * 1.45));
    const blink = reduced ? 1 : cursorBlink(time);
    const sheen = reduced ? 1 : 0.5 + 0.5 * Math.sin(time * 1.9);
    const [pr, pg, pb] = PALETTE.pearlLight;
    for (let i = 0; i < count; i++) {
      const c = i * 3;
      if (morphing) {
        const radius = r0[i] + dr[i] * e;
        const angle = a0[i] + da[i] * e + swirl;
        u[i] = 0.5 + Math.cos(angle) * radius;
        v[i] = 0.5 + Math.sin(angle) * radius;
        rgb[c] = fromRgb[c] + (trgb[c] - fromRgb[c]) * e;
        rgb[c + 1] = fromRgb[c + 1] + (trgb[c + 1] - fromRgb[c + 1]) * e;
        rgb[c + 2] = fromRgb[c + 2] + (trgb[c + 2] - fromRgb[c + 2]) * e;
        alpha[i] = fromAlpha[i] + (ta[i] - fromAlpha[i]) * e;
      }
      const p = phase[i];
      let x = u[i] - 0.5;
      let y = v[i] - 0.5;
      if (!reduced && !morphing && selected === 'consulting') {
        const angle = 0.1 * Math.sin(time * Math.PI / 4);
        const ox = x;
        x = x * Math.cos(angle) - y * Math.sin(angle) + 0.06 * Math.sin(time * Math.PI / 4);
        y = ox * Math.sin(angle) + y * Math.cos(angle) + 0.035 * Math.cos(time * Math.PI / 4);
      }
      if (!reduced && !morphing && (selected === 'english' || selected === 'persian')) {
        const pop = 1 + 0.07 * Math.sin(time * Math.PI / 3);
        x *= pop;
        y *= pop;
      }
      out.position[c] = cx + x * side + (wobble ? Math.sin(time * 0.55 + p) * wobble : 0);
      out.position[c + 1] = cy + y * side + (wobble ? Math.cos(time * 0.43 + p * 1.7) * wobble : 0);
      out.position[c + 2] = 0;
      let r = rgb[c];
      let g = rgb[c + 1];
      let b = rgb[c + 2];
      let a = alpha[i];
      const flag = tflag[i];
      if (flag & FLAG_SHEEN) {
        const k = 0.3 * sheen;
        r += (pr - r) * k;
        g += (pg - g) * k;
        b += (pb - b) * k;
        a *= 0.55 + 0.45 * sheen;
      }
      if (flag & FLAG_BLINK) a *= 0.14 + 0.86 * blink;
      if (!reduced && !morphing && selected === 'data') {
        const rain = 0.5 + 0.5 * Math.cos(2 * Math.PI * (v[i] * 2 + time / 5 + Math.floor(u[i] * 16) * 0.31));
        a *= 0.3 + 0.7 * rain;
        out.glyph[i] = (glyph[i] + Math.floor(time / 2.5 + v[i] * 2)) % 10;
      } else out.glyph[i] = glyph[i];
      if (!reduced && (flag & FLAG_STROKE)) a *= 0.25 + 0.75 * (0.5 + 0.5 * Math.cos(2 * Math.PI * (u[i] - time / 6)));
      out.color[c] = r + (pr - r) * 0.4;
      out.color[c + 1] = g + (pg - g) * 0.4;
      out.color[c + 2] = b + (pb - b) * 0.4;
      out.alpha[i] = a;
      out.size[i] = size;
    }
  };

  return {
    id: 'skills',
    layout(ctx: LayoutContext, out: ParticleBuffers) {
      if (ctx.count !== count) alloc(ctx.count);
      const rect = ctx.anchor('skills-icon') ?? centredRect(ctx, 0.4, 0.4);
      side = Math.max(24, Math.min(rect.width, rect.height));
      cx = rect.cx;
      cy = rect.cy;
      for (let i = 0; i < count; i++) {
        glyph[i] = Math.floor(ctx.random() * 10);
        phase[i] = ctx.random() * TAU;
      }
      buildTarget(selected);
      jump();
      morphT = 1;
      write(out, 0, false);
      changed = true;
    },
    update(frame: FrameContext, out: ParticleBuffers): boolean {
      const next = frame.state.selected;
      if (typeof next === 'string' && ICON_ID_SET.has(next)) skill = next as IconId;
      const target = skill === 'english' && !frame.reducedMotion && Math.floor(frame.time / 6) % 2 === 1 ? 'persian' : skill;
      if (target !== selected) {
        selected = target;
        buildTarget(selected);
        if (frame.reducedMotion) jump();
        else beginMorph();
        changed = true;
      }
      if (!count) return false;
      const reduced = frame.reducedMotion;
      if (morphing) {
        if (reduced) jump();
        else morphT = Math.min(1, morphT + frame.dt / MORPH_SECONDS);
        changed = true;
      }
      if (reduced && !changed) return false;
      changed = false;
      write(out, frame.time, reduced);
      if (morphT >= 1) morphing = false;
      return true;
    },
  };
}
