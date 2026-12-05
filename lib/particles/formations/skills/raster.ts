import { clamp01, type RGB } from '../../util';
import type { IconLayer } from './icons';

/** Raster resolution of one icon (px per side). Sampling looks pixels up, so this bounds edge crispness. */
const RES = 384;
const UNITS = 24;

/** An icon rasterised once: per pixel, the index + 1 of the top layer covering it (0 = empty). */
export interface IconRaster {
  readonly labels: Uint8Array;
  readonly layers: readonly IconLayer[];
}

let canvas: HTMLCanvasElement | null = null;

/** Draws each layer separately (white on transparent) and records which layer owns each pixel. */
export function rasterIcon(layers: readonly IconLayer[]): IconRaster {
  canvas ??= document.createElement('canvas');
  canvas.width = RES;
  canvas.height = RES;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const labels = new Uint8Array(RES * RES);
  layers.forEach((layer, index) => {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, RES, RES);
    ctx.setTransform(RES / UNITS, 0, 0, RES / UNITS, 0, 0);
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#fff';
    layer.draw(ctx);
    const data = ctx.getImageData(0, 0, RES, RES).data;
    const value = layer.cut ? 0 : index + 1;
    for (let p = 0, a = 3; p < labels.length; p++, a += 4) if (data[a] > 127) labels[p] = value;
  });
  return { labels, layers };
}

/** Samples of one icon at a given spacing, in normalised coords (u right, v up, both 0..1). */
export interface IconSamples {
  count: number;
  u: Float32Array;
  v: Float32Array;
  rgb: Float32Array;
  alpha: Float32Array;
  flag: Uint8Array;
}

function layerColor(layer: IconLayer, x: number, y: number, out: Float32Array, at: number): void {
  const from = layer.color as RGB;
  const to = layer.to ?? from;
  let t = 0;
  if (layer.axis) {
    const [x0, y0, x1, y1] = layer.axis;
    const dx = x1 - x0;
    const dy = y1 - y0;
    t = clamp01(((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy));
  }
  out[at] = from[0] + (to[0] - from[0]) * t;
  out[at + 1] = from[1] + (to[1] - from[1]) * t;
  out[at + 2] = from[2] + (to[2] - from[2]) * t;
}

/**
 * Jittered grid over the icon square with `cells` cells per side; keeps the cells whose pixel is
 * covered. Samples are sorted by angle around the centre so that, between two icons, particles of
 * the same rank occupy the same sector (the morph swirls instead of crossing the whole icon).
 */
export function sampleIcon(raster: IconRaster, cells: number, random: () => number): IconSamples {
  const keys: number[] = [];
  const picks: number[] = [];
  for (let j = 0; j < cells; j++) {
    for (let i = 0; i < cells; i++) {
      const u = (i + 0.5 + (random() - 0.5) * 0.45) / cells;
      const v = (j + 0.5 + (random() - 0.5) * 0.45) / cells;
      const px = Math.min(RES - 1, Math.floor(u * RES));
      const py = Math.min(RES - 1, Math.floor((1 - v) * RES));
      const label = raster.labels[py * RES + px];
      if (label === 0) continue;
      picks.push(u, v, label - 1);
      keys.push(Math.atan2(v - 0.5, u - 0.5));
    }
  }
  const count = keys.length;
  const order = Array.from({ length: count }, (_, k) => k).sort((a, b) => keys[a] - keys[b]);
  const s: IconSamples = {
    count,
    u: new Float32Array(count),
    v: new Float32Array(count),
    rgb: new Float32Array(count * 3),
    alpha: new Float32Array(count),
    flag: new Uint8Array(count),
  };
  order.forEach((src, k) => {
    const u = picks[src * 3];
    const v = picks[src * 3 + 1];
    const layer = raster.layers[picks[src * 3 + 2]];
    s.u[k] = u;
    s.v[k] = v;
    layerColor(layer, u * UNITS, (1 - v) * UNITS, s.rgb, k * 3);
    s.alpha[k] = layer.alpha ?? 1;
    s.flag[k] = layer.flag ?? 0;
  });
  return s;
}
