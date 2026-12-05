'use client';

import { type CSSProperties, useEffect, useState } from 'react';
import { LOADING_SHOW_EVENT, PARTICLES_READY_EVENT } from '@/lib/loading';
import styles from './LoadingScreen.module.css';

/** Hide anyway after this long, whatever is still pending. */
const SAFETY_MS = 6000;
const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
const COLUMNS = [0, 1, 2];

/**
 * Full-screen overlay rendered in the server HTML, so it covers the page from first paint. It fades out
 * once fonts are ready and the particle engine has drawn its first frame, and fades back in when the
 * language switch navigates (the next page's HTML starts with it visible again). It carries no assets,
 * so it behaves the same under any base path.
 */
export function LoadingScreen() {
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const abort = new AbortController();
    const { signal } = abort;
    let switching = false;
    const hide = () => {
      if (!switching) setVisible(false);
    };
    const timer = window.setTimeout(hide, SAFETY_MS);
    // Two things to wait for: fonts and the particle engine's first frame.
    let pending = 2;
    const settle = () => {
      if (--pending > 0) return;
      window.clearTimeout(timer);
      hide();
    };
    void document.fonts.ready.then(settle);
    if (document.documentElement.dataset.particlesReady) settle();
    else window.addEventListener(PARTICLES_READY_EVENT, settle, { once: true, signal });
    window.addEventListener(
      LOADING_SHOW_EVENT,
      () => {
        switching = true;
        setVisible(true);
      },
      { signal },
    );
    // Coming back through the back/forward cache must not leave the language-switch overlay up.
    window.addEventListener(
      'pageshow',
      (e) => {
        if (!e.persisted) return;
        switching = false;
        setVisible(false);
      },
      { signal },
    );
    return () => {
      abort.abort();
      window.clearTimeout(timer);
    };
  }, []);

  return (
    <>
      <div className={styles.screen} data-loading-screen data-state={visible ? 'visible' : 'hidden'} aria-hidden="true">
        <span className={styles.mark}>
          {COLUMNS.map((c) => (
            <span key={c} className={styles.column} style={{ '--i': c } as CSSProperties}>
              <span className={styles.strip}>
                {DIGITS.map((d) => (
                  <i key={d}>{d}</i>
                ))}
              </span>
            </span>
          ))}
        </span>
      </div>
      <noscript>
        <style>{'[data-loading-screen]{display:none!important}'}</style>
      </noscript>
    </>
  );
}
