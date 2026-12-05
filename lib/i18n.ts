import type { Lang } from './content/schema';

/** Accessible names for icon-only controls (not visible copy; visible text comes from content/). */
export const UI_LABELS: Record<Lang, { sections: string; menu: string; next: string }> = {
  en: { sections: 'Sections', menu: 'Menu', next: 'Next section' },
  fa: { sections: 'بخش‌ها', menu: 'منو', next: 'بخش بعد' },
};
