'use client';

import { type CSSProperties, type KeyboardEvent, useEffect, useRef, useState } from 'react';
import type { ProjectContent } from '@/lib/content/types';
import { sectionIndex } from '@/lib/sections/sections';
import { useSection } from '../../useSection';
import s from '../Work.module.css';
import { CardBody, Face, TypeBadge } from './Card';
import { CardModal } from './CardModal';
import { jitter } from './jitter';
import { LaptopAnchor } from './LaptopAnchor';
import { Overlay } from './Overlay';
import { useSwipeDeck } from './useSwipeDeck';
import { useDeckWheel } from './useDeckWheel';
import { useWorkEnv } from './useWorkEnv';

const WORK = sectionIndex('work');
/** The laptop plays alone first; the cards come in this long after the section becomes active. */
const REVEAL_DELAY_MS = 1200;

/**
 * Portrait composition: title, the laptop area on top and a horizontal fan of cards below it. Swipe
 * (or tap a peeking card) to change card; tapping the open card's title opens a vertical picker.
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
  const { labels, rtl } = useWorkEnv();
  const section = useSection();
  const here = section.index === WORK;
  const fanRef = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);
  const [picker, setPicker] = useState(false);
  const [more, setMore] = useState(false);

  useEffect(() => {
    if (!here) {
      setShown(false);
      return;
    }
    if (section.transitioning || shown) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setShown(true);
      return;
    }
    const id = window.setTimeout(() => {
      setShown(true);
    }, REVEAL_DELAY_MS);
    return () => window.clearTimeout(id);
  }, [here, section.transitioning, shown]);

  const n = projects.length;
  const a = Math.max(0, projects.findIndex((p) => p.slug === active));
  const half = Math.floor(n / 2);
  const step = (dir: 1 | -1) => onSelect(projects[(a + dir + n) % n].slug);
  useSwipeDeck(fanRef, rtl, step);
  useDeckWheel(fanRef, step);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    step((e.key === 'ArrowRight') === rtl ? -1 : 1);
  };

  const current = projects[a];

  return (
    <div className={s.portrait}>
      <h2 className="section-title" data-reveal>
        {title}
      </h2>
      <LaptopAnchor className={s.band} />
      <div className={s.deckArea} data-shown={shown}>
        <div
          ref={fanRef}
          className={s.fan}
          role="group"
          aria-roledescription="carousel"
          aria-label={title}
          style={{ '--dir': rtl ? -1 : 1 } as CSSProperties}
          onKeyDown={onKeyDown}
        >
          {projects.map((p, i) => {
            const d = ((i - a + n + half) % n) - half;
            const ad = Math.min(Math.abs(d), 2);
            return (
              <div
                key={p.slug}
                className={s.mslot}
                data-far={ad >= 2 || undefined}
                style={{ '--d': Math.max(-2, Math.min(2, d)), '--ad': ad, zIndex: 10 - ad } as CSSProperties}
              >
                {d === 0 ? (
                  <article id={`work-card-${p.slug}`} className={s.mopen}>
                    <Face status={p.status}>
                      <CardBody
                        project={p}
                        typeLabel={labels[p.type]}
                        moreLabel={labels.readMore}
                        clamp
                        onMore={() => setMore(true)}
                        onCard={onSelect}
                        onTitle={() => setPicker(true)}
                      />
                    </Face>
                  </article>
                ) : (
                  <Face status={p.status} shine={false} className={s.peekFace}>
                    <button type="button" className={s.peek} onClick={() => onSelect(p.slug)} aria-label={p.title}>
                      <TypeBadge type={p.type} label={labels[p.type]} />
                      <span className={s.dTitle}>{p.title}</span>
                    </button>
                  </Face>
                )}
              </div>
            );
          })}
        </div>
      </div>
      {picker && (
        <Overlay label={labels.pick} variant="picker" onClose={() => setPicker(false)}>
          <ul className={s.pickList} data-scroll-region>
            {projects.map((p, i) => (
              <li key={p.slug}>
                <button
                  type="button"
                  className={s.pcard}
                  data-status={p.status}
                  data-active={p.slug === active || undefined}
                  style={{ '--rot': `${jitter(i).rot}deg` } as CSSProperties}
                  onClick={() => {
                    setPicker(false);
                    onSelect(p.slug);
                  }}
                >
                  <span className={s.dTitle}>{p.title}</span>
                  <TypeBadge type={p.type} label={labels[p.type]} />
                </button>
              </li>
            ))}
          </ul>
        </Overlay>
      )}
      {more && (
        <CardModal
          project={current}
          typeLabel={labels[current.type]}
          closeLabel={labels.close}
          onClose={() => setMore(false)}
          onCard={onSelect}
        />
      )}
    </div>
  );
}
