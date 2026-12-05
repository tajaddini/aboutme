'use client';

import type { ReactNode } from 'react';
import { SECTION_IDS } from '@/lib/sections/sections';
import { useSection } from '../useSection';

/**
 * Full-viewport layer. `data-state` drives the CSS choreography:
 * idle → entering (fades in late in the funnel) → active → leaving (fades out early).
 */
export function Section({
  index,
  label,
  className,
  children,
}: {
  index: number;
  label: string;
  className?: string;
  children: ReactNode;
}) {
  const s = useSection();
  const enhanced = s.serial > 0;
  const state =
    s.index === index ? (s.transitioning ? 'entering' : 'active') : s.transitioning && s.from === index ? 'leaving' : 'idle';
  const offstage = enhanced && (state === 'idle' || state === 'leaving');
  return (
    <section
      className={className ? `section ${className}` : 'section'}
      id={SECTION_IDS[index]}
      data-state={enhanced ? state : undefined}
      aria-label={label}
      aria-hidden={offstage || undefined}
      inert={offstage}
    >
      {children}
    </section>
  );
}
