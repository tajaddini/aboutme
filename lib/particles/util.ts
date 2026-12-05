import type { ParticleBuffers } from './types';

export function createBuffers(count: number): ParticleBuffers {
  return {
    count,
    position: new Float32Array(count * 3),
    color: new Float32Array(count * 3),
    alpha: new Float32Array(count),
    size: new Float32Array(count),
    glyph: new Float32Array(count),
  };
}

export function copyBuffers(dst: ParticleBuffers, src: ParticleBuffers): void {
  dst.position.set(src.position);
  dst.color.set(src.color);
  dst.alpha.set(src.alpha);
  dst.size.set(src.size);
  dst.glyph.set(src.glyph);
}

/** Small fast deterministic PRNG (mulberry32). */
export function createRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type RGB = readonly [number, number, number];

/** "#1f5a4e" → [r, g, b] in 0..1 (sRGB, as the shader writes colours unconverted). */
export function hex(value: string): RGB {
  const n = parseInt(value.replace('#', ''), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

export function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

export function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}

export function easeOutCubic(t: number): number {
  return 1 - (1 - t) ** 3;
}
