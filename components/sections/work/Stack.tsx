'use client';

import type { CSSProperties } from 'react';
import type { ProjectContent } from '@/lib/content/types';
import s from '../Work.module.css';
import { CardBody } from './Card';

/**
 * Portrait composition: the open laptop holds the top of the screen (dimmed, behind), the deck
 * fills the rest as a cascade of cards whose headers sit at the bottom edge. Tapping a header
 * lifts that card to the top of the stack; the others slide down.
 */
export function Stack({
  projects,
  title,
  active,
  onSelect,
}: {
  projects: ProjectContent[];
  title: string;
  active: string;
  onSelect: (slug: string) => void;
}) {
  const order = projects.some((p) => p.slug === active)
    ? [active, ...projects.filter((p) => p.slug !== active).map((p) => p.slug)]
    : projects.map((p) => p.slug);
  return (
    <div className={s.portrait}>
      <div className={s.band} data-particle-anchor="work-laptop" aria-hidden />
      <h2 className={`${s.title} heading`} data-reveal>
        {title}
      </h2>
      <div className={s.stack} data-reveal data-scroll-region style={{ '--n': projects.length, '--reveal-i': 1 } as CSSProperties}>
        {projects.map((p) => {
          const slot = Math.max(0, order.indexOf(p.slug));
          const isActive = p.slug === active;
          return (
            <article
              key={p.slug}
              id={`work-card-${p.slug}`}
              className={s.card}
              data-status={p.status}
              data-active={isActive}
              style={{ '--slot': slot, zIndex: projects.length - slot } as CSSProperties}
            >
              {isActive && (
                <div className={s.cardOpen}>
                  <CardBody project={p} />
                </div>
              )}
              <button
                type="button"
                className={s.cardHeader}
                aria-expanded={isActive}
                aria-controls={`work-card-${p.slug}`}
                onClick={() => onSelect(p.slug)}
              >
                <span className={s.rowTitle}>{p.title}</span>
                <span className={s.rowPeriod}>{p.period}</span>
              </button>
            </article>
          );
        })}
      </div>
    </div>
  );
}
