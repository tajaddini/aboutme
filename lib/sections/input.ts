import type { SectionController } from './controller';
import { sectionFromHash, sectionIndex } from './sections';

/** Elements with this attribute scroll natively first; the section only advances at their edge. */
const SCROLL_REGION = '[data-scroll-region]';
/** Touch drags that start here belong to the element (the skills die). */
const GESTURE_OWNER = '[data-gesture-owner]';
const OCEAN_INPUT = '[data-particle-input]';

const GESTURE_GAP_MS = 160;
/** Wheel distance (px; line/page deltas are scaled to px) one gesture must accumulate to move a section. */
const WHEEL_THRESHOLD = 90; // one mouse-wheel notch (~100 px) commits; small trackpad nudges do not
/** Accumulated wheel distance is forgotten after this much idle time (so a stray nudge never adds up). */
const WHEEL_ACC_RESET_MS = 450;
/** Touch swipe: at least this many px or this share of the viewport height, whichever is larger. */
const SWIPE_MIN_PX = 90;
const SWIPE_MIN_VH = 0.12;

/** Leave diagonal motion unclaimed until one axis clearly wins. */
export function touchAxis(dx: number, dy: number): 'x' | 'y' | null {
  const x = Math.abs(dx);
  const y = Math.abs(dy);
  if (Math.max(x, y) < 8) return null;
  if (y > x * 1.3) return 'y';
  if (x > y * 1.3) return 'x';
  return null;
}

function scrollRegion(target: EventTarget | null): HTMLElement | null {
  return target instanceof Element ? target.closest<HTMLElement>(SCROLL_REGION) : null;
}

/** Whether `el` can scroll further in `dir` (+1 down, -1 up). */
function canScroll(el: HTMLElement | null, dir: number): boolean {
  for (let region = el; region; region = region.parentElement?.closest<HTMLElement>(SCROLL_REGION) ?? null) {
    if (region.scrollHeight <= region.clientHeight + 1) continue;
    if (dir > 0 ? region.scrollTop + region.clientHeight < region.scrollHeight - 1 : region.scrollTop > 1) return true;
  }
  return false;
}

/**
 * Wires wheel / touch / keyboard / hash navigation to the controller. One wheel gesture (a run of
 * events without a pause, including trackpad inertia) triggers at most one transition.
 */
export function bindSectionInput(controller: SectionController): () => void {
  let lastWheel = 0;
  let wheelAcc = 0;
  let gestureUsed = false;

  const onWheel = (e: WheelEvent) => {
    if (e.ctrlKey) return; // pinch-zoom
    const now = performance.now();
    if (now - lastWheel > GESTURE_GAP_MS) gestureUsed = controller.getState().transitioning;
    if (now - lastWheel > WHEEL_ACC_RESET_MS) wheelAcc = 0;
    lastWheel = now;
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1;
    const dy = e.deltaY * unit;
    if (dy === 0) return;
    const dir = Math.sign(dy);
    if (canScroll(scrollRegion(e.target), dir)) {
      gestureUsed = true; // the inner region consumed this gesture; reaching its edge must not jump
      wheelAcc = 0;
      return;
    }
    e.preventDefault();
    if (gestureUsed || controller.getState().transitioning) return;
    if (wheelAcc !== 0 && Math.sign(wheelAcc) !== dir) wheelAcc = 0;
    wheelAcc += dy;
    if (Math.abs(wheelAcc) >= WHEEL_THRESHOLD) {
      gestureUsed = true;
      wheelAcc = 0;
      if (dir > 0) controller.next();
      else controller.prev();
    }
  };

  let touch: { x: number; y: number; region: HTMLElement | null; ocean: boolean; axis: 'x' | 'y' | null; inner: boolean } | null =
    null;

  const onTouchStart = (e: TouchEvent) => {
    const target = e.target instanceof Element ? e.target : null;
    if (e.touches.length !== 1 || target?.closest(GESTURE_OWNER)) {
      touch = null;
      return;
    }
    const t = e.touches[0];
    touch = {
      x: t.clientX,
      y: t.clientY,
      region: scrollRegion(target),
      ocean: !!target?.closest(OCEAN_INPUT),
      axis: null,
      inner: false,
    };
  };

  const onTouchMove = (e: TouchEvent) => {
    if (!touch) return;
    const t = e.touches[0];
    touch.axis ??= touchAxis(t.clientX - touch.x, t.clientY - touch.y);
    const dir = Math.sign(touch.y - t.clientY);
    if (dir !== 0 && canScroll(touch.region, dir)) {
      touch.inner = true;
      return;
    }
    if (!touch.ocean && e.cancelable) e.preventDefault();
  };

  const onTouchEnd = (e: TouchEvent) => {
    if (!touch) return;
    const t = e.changedTouches[0];
    const dx = touch.x - t.clientX;
    const dy = touch.y - t.clientY;
    const { axis, ocean, inner } = touch;
    touch = null;
    if (inner || controller.getState().transitioning) return;
    if (Math.abs(dy) < Math.max(SWIPE_MIN_PX, window.innerHeight * SWIPE_MIN_VH) || (ocean ? axis ?? touchAxis(dx, dy) : touchAxis(dx, dy)) !== 'y') return;
    if (dy > 0) controller.next();
    else controller.prev();
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented) return;
    const target = e.target instanceof HTMLElement ? e.target : null;
    let dir = 0;
    switch (e.key) {
      case 'ArrowDown':
      case 'PageDown':
        dir = 1;
        break;
      case 'ArrowUp':
      case 'PageUp':
        dir = -1;
        break;
      case ' ':
        if (target?.closest('button, a, [role="button"], [role="tab"]')) return;
        dir = e.shiftKey ? -1 : 1;
        break;
      case 'Home':
        e.preventDefault();
        controller.go(0);
        return;
      case 'End':
        e.preventDefault();
        controller.go(controller.count - 1);
        return;
      default:
        return;
    }
    if (target?.closest('[role="tablist"], [role="radiogroup"]') && e.key.startsWith('Arrow')) return;
    if (canScroll(scrollRegion(target ?? document.activeElement), dir)) return;
    e.preventDefault();
    if (e.repeat || controller.getState().transitioning) return;
    if (dir > 0) controller.next();
    else controller.prev();
  };

  /** In-page anchors (`href="#work"`) navigate through the controller instead of jumping. */
  const onClick = (e: MouseEvent) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>('a[href^="#"]') : null;
    if (!a) return;
    const id = a.getAttribute('href')!.slice(1);
    const i = id === '' || id === 'top' ? 0 : sectionIndex(id);
    if (i < 0) return;
    e.preventDefault();
    controller.go(i);
  };

  const onHash = () => controller.go(sectionFromHash(location.hash), { instant: true, fromHistory: true });

  const noDrag = (e: DragEvent) => e.preventDefault();
  const cancelTouch = () => { touch = null; };

  const opts: AddEventListenerOptions = { passive: false };
  window.addEventListener('wheel', onWheel, opts);
  window.addEventListener('touchstart', onTouchStart, { passive: true });
  window.addEventListener('touchmove', onTouchMove, opts);
  window.addEventListener('touchend', onTouchEnd, { passive: true });
  window.addEventListener('touchcancel', cancelTouch);
  window.addEventListener('keydown', onKey);
  document.addEventListener('click', onClick);
  window.addEventListener('hashchange', onHash);
  window.addEventListener('dragstart', noDrag);
  return () => {
    window.removeEventListener('wheel', onWheel, opts);
    window.removeEventListener('touchstart', onTouchStart);
    window.removeEventListener('touchmove', onTouchMove, opts);
    window.removeEventListener('touchend', onTouchEnd);
    window.removeEventListener('touchcancel', cancelTouch);
    window.removeEventListener('keydown', onKey);
    document.removeEventListener('click', onClick);
    window.removeEventListener('hashchange', onHash);
    window.removeEventListener('dragstart', noDrag);
  };
}
