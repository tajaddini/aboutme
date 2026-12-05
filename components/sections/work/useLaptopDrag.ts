'use client';

import { type RefObject, useEffect } from 'react';
import { setFormationState } from '@/lib/particles/state';

const YAW_PER_PX = 0.006;
const PITCH_PER_PX = 0.004;
const YAW_MAX = 1.2;
const PITCH_MIN = -0.35;
const PITCH_MAX = 0.6;
/** ms after release before the laptop turns back to its resting pose. */
const RESET_AFTER = 2500;

/** Mouse/pen drag on the laptop anchor turns the particle laptop; it eases back after a pause. */
export function useLaptopDrag(ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let yaw = 0;
    let pitch = 0;
    let last: { x: number; y: number; id: number } | null = null;
    let reset = 0;

    const publish = (dragging: boolean) => setFormationState('work', { dragYaw: yaw, dragPitch: pitch, dragging });

    const down = (e: PointerEvent) => {
      if (e.pointerType === 'touch' || e.button !== 0) return;
      e.preventDefault();
      window.clearTimeout(reset);
      el.setPointerCapture(e.pointerId);
      last = { x: e.clientX, y: e.clientY, id: e.pointerId };
      el.dataset.dragging = 'true';
      publish(true);
    };
    const move = (e: PointerEvent) => {
      if (!last || e.pointerId !== last.id) return;
      const dir = document.documentElement.dir === 'rtl' ? -1 : 1;
      yaw = Math.max(-YAW_MAX, Math.min(YAW_MAX, yaw + (e.clientX - last.x) * YAW_PER_PX * dir));
      pitch = Math.max(PITCH_MIN, Math.min(PITCH_MAX, pitch + (e.clientY - last.y) * PITCH_PER_PX));
      last.x = e.clientX;
      last.y = e.clientY;
      publish(true);
    };
    const up = (e: PointerEvent) => {
      if (!last || e.pointerId !== last.id) return;
      last = null;
      delete el.dataset.dragging;
      publish(false);
      reset = window.setTimeout(() => {
        yaw = 0;
        pitch = 0;
        publish(false);
      }, RESET_AFTER);
    };

    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    return () => {
      window.clearTimeout(reset);
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      yaw = 0;
      pitch = 0;
      publish(false);
    };
  }, [ref]);
}
