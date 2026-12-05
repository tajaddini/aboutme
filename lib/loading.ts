/** Window event: the particle engine has rendered its first frame. */
export const PARTICLES_READY_EVENT = 'particles:ready';
/** Window event: show the loading overlay again (the language switch fades it in before navigating). */
export const LOADING_SHOW_EVENT = 'loading:show';
/** Fade duration of the loading overlay in ms (keep in sync with LoadingScreen.module.css). */
export const LOADING_FADE_MS = 400;

/** Flags `<html data-particles-ready>` (for listeners that mount late) and dispatches the event. */
export function announceParticlesReady(): void {
  document.documentElement.dataset.particlesReady = 'true';
  window.dispatchEvent(new Event(PARTICLES_READY_EVENT));
}
