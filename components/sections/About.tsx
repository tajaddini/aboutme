'use client';

import { type CSSProperties, useEffect, useRef } from 'react';
import type { AboutContent } from '@/lib/content/types';
import { setFormationState } from '@/lib/particles/state';
import s from './About.module.css';

const reveal = (i: number) => ({ '--reveal-i': i }) as CSSProperties;

/** Layouts where the content scrolls over the portrait (keep in sync with About.module.css). */
const HERO_QUERY = '(orientation: portrait)';

export function About({ about }: { about: AboutContent }) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const portraitRef = useRef<HTMLDivElement>(null);

  // Hero layouts: the portrait recedes as the text scrolls over it.
  useEffect(() => {
    const region = scrollRef.current;
    const portrait = portraitRef.current;
    if (!region || !portrait) return;
    const hero = window.matchMedia(HERO_QUERY);
    let raf = 0;
    const publish = () => {
      raf = 0;
      const veil = hero.matches ? Math.min(1, region.scrollTop / Math.max(1, portrait.offsetHeight * 0.7)) : 0;
      setFormationState('about', { veil });
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(publish);
    };
    region.addEventListener('scroll', schedule, { passive: true });
    hero.addEventListener('change', schedule);
    publish();
    return () => {
      cancelAnimationFrame(raf);
      region.removeEventListener('scroll', schedule);
      hero.removeEventListener('change', schedule);
    };
  }, []);

  let r = 0;
  return (
    <div className={`section__inner ${s.root}`}>
      <div ref={portraitRef} className={s.portrait} data-particle-anchor="about-portrait" aria-hidden />
      <div ref={scrollRef} className={s.scroll} data-scroll-region>
        <div className={s.content}>
          <header className={s.lede}>
            <p className="eyebrow" data-reveal style={reveal(r++)}>
              {about.eyebrow}
            </p>
            <h2 className={`heading ${s.heading}`} data-reveal style={reveal(r++)}>
              {about.heading}
            </h2>
          </header>
          <div className={s.intro}>
            <div
              className={`prose ${s.prose}`}
              data-reveal
              style={reveal(r++)}
              dangerouslySetInnerHTML={{ __html: about.introHtml }}
            />
            <ul className="chips">
              {about.highlights.map((h) => (
                <li key={h} className={`chip ${s.chip}`} data-reveal style={reveal(r++)}>
                  {h}
                </li>
              ))}
            </ul>
          </div>
          <div className={s.facts}>
            <section className={s.block} data-reveal style={reveal(r++)}>
              <h3 className="label">{about.labels.education}</h3>
              <ul className={s.edu}>
                {about.education.map((e) => (
                  <li key={e.degree}>
                    <span className={s.years}>{e.years}</span>
                    <strong>{e.degree}</strong>
                    <span className={s.school}>{e.school}</span>
                  </li>
                ))}
              </ul>
            </section>
            <section className={s.block} data-reveal style={reveal(r++)}>
              <h3 className="label">{about.labels.interests}</h3>
              <ul className={s.interests}>
                {about.interests.map((i) => (
                  <li key={i}>{i}</li>
                ))}
              </ul>
            </section>
            {about.sections.map((sec) => (
              <section key={sec.title} className={`${s.block} ${s.wide}`} data-reveal style={reveal(r++)}>
                <h3 className="label">{sec.title}</h3>
                <div className={`prose ${s.list}`} dangerouslySetInnerHTML={{ __html: sec.html }} />
              </section>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
