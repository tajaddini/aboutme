'use client';

import { type CSSProperties, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ProjectContent } from '@/lib/content/types';
import s from '../Work.module.css';
import { CardBody } from './Card';

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Landscape composition: laptop column, the drawn card in the middle and the deck at the inline
 * end (right in EN, left in FA). A header takes its card out of the deck — the stack reflows and
 * the card unfolds from the header's rectangle — while the previous card folds back into its slot.
 */
export function DesktopDeck({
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
  const stageRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLElement>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  const headers = useRef(new Map<string, HTMLButtonElement>());
  const enter = useRef<{ dx: number; dy: number; sx: number; sy: number } | null>(null);
  const leave = useRef<{ project: ProjectContent; from: Box } | null>(null);
  const [ghost, setGhost] = useState<{ project: ProjectContent; from: Box; to: Box } | null>(null);

  const current = projects.find((p) => p.slug === active) ?? null;

  const select = (slug: string) => {
    if (slug === active) return;
    const stage = stageRef.current;
    const header = headers.current.get(slug);
    const card = cardRef.current;
    if (stage && header) {
      const h = header.getBoundingClientRect();
      const st = stage.getBoundingClientRect();
      enter.current = {
        dx: h.left - st.left,
        dy: h.top - st.top,
        sx: Math.min(1, Math.max(0.08, h.width / st.width)),
        sy: Math.min(1, Math.max(0.04, h.height / st.height)),
      };
    }
    if (card && current && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const r = card.getBoundingClientRect();
      leave.current = { project: current, from: { left: r.left, top: r.top, width: r.width, height: r.height } };
    }
    onSelect(slug);
  };

  // Unfold the incoming card from its header; then send the outgoing one back to the slot it now has.
  useLayoutEffect(() => {
    const out = leave.current;
    leave.current = null;
    if (out) {
      const slot = headers.current.get(out.project.slug)?.getBoundingClientRect();
      if (slot) setGhost({ project: out.project, from: out.from, to: { left: slot.left, top: slot.top, width: slot.width, height: slot.height } });
    }

    const el = cardRef.current;
    const from = enter.current;
    enter.current = null;
    if (!el || !from) return;
    el.style.transition = 'none';
    el.style.transform = `translate(${from.dx}px, ${from.dy}px) scale(${from.sx}, ${from.sy})`;
    el.style.opacity = '0.35';
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => {
        el.style.transition = '';
        el.style.transform = '';
        el.style.opacity = '';
      });
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, [active]);

  useEffect(() => {
    if (!ghost) return;
    const el = ghostRef.current;
    if (!el) return;
    const dx = ghost.to.left - ghost.from.left;
    const dy = ghost.to.top - ghost.from.top;
    const sx = ghost.to.width / ghost.from.width;
    const sy = ghost.to.height / ghost.from.height;
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => {
        el.style.transform = `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`;
        el.style.opacity = '0';
      });
    });
    const done = window.setTimeout(() => setGhost(null), 520);
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
      window.clearTimeout(done);
    };
  }, [ghost]);

  return (
    <div className={s.grid}>
      <div className={s.laptop} data-particle-anchor="work-laptop" aria-hidden />
      <div className={s.main}>
        <h2 className={`${s.title} heading`} data-reveal>
          {title}
        </h2>
        <div className={s.stage} ref={stageRef}>
          {current && (
            <article
              key={current.slug}
              ref={cardRef}
              id={`work-card-${current.slug}`}
              className={s.drawn}
              data-status={current.status}
              tabIndex={-1}
            >
              <CardBody project={current} />
            </article>
          )}
        </div>
      </div>
      <div className={s.deck} role="group" aria-label={title} data-scroll-region>
        {projects.map((p, i) => (
          <button
            key={p.slug}
            ref={(el) => {
              if (el) headers.current.set(p.slug, el);
              else headers.current.delete(p.slug);
            }}
            type="button"
            className={s.row}
            data-status={p.status}
            style={{ '--i': i } as CSSProperties}
            aria-controls={`work-card-${p.slug}`}
            aria-expanded={p.slug === active}
            onClick={() => select(p.slug)}
          >
            <span className={s.rowIndex}>{String(projects.indexOf(p) + 1).padStart(2, '0')}</span>
            <span className={s.rowText}>
              <span className={s.rowTitle}>{p.title}</span>
              <span className={s.rowPeriod}>{p.period}</span>
            </span>
          </button>
        ))}
      </div>
      {ghost && (
        <div
          ref={ghostRef}
          className={`${s.drawn} ${s.ghost}`}
          data-status={ghost.project.status}
          style={{ left: ghost.from.left, top: ghost.from.top, width: ghost.from.width, height: ghost.from.height }}
          aria-hidden
        >
          <CardBody project={ghost.project} />
        </div>
      )}
    </div>
  );
}
