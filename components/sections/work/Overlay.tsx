'use client';

import { type KeyboardEvent, type MouseEvent, type ReactNode, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { sectionIndex } from '@/lib/sections/sections';
import { useSection } from '../../useSection';
import s from '../Work.module.css';

const WORK = sectionIndex('work');
const FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';
const INPUT_EVENTS = ['wheel', 'touchstart', 'touchmove', 'touchend', 'touchcancel'] as const;

/**
 * Modal layer (card modal, title picker): portal, focus trap, Esc / backdrop close. Wheel, touch and
 * keys never reach the section navigation while it is open.
 */
export function Overlay({
  label,
  variant,
  onClose,
  children,
}: {
  label: string;
  variant: 'modal' | 'picker';
  onClose: () => void;
  children: ReactNode;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const section = useSection();

  useEffect(() => {
    if (section.index !== WORK) onClose();
  }, [section.index, onClose]);

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialogRef.current?.focus({ preventScroll: true });
    return () => {
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const stop = (e: Event) => e.stopPropagation();
    for (const type of INPUT_EVENTS) root.addEventListener(type, stop, { passive: true });
    return () => {
      for (const type of INPUT_EVENTS) root.removeEventListener(type, stop);
    };
  }, []);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key !== 'Tab') return;
    const items = dialogRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE);
    if (!items || items.length === 0) {
      e.preventDefault();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (e.shiftKey && (active === first || active === dialogRef.current)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const onBackdrop = (e: MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) onClose();
  };

  return createPortal(
    <div ref={rootRef} className={s.overlay} data-variant={variant} data-scroll-region onClick={onBackdrop} onKeyDown={onKeyDown}>
      <div ref={dialogRef} className={s.dialog} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1}>
        {children}
      </div>
    </div>,
    document.body,
  );
}
