'use client';

import { type CSSProperties, type KeyboardEvent, useEffect, useMemo } from 'react';
import type { SkillContent, SkillId } from '@/lib/content/types';
import { setFormationState } from '@/lib/particles/state';
import { useSection } from '../useSection';
import { Die } from './skills/Die';
import s from './Skills.module.css';

const reveal = (i: number) => ({ '--reveal-i': i }) as CSSProperties;

function SkillBody({ skill }: { skill: SkillContent }) {
  return (
    <>
      <p className={s.summary}>{skill.summary}</p>
      {skill.html && <div className={`prose ${s.prose}`} dangerouslySetInnerHTML={{ __html: skill.html }} />}
      <ul className={s.items}>
        {skill.items.map((item) => <li key={item}>{item}</li>)}
      </ul>
    </>
  );
}

/**
 * Skills: the particle icon (drawn by the shared stage from `data-particle-anchor`), the category
 * die and the detail panel. The die and the tabs share one selection: a tab click rolls the die, a
 * throw settles on a face and selects the matching tab.
 */
export function Skills({ skills, title, selected, onSelect }: {
  skills: SkillContent[];
  title: string;
  selected: SkillId;
  onSelect: (id: SkillId) => void;
}) {
  const skill = skills.find((s) => s.id === selected)!;
  const section = useSection();
  const active = section.index === 3 || section.from === 3;
  const faces = useMemo(() => skills.map(({ id, title: faceTitle }) => ({ id, title: faceTitle })), [skills]);

  useEffect(() => setFormationState('skills', { selected }), [selected]);

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const rtl = document.documentElement.dir === 'rtl';
    const keys: Record<string, number> = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1, ArrowDown: 1, ArrowUp: -1 };
    if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      const next = skills[e.key === 'Home' ? 0 : skills.length - 1];
      onSelect(next.id);
      document.getElementById(`skill-tab-${next.id}`)?.focus();
      return;
    }
    const step = keys[e.key];
    if (!step) return;
    e.preventDefault();
    const i = skills.findIndex((s) => s.id === selected);
    const next = skills[(i + step + skills.length) % skills.length];
    onSelect(next.id);
    document.getElementById(`skill-tab-${next.id}`)?.focus();
  };

  if (!section.serial) {
    return (
      <div className="section__inner static-content">
        <h2 className="heading">{title}</h2>
        {skills.map((item) => (
          <article key={item.id}>
            <h3>{item.title}</h3>
            <SkillBody skill={item} />
          </article>
        ))}
      </div>
    );
  }

  return (
    <div className={`section__inner ${s.root}`}>
      <div className={s.icon} data-particle-anchor="skills-icon" aria-hidden />
      <div className={s.dieSlot}>{active && <Die faces={faces} selected={selected} onSelect={onSelect} />}</div>
      <div className={s.panel} data-scroll-region>
        <header className={s.head}>
          <h2 className={`heading ${s.title}`} data-reveal style={reveal(0)}>
            {title}
          </h2>
        </header>
        <div className={s.selector} role="tablist" aria-label={title} onKeyDown={onKey} data-reveal style={reveal(1)}>
          {skills.map((item) => (
            <button
              key={item.id}
              id={`skill-tab-${item.id}`}
              type="button"
              role="tab"
              aria-selected={item.id === selected}
              aria-controls="skill-panel"
              tabIndex={item.id === selected ? 0 : -1}
              className={s.chip}
              onClick={() => onSelect(item.id)}
            >
              {item.title}
            </button>
          ))}
        </div>
        <div
          id="skill-panel"
          role="tabpanel"
          aria-labelledby={`skill-tab-${skill.id}`}
          className={s.body}
          data-reveal
          style={reveal(2)}
        >
          <SkillBody skill={skill} />
        </div>
      </div>
    </div>
  );
}
