export const SECTION_IDS = ['landing', 'about', 'work', 'skills', 'contact'] as const;
export type SectionId = (typeof SECTION_IDS)[number];

/** Duration of a section change (funnel transition) in ms. Reduced motion uses 0 (instant swap). */
export const SECTION_TRANSITION_MS = 2600;

export function sectionIndex(id: string): number {
  if (id === 'projects') return SECTION_IDS.indexOf('work');
  return SECTION_IDS.indexOf(id as SectionId);
}

export function sectionHash(index: number): string {
  return `#${SECTION_IDS[index]}`;
}

export function sectionFromHash(hash: string): number {
  const i = sectionIndex(hash.replace(/^#/, ''));
  return i < 0 ? 0 : i;
}
