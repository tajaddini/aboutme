'use client';

import { useEffect, useRef } from 'react';
import type { SkillId } from '@/lib/content/types';
import { createDie, type DieFace, type DieHandle } from './dieScene';
import s from './Die.module.css';

/** A press that moves less than this (px) and ends within `TAP_MS` counts as a tap, not a throw. */
const TAP_SLOP = 10;
const TAP_MS = 500;

/**
 * The category die: its own small three.js scene, alive only while the skills section is shown
 * (mounting and disposal are the section's job). Pointer images rotate it; the face that settles
 * towards the viewer is reported through `onSelect`. Tabs remain the accessible control, so the
 * canvas itself stays out of the tab order and the accessibility tree. `onTap` (phones) turns a
 * plain tap into an action, e.g. opening the skill picker.
 */
export function Die({
  faces,
  selected,
  onSelect,
  onTap,
}: {
  faces: readonly DieFace[];
  selected: SkillId;
  onSelect: (id: SkillId) => void;
  onTap?: () => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const die = useRef<DieHandle | null>(null);
  const press = useRef<{ x: number; y: number; t: number } | null>(null);
  const facesRef = useRef(faces);
  facesRef.current = faces;
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const faceKey = faces.map((f) => f.id + f.title).join('|');

  useEffect(() => {
    const hostEl = host.current;
    const canvasEl = canvas.current;
    if (!hostEl || !canvasEl) return;
    let disposed = false;
    let handle: DieHandle | null = null;
    createDie({
      host: hostEl,
      canvas: canvasEl,
      faces: facesRef.current,
      lang: document.documentElement.lang === 'fa' ? 'fa' : 'en',
      initial: selectedRef.current,
      onSelect: (id) => onSelectRef.current(id),
    })
      .then((created) => {
        if (disposed) {
          created.dispose();
          return;
        }
        handle = created;
        die.current = created;
        created.select(selectedRef.current);
      })
      .catch(() => {
        // A missing WebGL context only costs the die; the tabs and the particle icon still work.
      });
    return () => {
      disposed = true;
      die.current = null;
      handle?.dispose();
    };
  }, [faceKey]);

  useEffect(() => {
    die.current?.select(selected);
  }, [selected]);

  return (
    <div
      ref={host}
      className={s.die}
      data-face={selected}
      data-tappable={onTap ? '' : undefined}
      data-gesture-owner
      aria-hidden="true"
      onTouchStart={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
      onTouchEnd={(e) => e.stopPropagation()}
      onPointerDown={(e) => {
        press.current = { x: e.clientX, y: e.clientY, t: performance.now() };
      }}
      onPointerUp={(e) => {
        const start = press.current;
        press.current = null;
        if (!start || !onTap) return;
        if (Math.hypot(e.clientX - start.x, e.clientY - start.y) < TAP_SLOP && performance.now() - start.t < TAP_MS) onTap();
      }}
      onPointerCancel={() => {
        press.current = null;
      }}
    >
      <canvas ref={canvas} className={s.canvas} />
    </div>
  );
}
