'use client';

import { type MouseEvent, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ProjectContent } from '@/lib/content/types';
import s from '../Work.module.css';

export function TypeBadge({ type, label }: { type: ProjectContent['type']; label: string }) {
  return (
    <span className={s.badge} data-type={type}>
      {label}
    </span>
  );
}

/**
 * Tag chips. Wrapped on desktop; one horizontally scrolling row on phones. While the row overflows,
 * its touches stay inside it, so neither the section swipe (window listeners) nor the card swipe
 * (`useSwipeDeck` on an ancestor) sees them. Only the horizontal axis scrolls, which `data-scroll-region`
 * (vertical-only in `lib/sections/input.ts`) cannot express.
 */
function Tags({ tags }: { tags: string[] }) {
  const ref = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const own = (e: TouchEvent) => {
      if (el.scrollWidth > el.clientWidth + 1) e.stopPropagation();
    };
    const types = ['touchstart', 'touchmove', 'touchend'] as const;
    for (const type of types) el.addEventListener(type, own, { passive: true });
    return () => {
      for (const type of types) el.removeEventListener(type, own);
    };
  }, []);
  return (
    <ul ref={ref} className={`chips ${s.tags}`}>
      {tags.map((tag) => (
        <li key={tag} className="chip">
          {tag}
        </li>
      ))}
    </ul>
  );
}

/** Card shell. The sheen/glare layers sit under the content (negative z inside an isolated box). */
export function Face({
  status,
  className,
  shine = true,
  children,
}: {
  status: ProjectContent['status'];
  className?: string;
  shine?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={className ? `${s.face} ${className}` : s.face} data-status={status}>
      {shine && (
        <>
          <span className={s.sheen} aria-hidden />
          <span className={s.glare} aria-hidden />
        </>
      )}
      {children}
    </div>
  );
}

/**
 * Card contents: type + period, title, role/org, prose and tags. `clamp` fades prose that overflows
 * its fixed area and offers `onMore`; `full` lets the prose scroll (modal). Card links
 * (`a[data-card]`) call `onCard` and never reach the section navigation.
 */
export function CardBody({
  project,
  typeLabel,
  moreLabel,
  clamp = false,
  full = false,
  onCard,
  onMore,
  onTitle,
}: {
  project: ProjectContent;
  typeLabel?: string;
  moreLabel?: string;
  clamp?: boolean;
  full?: boolean;
  onCard?: (slug: string) => void;
  onMore?: () => void;
  onTitle?: () => void;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [clamped, setClamped] = useState(false);
  const measure = clamp && !full;

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el || !measure) {
      setClamped(false);
      return;
    }
    const check = () => setClamped(el.scrollHeight > el.clientHeight + 1);
    check();
    const observer = new ResizeObserver(check);
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    return () => observer.disconnect();
  }, [measure, project.slug]);

  const onProseClick = (e: MouseEvent<HTMLDivElement>) => {
    const a = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>('a[data-card]') : null;
    if (!a || !onCard) return;
    e.preventDefault();
    e.stopPropagation();
    onCard(a.dataset.card!);
  };

  return (
    <>
      <div className={s.head}>
        <p className={s.meta}>
          {typeLabel && <TypeBadge type={project.type} label={typeLabel} />}
          <span className={s.period}>{project.period}</span>
        </p>
        <h3 className={s.cardTitle}>
          {onTitle ? (
            <button type="button" className={s.titleBtn} aria-haspopup="dialog" onClick={onTitle}>
              {project.title}
            </button>
          ) : (
            project.title
          )}
        </h3>
        <p className={s.org}>{project.org ? `${project.role} · ${project.org}` : project.role}</p>
      </div>
      <div className={s.bodyWrap}>
        <div
          ref={scrollRef}
          className={s.scroll}
          data-clamped={clamped || undefined}
          data-full={full || undefined}
          data-scroll-region={full || undefined}
        >
          <div className={`prose ${s.body}`} onClick={onProseClick} dangerouslySetInnerHTML={{ __html: project.html }} />
        </div>
        {clamped && onMore && (
          <button type="button" className={s.more} onClick={onMore}>
            {moreLabel}
          </button>
        )}
      </div>
      <Tags tags={project.tags} />
    </>
  );
}
