'use client';

import type { ProjectContent } from '@/lib/content/types';
import s from '../Work.module.css';
import { CardBody, Face } from './Card';
import { Overlay } from './Overlay';

/** The card, larger, in the same iridescent style. Card links close it and select the target. */
export function CardModal({
  project,
  typeLabel,
  closeLabel,
  onClose,
  onCard,
}: {
  project: ProjectContent;
  typeLabel: string;
  closeLabel: string;
  onClose: () => void;
  onCard: (slug: string) => void;
}) {
  return (
    <Overlay label={project.title} variant="modal" onClose={onClose}>
      <Face status={project.status} className={s.modalFace}>
        <CardBody
          project={project}
          typeLabel={typeLabel}
          full
          onCard={(slug) => {
            onClose();
            onCard(slug);
          }}
        />
      </Face>
      <button type="button" className={s.close} aria-label={closeLabel} onClick={onClose} />
    </Overlay>
  );
}
