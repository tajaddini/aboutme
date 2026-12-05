'use client';

import { type CSSProperties, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { PageContent } from '@/lib/content/types';
import { UI_LABELS } from '@/lib/i18n';
import { LOADING_FADE_MS, LOADING_SHOW_EVENT } from '@/lib/loading';
import { SECTION_IDS, SECTION_TRANSITION_MS, sectionHash } from '@/lib/sections/sections';
import styles from './Header.module.css';
import { useSection } from './useSection';

const NAV = ['about', 'work', 'skills', 'contact'] as const satisfies readonly (typeof SECTION_IDS)[number][];
const LANGUAGE_FOCUS_KEY = 'portfolio-language-focus';

/** Logo size in px when the surname is docked in the header (smaller on phones, where it shares the bar with the section label). */
function logoSize(width: number): number {
  if (width <= 720) return Math.min(34, Math.max(28, width * 0.08));
  return Math.min(42, Math.max(26, width * 0.028));
}

/** Free space kept between the docked logo and the nav / language pill. */
const LOGO_NAV_GAP = 20;

export function Header({ content, selection }: { content: PageContent; selection: string }) {
  const { site, cvHref, alternateHref, lang } = content;
  const section = useSection();
  const onLanding = section.index === 0;
  const brand = useRef<HTMLAnchorElement>(null);
  const header = useRef<HTMLElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const language = useRef<HTMLAnchorElement>(null);
  const nav = useRef<HTMLElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const [measured, setMeasured] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  /**
   * FLIP-style morph: the brand is laid out at display size; we translate/scale it either onto the
   * invisible landing slot or into the header corner. CSS transitions the transform.
   */
  const place = useCallback(
    (animate: 'none' | 'dock' | 'undock') => {
      const el = brand.current;
      const slot = document.querySelector<HTMLElement>('[data-brand-slot]');
      const head = header.current;
      const navBox = nav.current;
      if (!el || !slot || !head || !navBox) return;
      const D = document.documentElement.dataset.transitioning === 'true' ? SECTION_TRANSITION_MS : 0;
      const box = slot.getBoundingClientRect();
      const width = window.innerWidth;
      const rtl = document.documentElement.dir === 'rtl';
      let x = box.left;
      let y = box.top;
      let s = 1;
      if (!onLanding) {
        const fontPx = parseFloat(getComputedStyle(el).fontSize);
        const gutter = parseFloat(getComputedStyle(head).paddingInlineStart);
        // The slot box is the logo's natural size, so the docked width is box.width * s: shrink s if it would reach the nav.
        const room = width - 2 * gutter - navBox.getBoundingClientRect().width - LOGO_NAV_GAP;
        s = Math.min(logoSize(width) / fontPx, room / box.width);
        const logoH = box.height * s;
        x = rtl ? width - gutter - box.width * s : gutter;
        y = (head.offsetHeight - logoH) / 2;
      }
      const style = el.style;
      style.setProperty('--brand-x', `${x}px`);
      style.setProperty('--brand-y', `${y}px`);
      style.setProperty('--brand-s', String(s));
      const dur = animate === 'none' || D === 0 ? 0 : D * (animate === 'dock' ? 0.55 : 0.48);
      const delay = animate === 'none' || D === 0 ? 0 : D * (animate === 'dock' ? 0.1 : 0.42);
      style.setProperty('--brand-dur', `${dur}ms`);
      style.setProperty('--brand-delay', `${delay}ms`);
    },
    [onLanding],
  );

  const wasLanding = useRef<boolean | null>(null);
  useLayoutEffect(() => {
    const prev = wasLanding.current;
    wasLanding.current = onLanding;
    place(prev === null || prev === onLanding ? 'none' : onLanding ? 'undock' : 'dock');
    setMeasured(true);
  }, [onLanding, place]);

  useEffect(() => {
    const onResize = () => place('none');
    window.addEventListener('resize', onResize);
    document.fonts.ready.then(onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [place]);

  // Menu: Esc or a press outside closes it; focus moves into the sheet on open and back to the button on Esc.
  useEffect(() => {
    if (!menuOpen) return;
    sheet.current?.querySelector<HTMLElement>('a')?.focus({ preventScroll: true });
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent) {
        if (e.key !== 'Escape') return;
        menuButton.current?.focus();
      } else if ((e.target as Element).closest('[data-menu]')) return;
      setMenuOpen(false);
    };
    window.addEventListener('keydown', close);
    window.addEventListener('pointerdown', close);
    return () => {
      window.removeEventListener('keydown', close);
      window.removeEventListener('pointerdown', close);
    };
  }, [menuOpen]);

  useEffect(() => setMenuOpen(false), [section.index]);

  useEffect(() => {
    try {
      const destination = sessionStorage.getItem(LANGUAGE_FOCUS_KEY);
      if (destination !== location.href) return;
      sessionStorage.removeItem(LANGUAGE_FOCUS_KEY);
      language.current?.focus({ preventScroll: true });
    } catch {
      // The language link still works in browsers that block storage.
    }
  }, []);

  const hash = sectionHash(section.index);
  const otherLang = lang === 'en' ? 'fa' : 'en';
  const cv = cvHref && (
    <a className={styles.cv} href={cvHref} download>
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <path d="M8 2v8m0 0L4.5 6.5M8 10l3.5-3.5M3 13.5h10" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      {site.cv_label}
    </a>
  );

  return (
    <header
      ref={header}
      className={styles.header}
      data-landing={section.serial > 0 ? onLanding : undefined}
      data-sheet-open={menuOpen}
    >
      <a ref={brand} className={styles.brand} href="#landing" aria-label={site.name} data-ready={measured}>
        {site.surname}
      </a>
      <div className={styles.backdrop} data-open={menuOpen} aria-hidden="true" />
      <nav ref={nav} className={styles.nav} aria-label={UI_LABELS[lang].sections}>
        <ul className={styles.sections}>
          {NAV.map((id, k) => {
            const i = k + 1;
            return (
              <li key={id}>
                <a className={styles.link} href={`#${id}`} aria-current={section.index === i}>
                  {site.nav[id]}
                  <span className={styles.tick} style={{ '--fill': section.index >= i ? 1 : 0 } as CSSProperties} />
                </a>
              </li>
            );
          })}
        </ul>
        <div className={styles.progress} aria-hidden="true">
          {SECTION_IDS.map((id, i) => (
            <span key={id} className={styles.dot} data-on={section.index === i} />
          ))}
        </div>
        {cv}
        <div className={styles.pill}>
          <a
            ref={language}
            className={styles.lang}
            href={`${alternateHref}${selection ? `?${selection}` : ''}${hash}`}
            hrefLang={otherLang}
            lang={otherLang}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
              try {
                sessionStorage.setItem(LANGUAGE_FOCUS_KEY, e.currentTarget.href);
              } catch {
                // Storage is optional for navigation.
              }
            }}
            onClick={(e) => {
              if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
              const href = e.currentTarget.href;
              if (e.detail === 0) {
                try {
                  sessionStorage.setItem(LANGUAGE_FOCUS_KEY, href);
                } catch {
                  // Storage is optional for navigation.
                }
              }
              // Fade the loading overlay in, then navigate, so the switch feels smooth.
              e.preventDefault();
              window.dispatchEvent(new Event(LOADING_SHOW_EVENT));
              const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
              window.setTimeout(() => location.assign(href), reduced ? 0 : LOADING_FADE_MS);
            }}
          >
            {site.language_switch}
          </a>
          <button
            ref={menuButton}
            type="button"
            className={styles.menuButton}
            data-menu
            aria-expanded={menuOpen}
            aria-controls="menu-sheet"
            aria-label={UI_LABELS[lang].menu}
            onClick={() => setMenuOpen((o) => !o)}
          >
            <span className={styles.bars} aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          </button>
        </div>
      </nav>
      <div ref={sheet} id="menu-sheet" className={styles.sheet} data-menu data-open={menuOpen} inert={!menuOpen}>
        {NAV.map((id, k) => (
          <a
            key={id}
            className={styles.item}
            style={{ '--i': k } as CSSProperties}
            href={`#${id}`}
            aria-current={section.index === k + 1}
            onClick={() => setMenuOpen(false)}
          >
            <span className={styles.num} aria-hidden="true">
              {String(k + 1).padStart(2, '0')}
            </span>
            {site.nav[id]}
            <span className={styles.here} aria-hidden="true" />
          </a>
        ))}
        {cv}
      </div>
    </header>
  );
}
