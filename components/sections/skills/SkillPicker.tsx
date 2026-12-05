'use client';

import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { SkillContent, SkillId } from '@/lib/content/types';
import s from './SkillPicker.module.css';

/**
 * Phone skill selector: a modal list opened from the die. Tapping a skill selects it and closes;
 * the backdrop and Esc close without selecting. The modal owns wheel, touch and key input while open,
 * so the section navigation underneath stays put.
 */
export function SkillPicker({
  skills,
  selected,
  title,
  onSelect,
  onClose,
}: {
  skills: readonly SkillContent[];
  selected: SkillId;
  title: string;
  onSelect: (id: SkillId) => void;
  onClose: () => void;
}) {
  const sheet = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const headingId = useId();

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const buttons = () => Array.from(sheet.current?.querySelectorAll<HTMLButtonElement>('button') ?? []);
    (buttons().find((b) => b.dataset.current === 'true') ?? buttons()[0])?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      e.stopPropagation(); // the section input must not react while the modal is open
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current();
        return;
      }
      const step =
        e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : e.key === 'Tab' ? (e.shiftKey ? -1 : 1) : 0;
      if (!step) return;
      e.preventDefault();
      const list = buttons();
      const i = list.indexOf(document.activeElement as HTMLButtonElement);
      list[(i + step + list.length) % list.length]?.focus({ preventScroll: true });
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);

  return createPortal(
    <div
      className={s.backdrop}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onWheel={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
      onTouchEnd={(e) => e.stopPropagation()}
    >
      <div ref={sheet} className={s.sheet} role="dialog" aria-modal="true" aria-labelledby={headingId}>
        <h2 id={headingId} className={`section-title ${s.heading}`}>
          {title}
        </h2>
        <ul className={s.list}>
          {skills.map((skill) => (
            <li key={skill.id}>
              <button
                type="button"
                className={s.option}
                data-current={skill.id === selected}
                aria-current={skill.id === selected}
                onClick={() => {
                  onSelect(skill.id);
                  onClose();
                }}
              >
                <span className={s.name}>{skill.title}</span>
                <span className={s.mark} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>,
    document.body,
  );
}
