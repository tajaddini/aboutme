'use client';

import { useEffect, useRef, useState } from 'react';
import type { ParticleEngine } from '@/lib/particles/engine';
import { sectionController } from '@/lib/sections/controller';
import { announceParticlesReady } from '@/lib/loading';

/** Hosts the single WebGL canvas and keeps the particle engine in sync with the section controller. */
export function ParticleStage({ dir, reducedMotion }: { dir: 'ltr' | 'rtl'; reducedMotion: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  const [staticCanvas, setStaticCanvas] = useState(false);

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    let cancelled = false;
    let engine: ParticleEngine | undefined;
    let unsubscribe: (() => void) | undefined;
    const fallback = () => {
      if (cancelled || staticCanvas) return;
      sectionController.setAnimationAvailable(false);
      setReady(false);
      setStaticCanvas(true);
    };
    element.addEventListener('webglcontextlost', fallback);
    (async () => {
      const [{ ParticleEngine }, { FORMATIONS }] = await Promise.all([
        import('@/lib/particles/engine'),
        import('@/lib/particles/formations'),
        // Fonts change the DOM metrics formations read from their anchors.
        document.fonts.ready,
      ]);
      if (cancelled) return;
      const initialIndex = sectionController.getState().index;
      const stage = new ParticleEngine({
        canvas: element,
        formations: FORMATIONS,
        dir,
        reducedMotion: reducedMotion || staticCanvas,
        initialIndex,
        staticCanvas,
      });
      engine = stage;
      await stage.init();
      if (cancelled) return;
      const current = sectionController.getState();
      if (current.index !== initialIndex) stage.show(current.index);
      let serial = current.serial;
      unsubscribe = sectionController.subscribe((s) => {
        if (s.serial === serial) return;
        serial = s.serial;
        if (s.transitioning) stage.transitionTo(s.index, s.start, s.duration);
        else stage.show(s.index);
      });
      sectionController.setAnimationAvailable(!staticCanvas);
      setReady(true);
      requestAnimationFrame(() => {
        if (!cancelled) announceParticlesReady();
      });
    })().catch(() => {
      fallback();
      // Already on the static canvas: nothing more will render, so do not keep the overlay waiting.
      if (!cancelled && staticCanvas) announceParticlesReady();
    });
    return () => {
      cancelled = true;
      sectionController.setAnimationAvailable(false);
      element.removeEventListener('webglcontextlost', fallback);
      unsubscribe?.();
      engine?.dispose();
    };
  }, [dir, reducedMotion, staticCanvas]);

  return <canvas key={String(staticCanvas)} ref={canvas} className="stage" aria-hidden="true" data-ready={ready} data-static={staticCanvas} />;
}
