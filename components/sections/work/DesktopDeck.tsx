'use client';

import { type CSSProperties, useLayoutEffect, useRef, useState } from 'react';
import type { ProjectContent } from '@/lib/content/types';
import s from '../Work.module.css';
import { CardBody, Face, TypeBadge } from './Card';
import { CardModal } from './CardModal';
import { jitter } from './jitter';
import { LaptopAnchor } from './LaptopAnchor';
import { useDeckWheel } from './useDeckWheel';
import { useTilt } from './useTilt';
import { useWorkEnv } from './useWorkEnv';

/** Where a card sits in the deck (viewport px): centre, unrotated size and resting rotation. */
interface Slot {
  cx: number;
  cy: number;
  w: number;
  h: number;
  rot: number;
}

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface Ghost {
  project: ProjectContent;
  from: Box;
  slot: Slot;
}

const DRAW_MS = 780;
const FOLD_MS = 520;
/** Slight overshoot: the card springs past its resting pose and settles. */
const DRAW_EASE = 'cubic-bezier(0.3, 1.5, 0.5, 1)';
/** Small wind-up, then straight back into the slot. */
const FOLD_EASE = 'cubic-bezier(0.55, -0.3, 0.3, 1)';

function slotOf(el: HTMLElement, rot: number): Slot {
  const r = el.getBoundingClientRect();
  return { cx: r.left + r.width / 2, cy: r.top + r.height / 2, w: el.offsetWidth, h: el.offsetHeight, rot };
}

/** Transform taking a box centred at (cx, cy) with size (w, h) onto the slot. */
function toSlot(cx: number, cy: number, w: number, h: number, slot: Slot): string {
  return `translate(${slot.cx - cx}px, ${slot.cy - cy}px) rotate(${slot.rot}deg) scale(${slot.w / w}, ${slot.h / h})`;
}

/**
 * Landscape composition: the drawn card, a deck of playing cards and the laptop column, in reading
 * order (cards left and laptop right in EN, mirrored in FA). Picking a card springs it out of its slot while the
 * previously drawn card folds back into the slot it now has. Wheel over the deck cycles the cards.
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
  const { labels } = useWorkEnv();
  const hostRef = useRef<HTMLDivElement>(null);
  const deckRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLElement>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  const slots = useRef(new Map<string, HTMLButtonElement>());
  const incoming = useRef<Slot | null>(null);
  const outgoing = useRef<{ project: ProjectContent; index: number; from: Box } | null>(null);
  const [ghost, setGhost] = useState<Ghost | null>(null);
  /** Deck card hidden while its ghost is still on the way in. */
  const [landing, setLanding] = useState<string | null>(null);
  const [more, setMore] = useState(false);

  const current = projects.find((p) => p.slug === active) ?? null;
  useTilt(hostRef);

  const select = (slug: string) => {
    if (slug === active) return;
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const slotEl = slots.current.get(slug);
      const index = projects.findIndex((p) => p.slug === slug);
      incoming.current = slotEl ? slotOf(slotEl, jitter(index).rot) : null;
      const card = cardRef.current;
      if (card && current) {
        card.getAnimations().forEach((a) => a.cancel());
        const r = card.getBoundingClientRect();
        outgoing.current = {
          project: current,
          index: projects.indexOf(current),
          from: { left: r.left, top: r.top, width: r.width, height: r.height },
        };
        setLanding(current.slug);
      } else {
        outgoing.current = null;
        setLanding(null);
        setGhost(null);
      }
    }
    onSelect(slug);
  };

  const step = (dir: 1 | -1) => {
    const n = projects.length;
    if (n === 0) return;
    const i = projects.findIndex((p) => p.slug === active);
    select(projects[(i + dir + n) % n].slug);
  };
  useDeckWheel(deckRef, step);
  useDeckWheel(hostRef, step);

  // Spring the picked card out of its slot; queue the previous card's fold-back.
  useLayoutEffect(() => {
    const inc = incoming.current;
    const out = outgoing.current;
    incoming.current = null;
    outgoing.current = null;
    const el = cardRef.current;
    let anim: Animation | undefined;
    if (el && inc) {
      const r = el.getBoundingClientRect();
      anim = el.animate(
        [
          { transform: toSlot(r.left + r.width / 2, r.top + r.height / 2, r.width, r.height, inc), opacity: 0.55 },
          { transform: 'none', opacity: 1 },
        ],
        { duration: DRAW_MS, easing: DRAW_EASE },
      );
    }
    if (out) {
      const slotEl = slots.current.get(out.project.slug);
      if (slotEl) setGhost({ project: out.project, from: out.from, slot: slotOf(slotEl, jitter(out.index).rot) });
      else setLanding(null);
    }
    return () => anim?.cancel();
  }, [active]);

  // The previous card slides back into its slot (reverse of the draw), then the deck card takes over.
  useLayoutEffect(() => {
    const el = ghostRef.current;
    if (!ghost || !el) return;
    const { from, slot } = ghost;
    const end = toSlot(from.left + from.width / 2, from.top + from.height / 2, from.width, from.height, slot);
    const anim = el.animate(
      [
        { transform: 'none', opacity: 1 },
        { transform: end, opacity: 1, offset: 0.72 },
        { transform: end, opacity: 0 },
      ],
      { duration: FOLD_MS, easing: FOLD_EASE, fill: 'forwards' },
    );
    const reveal = window.setTimeout(() => setLanding(null), FOLD_MS * 0.6);
    anim.onfinish = () => setGhost(null);
    return () => {
      window.clearTimeout(reveal);
      anim.cancel();
    };
  }, [ghost]);

  const rest = projects.flatMap((p, i) => (p.slug === active ? [] : [{ p, i }]));

  return (
    <div className={s.desk}>
      <h2 className="section-title" data-reveal>
        {title}
      </h2>
      <div className={s.grid}>
        <div className={s.stage}>
          <div className={s.slot} ref={hostRef}>
            {current && (
              <article key={current.slug} ref={cardRef} id={`work-card-${current.slug}`} className={s.drawn} tabIndex={-1}>
                <Face status={current.status} className={s.tilt}>
                  <CardBody
                    project={current}
                    typeLabel={labels[current.type]}
                    moreLabel={labels.readMore}
                    clamp
                    onMore={() => setMore(true)}
                    onCard={select}
                  />
                </Face>
              </article>
            )}
          </div>
        </div>
        <div
          ref={deckRef}
          className={s.deck}
          role="group"
          aria-label={title}
          style={{ '--gaps': Math.max(1, rest.length - 1) } as CSSProperties}
        >
          {rest.map(({ p, i }, k) => {
            const j = jitter(i);
            return (
              <button
                key={p.slug}
                ref={(el) => {
                  if (el) slots.current.set(p.slug, el);
                  else slots.current.delete(p.slug);
                }}
                type="button"
                className={s.dcard}
                data-status={p.status}
                data-landing={landing === p.slug || undefined}
                style={{ '--k': k, '--rot': `${j.rot}deg`, '--shift': `${j.shift}px`, zIndex: k + 1 } as CSSProperties}
                aria-controls={`work-card-${p.slug}`}
                onClick={() => select(p.slug)}
              >
                <span className={s.dTitle}>{p.title}</span>
                <TypeBadge type={p.type} label={labels[p.type]} />
                <span className={s.dPeriod}>{p.period}</span>
              </button>
            );
          })}
        </div>
        <LaptopAnchor className={s.laptop} />
      </div>
      {ghost && (
        <div
          ref={ghostRef}
          className={s.ghost}
          style={{ left: ghost.from.left, top: ghost.from.top, width: ghost.from.width, height: ghost.from.height }}
          aria-hidden
        >
          <Face status={ghost.project.status} shine={false}>
            <CardBody project={ghost.project} typeLabel={labels[ghost.project.type]} clamp />
          </Face>
        </div>
      )}
      {more && current && (
        <CardModal
          project={current}
          typeLabel={labels[current.type]}
          closeLabel={labels.close}
          onClose={() => setMore(false)}
          onCard={select}
        />
      )}
    </div>
  );
}
