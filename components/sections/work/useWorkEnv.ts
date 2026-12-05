'use client';

import { useState } from 'react';
import type { Lang } from '@/lib/content/types';
import { WORK_LABELS } from '@/lib/i18n';

/** Language and direction of the page. Only called by the interactive tree, which never renders on the server. */
export function useWorkEnv() {
  const [env] = useState(() => {
    const root = document.documentElement;
    const lang: Lang = root.lang.startsWith('fa') ? 'fa' : 'en';
    return { lang, rtl: root.dir === 'rtl', labels: WORK_LABELS[lang] };
  });
  return env;
}
