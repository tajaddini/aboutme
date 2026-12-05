'use client';

import { type RefObject, useEffect, useRef } from 'react';

const GESTURE_GAP_MS = 160;
const WHEEL_THRESHOLD = 36;

/**
 * One wheel gesture over `ref` = one step (+1 down, -1 up). The event never reaches the section
 * navigation (input.ts listens on window; this stops it first).
 */
export function useDeckWheel(ref: RefObject<HTMLElement | null>, onStep: (dir: 1 | -1) => void) {
  const step = useRef(onStep);
  useEffect(() => {
    step.current = onStep;
  });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let last = 0;
    let acc = 0;
    let used = false;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey) return;
      e.preventDefault();
      e.stopPropagation();
      const now = performance.now();
      if (now - last > GESTURE_GAP_MS) {
        acc = 0;
        used = false;
      }
      last = now;
      if (used) return;
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1;
      acc += e.deltaY * unit;
      if (Math.abs(acc) >= WHEEL_THRESHOLD) {
        used = true;
        step.current(acc > 0 ? 1 : -1);
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [ref]);
}
