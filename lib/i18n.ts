import type { Lang } from './content/schema';

/** Accessible names for icon-only controls (not visible copy; visible text comes from content/). */
export const UI_LABELS: Record<Lang, { sections: string; menu: string; next: string }> = {
  en: { sections: 'Sections', menu: 'Menu', next: 'Next section' },
  fa: { sections: 'بخش‌ها', menu: 'منو', next: 'بخش بعد' },
};

/** Visible labels of the Work cards (type badge, read-more, overlays). */
export const WORK_LABELS: Record<Lang, { work: string; project: string; readMore: string; close: string; pick: string }> = {
  en: { work: 'Work', project: 'Project', readMore: 'Read more', close: 'Close', pick: 'Choose a card' },
  fa: { work: 'کار', project: 'پروژه', readMore: 'ادامه', close: 'بستن', pick: 'انتخاب کارت' },
};
