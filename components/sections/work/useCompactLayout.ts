'use client';

import { useEffect, useState } from 'react';

/** Portrait layouts (phone, tablet held upright) use the cascade deck instead of the side stack. */
export function useCompactLayout(): boolean {
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const media = window.matchMedia('(orientation: portrait)');
    const update = () => setCompact(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  return compact;
}
