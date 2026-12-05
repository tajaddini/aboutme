'use client';

import type { SiteContent } from '@/lib/content/types';
import { UI_LABELS } from '@/lib/i18n';
import styles from './Landing.module.css';

/**
 * Ocean area (particle anchor + pointer input) above the shore; the surname slot, tagline and down
 * cue below it. The visible surname is the header brand, which sits on `[data-brand-slot]` here.
 */
export function Landing({ site }: { site: SiteContent }) {
  return (
    <div className={styles.root}>
      <div className={styles.ocean} data-particle-anchor="ocean" data-particle-input />
      <div className={styles.shore}>
        <h1 className="sr-only">{site.name}</h1>
        <p className={styles.slot} data-brand-slot aria-hidden="true">
          {site.surname}
        </p>
        <p className={styles.tagline} data-reveal>
          {site.tagline}
        </p>
        <a className={styles.cue} href="#about" aria-label={UI_LABELS[site.lang].next} />
      </div>
    </div>
  );
}
