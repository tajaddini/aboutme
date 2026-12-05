'use client';

import { type RefObject, useEffect } from 'react';

const VARS = ['--rx', '--ry', '--mx', '--my'];

/** Hover tilt (max `max` deg) and pointer highlight for mouse users; writes CSS vars on the host. */
export function useTilt(ref: RefObject<HTMLElement | null>, max = 6) {
  useEffect(() => {
    const host = ref.current;
    if (!host) return;
    const fine = window.matchMedia('(hover: hover) and (pointer: fine)');
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const rest = () => {
      host.removeAttribute('data-hover');
      for (const v of VARS) host.style.removeProperty(v);
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || !fine.matches || reduce.matches) return;
      const r = host.getBoundingClientRect();
      const px = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
      const py = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
      host.toggleAttribute('data-hover', true);
      host.style.setProperty('--ry', `${(px - 0.5) * 2 * max}deg`);
      host.style.setProperty('--rx', `${-(py - 0.5) * 2 * max}deg`);
      host.style.setProperty('--mx', `${px * 100}%`);
      host.style.setProperty('--my', `${py * 100}%`);
    };
    host.addEventListener('pointermove', move);
    host.addEventListener('pointerleave', rest);
    return () => {
      host.removeEventListener('pointermove', move);
      host.removeEventListener('pointerleave', rest);
      rest();
    };
  }, [ref, max]);
}
