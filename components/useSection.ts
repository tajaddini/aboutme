'use client';

import { useSyncExternalStore } from 'react';
import { type SectionState, sectionController } from '@/lib/sections/controller';

const SERVER_STATE: SectionState = { index: 0, from: 0, transitioning: false, start: 0, duration: 0, serial: 0 };

/** Current section state (re-renders on section changes, not per frame). */
export function useSection(): SectionState {
  return useSyncExternalStore(sectionController.subscribe, sectionController.getState, () => SERVER_STATE);
}
