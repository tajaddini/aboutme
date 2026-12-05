'use client';

import { useRef } from 'react';
import s from '../Work.module.css';
import { useLaptopDrag } from './useLaptopDrag';

/** The particle laptop's DOM anchor; accepts pointer drag. */
export function LaptopAnchor({ className }: { className: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useLaptopDrag(ref);
  return <div ref={ref} className={`${s.anchor} ${className}`} data-particle-anchor="work-laptop" aria-hidden />;
}
