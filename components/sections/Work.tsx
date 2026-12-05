'use client';

import { useEffect, useRef } from 'react';
import type { ProjectContent } from '@/lib/content/types';
import { setFormationState } from '@/lib/particles/state';
import { useSection } from '../useSection';
import s from './Work.module.css';
import { CardBody } from './work/Card';
import { DesktopDeck } from './work/DesktopDeck';
import { Stack } from './work/Stack';
import { useCompactLayout } from './work/useCompactLayout';

export function Work({ projects, title, active, onSelect }: {
  projects: ProjectContent[];
  title: string;
  active: string;
  onSelect: (slug: string) => void;
}) {
  const compact = useCompactLayout();
  const section = useSection();
  const shown = useRef<boolean | null>(null);

  // The laptop recedes behind the deck in the portrait layout; it also lives in a different box per
  // layout, so the engine re-measures when the tree actually swaps.
  useEffect(() => {
    setFormationState('work', { compact });
    const swapped = shown.current !== null && shown.current !== compact;
    shown.current = compact;
    if (!swapped) return;
    const id = requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
    return () => cancelAnimationFrame(id);
  }, [compact]);

  if (!section.serial) {
    return (
      <div className="section__inner static-content">
        <h2 className="section-title">{title}</h2>
        {projects.map((project) => <article key={project.slug}><CardBody project={project} /></article>)}
      </div>
    );
  }

  return (
    <div className={`section__inner ${s.root}`}>
      {compact ? (
        <Stack projects={projects} title={title} active={active} onSelect={onSelect} />
      ) : (
        <DesktopDeck projects={projects} title={title} active={active} onSelect={onSelect} />
      )}
    </div>
  );
}
