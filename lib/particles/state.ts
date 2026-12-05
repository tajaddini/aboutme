/**
 * UI → formation channel. A section's DOM publishes small state (e.g. the selected skill) here and
 * its formation reads it as `frame.state` on the next frame. Values must be plain data.
 */
const store = new Map<string, Record<string, unknown>>();
const listeners = new Set<(section: string) => void>();
const EMPTY: Readonly<Record<string, unknown>> = Object.freeze({});

export function setFormationState(section: string, patch: Record<string, unknown>): void {
  store.set(section, { ...(store.get(section) ?? EMPTY), ...patch });
  for (const listener of listeners) listener(section);
}

export function subscribeFormationState(listener: (section: string) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getFormationState(section: string): Readonly<Record<string, unknown>> {
  return store.get(section) ?? EMPTY;
}
