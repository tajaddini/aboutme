import { SECTION_IDS, SECTION_TRANSITION_MS, sectionHash } from './sections';

export interface SectionState {
  /** Current section; during a transition this is the destination. */
  index: number;
  /** Section being left (equals `index` when idle). */
  from: number;
  transitioning: boolean;
  /** performance.now() when the current transition started. */
  start: number;
  /** Transition length in ms (0 = instant swap). */
  duration: number;
  /** Increments on every change, including instant jumps; consumers use it to detect new transitions. */
  serial: number;
}

type Listener = (state: SectionState) => void;

/**
 * Owns "which section is on screen" and the progress of the change between two sections.
 * Framework-agnostic: React reads it through useSyncExternalStore, the particle engine
 * subscribes directly, and CSS gets `--tp` (0..1) plus `data-section`/`data-from`/`data-transitioning`
 * on <html>.
 */
export class SectionController {
  private state: SectionState = { index: 0, from: 0, transitioning: false, start: 0, duration: 0, serial: 0 };
  private readonly listeners = new Set<Listener>();
  private raf = 0;
  reducedMotion = false;
  private animationAvailable = false;

  readonly count = SECTION_IDS.length;

  getState = (): SectionState => this.state;

  subscribe = (fn: Listener): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  setAnimationAvailable(available: boolean): void {
    this.animationAvailable = available;
    if (!available && this.state.transitioning) this.finish();
  }

  /** Sets the initial section without a transition (e.g. from the URL hash) and syncs the DOM. */
  init(index: number, reducedMotion: boolean): void {
    this.reducedMotion = reducedMotion;
    const i = Math.max(0, Math.min(this.count - 1, index));
    this.set({ index: i, from: i, transitioning: false, start: 0, duration: 0, serial: this.state.serial + 1 });
    document.documentElement.style.setProperty('--tp', '1');
  }

  /** 0..1 progress of the running transition; 1 when idle. */
  progress(now = performance.now()): number {
    const s = this.state;
    if (!s.transitioning || s.duration <= 0) return 1;
    return Math.min(1, Math.max(0, (now - s.start) / s.duration));
  }

  /** Starts a transition to `index`. Returns false when it is already the destination. */
  go(index: number, opts: { instant?: boolean; fromHistory?: boolean } = {}): boolean {
    const target = Math.max(0, Math.min(this.count - 1, index));
    if (target === this.state.index) return false;
    const instant = opts.instant || this.reducedMotion || !this.animationAvailable;
    const hash = sectionHash(target);
    if (!opts.fromHistory && location.hash !== hash) history.pushState(history.state, '', hash);
    this.set({
      index: target,
      from: this.state.index,
      transitioning: !instant,
      start: performance.now(),
      duration: instant ? 0 : SECTION_TRANSITION_MS,
      serial: this.state.serial + 1,
    });
    if (instant) this.finish();
    else this.tick();
    return true;
  }

  next(): boolean {
    return this.go(this.state.index + 1);
  }

  prev(): boolean {
    return this.go(this.state.index - 1);
  }

  private tick = (): void => {
    cancelAnimationFrame(this.raf);
    const p = this.progress();
    document.documentElement.style.setProperty('--tp', p.toFixed(4));
    if (p >= 1) this.finish();
    else this.raf = requestAnimationFrame(this.tick);
  };

  private finish(): void {
    cancelAnimationFrame(this.raf);
    document.documentElement.style.setProperty('--tp', '1');
    this.set({ ...this.state, from: this.state.index, transitioning: false });
  }

  private set(next: SectionState): void {
    this.state = next;
    const root = document.documentElement.dataset;
    root.section = SECTION_IDS[next.index];
    root.from = SECTION_IDS[next.from];
    root.transitioning = String(next.transitioning);
    for (const fn of this.listeners) fn(next);
  }
}

export const sectionController = new SectionController();
