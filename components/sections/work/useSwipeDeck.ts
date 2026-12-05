'use client';

import { type RefObject, useEffect, useRef } from 'react';
import { touchAxis } from '@/lib/sections/input';

const SWIPE_MIN_PX = 40;

/**
 * Swipes on the cards step the deck; horizontal forward is towards the inline end.
 * Writes `--drag` (px) while dragging.
 */
export function useSwipeDeck(ref: RefObject<HTMLElement | null>, rtl: boolean, onStep: (dir: 1 | -1) => void) {
  const latest = useRef({ rtl, onStep });
  useEffect(() => {
    latest.current = { rtl, onStep };
  });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let start: { x: number; y: number; axis: 'x' | 'y' | null } | null = null;
    const reset = () => {
      start = null;
      el.removeAttribute('data-dragging');
      el.style.removeProperty('--drag');
    };
    const onStart = (e: TouchEvent) => {
      start = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY, axis: null } : null;
    };
    const onMove = (e: TouchEvent) => {
      if (!start) return;
      const t = e.touches[0];
      const dx = t.clientX - start.x;
      start.axis ??= touchAxis(dx, t.clientY - start.y);
      if (!start.axis) return;
      e.stopPropagation();
      if (e.cancelable) e.preventDefault();
      el.toggleAttribute('data-dragging', true);
      if (start.axis === 'x') el.style.setProperty('--drag', `${dx}px`);
    };
    const onEnd = (e: TouchEvent) => {
      if (!start?.axis) {
        reset();
        return;
      }
      e.stopPropagation();
      const dx = e.changedTouches[0].clientX - start.x;
      const dy = e.changedTouches[0].clientY - start.y;
      const axis = start.axis;
      reset();
      if (Math.abs(axis === 'x' ? dx : dy) < SWIPE_MIN_PX) return;
      const forward = axis === 'y' ? dy < 0 : latest.current.rtl ? dx > 0 : dx < 0;
      latest.current.onStep(forward ? 1 : -1);
    };
    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: false });
    el.addEventListener('touchend', onEnd);
    el.addEventListener('touchcancel', reset);
    return () => {
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', reset);
    };
  }, [ref]);
}
