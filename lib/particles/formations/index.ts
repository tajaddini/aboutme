import type { FormationFactory } from '../types';
import { createAboutFormation } from './about';
import { OceanFormation } from './ocean/ocean';
import { createSkillsFormation } from './skills';
import { createWorkFormation } from './work';

/** One factory per section, in SECTION_IDS order (landing, about, work, skills, contact). */
export const FORMATIONS: readonly FormationFactory[] = [
  () => new OceanFormation({ id: 'landing', shoreAnchor: 'ocean', interactive: true, energy: 1, opacity: 1 }),
  createAboutFormation,
  createWorkFormation,
  createSkillsFormation,
  () =>
    new OceanFormation({ id: 'contact', interactive: false, energy: 0.55, opacity: 0.8, quietAnchor: 'contact-content' }),
];
