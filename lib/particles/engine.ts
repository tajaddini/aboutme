import {
  BufferAttribute,
  BufferGeometry,
  DynamicDrawUsage,
  PerspectiveCamera,
  Points,
  Scene,
  type ShaderMaterial,
  type Texture,
  WebGLRenderer,
} from 'three';
import { touchAxis } from '../sections/input';
import { createGlyphAtlas, GLYPHS } from './atlas';
import { FunnelTransition, type SectionTransition } from './funnel';
import { RippleTransition } from './ripple';
import { StreamTransition } from './stream';
import { createDigitMaterial } from './material';
import { getFormationState, subscribeFormationState } from './state';
import type { Formation, FormationFactory, FrameContext, LayoutContext, ParticleBuffers, Viewport, WorldRect } from './types';
import { copyBuffers, createBuffers, createRandom } from './util';

const FOV = 30;
const MAX_DT = 1 / 20;
/** Time the ocean is frozen at under reduced motion (a pleasant, settled moment). */
const STILL_TIME = 14;

export interface EngineOptions {
  canvas: HTMLCanvasElement;
  /** One factory per section, in section order. */
  formations: readonly FormationFactory[];
  dir: 'ltr' | 'rtl';
  reducedMotion: boolean;
  initialIndex: number;
  staticCanvas?: boolean;
}

function readViewport(): Viewport {
  const width = window.innerWidth;
  const height = window.innerHeight;
  const mobile = width < 760 || (window.matchMedia('(pointer: coarse)').matches && Math.min(width, height) < 900);
  return { width, height, dpr: Math.min(window.devicePixelRatio || 1, 2), mobile };
}

/** Adaptive particle budget: ~12–20k on desktop, ~5–8k on phones, scaled by screen area. */
function particleCount(vp: Viewport): number {
  const area = vp.width * vp.height;
  const cores = navigator.hardwareConcurrency || 4;
  const weak = cores <= 4 ? 0.8 : 1;
  const n = vp.mobile ? Math.min(8000, Math.max(5000, area / 46)) : Math.min(20000, Math.max(12000, area / 112));
  return Math.round(n * weak);
}

/**
 * One WebGL renderer, one THREE.Points draw call. Each section owns a Formation that writes
 * per-particle targets; the engine shows the current one and morphs between them with the
 * funnel transition.
 */
export class ParticleEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly options: EngineOptions;
  private renderer!: WebGLRenderer;
  private canvas2d?: CanvasRenderingContext2D;
  private camera!: PerspectiveCamera;
  private scene!: Scene;
  private material!: ShaderMaterial;
  private atlas!: Texture;
  private geometry!: BufferGeometry;
  private viewport: Viewport;
  private count = 0;
  private formations: Formation[] = [];
  private buffers: ParticleBuffers[] = [];
  /** What is on screen; mirrored into the GPU attributes. */
  private render!: ParticleBuffers;
  private funnel!: FunnelTransition;
  private stream!: StreamTransition;
  private ripple!: RippleTransition;
  private current = 0;
  private transition: { to: number; start: number; duration: number; via: SectionTransition } | null = null;
  private enteredAt: number[] = [];
  private time = 0;
  private last = 0;
  private raf = 0;
  private running = false;
  private dirty = true;
  private disposed = false;
  private activePointer: number | null = null;
  private readonly cleanups: (() => void)[] = [];

  constructor(options: EngineOptions) {
    this.options = options;
    this.canvas = options.canvas;
    this.viewport = readViewport();
    this.current = options.initialIndex;
  }

  async init(): Promise<void> {
    this.count = particleCount(this.viewport);
    this.render = createBuffers(this.count);
    this.funnel = new FunnelTransition(this.count);
    this.stream = new StreamTransition(this.count);
    this.ripple = new RippleTransition(this.count);
    if (this.options.staticCanvas) {
      const ctx = this.canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D is unavailable');
      this.canvas2d = ctx;
    } else {
      const attributes = { alpha: true, antialias: false, powerPreference: 'high-performance' } as const;
      const context = this.canvas.getContext('webgl2', attributes) as WebGL2RenderingContext | null;
      if (!context) throw new Error('WebGL 2 is unavailable');
      const atlas = await createGlyphAtlas();
      if (this.disposed) {
        atlas.dispose();
        return;
      }
      this.atlas = atlas;
      this.renderer = new WebGLRenderer({ canvas: this.canvas, context, ...attributes });
      this.renderer.setClearColor(0x000000, 0);
      this.scene = new Scene();
      this.camera = new PerspectiveCamera(FOV, 1, 1, 10000);
      this.material = createDigitMaterial(this.atlas);
      this.geometry = new BufferGeometry();
      const attr = (array: Float32Array, size: number) => new BufferAttribute(array, size).setUsage(DynamicDrawUsage);
      this.geometry.setAttribute('position', attr(this.render.position, 3));
      this.geometry.setAttribute('aColor', attr(this.render.color, 3));
      this.geometry.setAttribute('aAlpha', attr(this.render.alpha, 1));
      this.geometry.setAttribute('aSize', attr(this.render.size, 1));
      this.geometry.setAttribute('aGlyph', attr(this.render.glyph, 1));
      const points = new Points(this.geometry, this.material);
      points.frustumCulled = false;
      this.scene.add(points);
    }

    this.formations = this.options.formations.map((make) => make());
    this.buffers = this.formations.map(() => createBuffers(this.count));
    this.enteredAt = this.formations.map(() => 0);
    this.resize();

    this.time = this.options.reducedMotion ? STILL_TIME : 0;
    this.listen();
    this.start();
  }

  /** Shows section `index` immediately (initial load, reduced motion). */
  show(index: number): void {
    this.endPointer();
    this.transition = null;
    this.current = index;
    this.enteredAt[index] = this.time;
    this.dirty = true;
    this.wake();
  }

  /**
   * Morphs to section `index`; `start` is the controller's performance.now() stamp. Going down drips
   * through the funnel (into the closing ocean: a splash and ring wave); going up flows as a river.
   */
  transitionTo(index: number, start: number, durationMs: number): void {
    if (this.options.reducedMotion || durationMs <= 0) {
      this.show(index);
      return;
    }
    this.endPointer();
    const target = this.formations[index];
    const buf = this.buffers[index];
    this.enteredAt[index] = this.time;
    target.update(this.frameContext(index, 0, 0), buf);
    const from = this.transition ? this.transition.to : this.current;
    const via: SectionTransition =
      index < from ? this.stream : index === this.formations.length - 1 ? this.ripple : this.funnel;
    via.begin(this.render, buf, this.viewport, durationMs / 1000);
    this.transition = { to: index, start, duration: durationMs / 1000, via };
    this.wake();
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    for (const off of this.cleanups) off();
    for (const f of this.formations) f.dispose?.();
    this.geometry?.dispose();
    this.material?.dispose();
    this.atlas?.dispose();
    this.renderer?.dispose();
  }

  private frameContext(index: number, dt: number, arrival: number): FrameContext {
    return {
      time: this.time,
      dt,
      age: this.time - this.enteredAt[index],
      arrival,
      reducedMotion: this.options.reducedMotion,
      viewport: this.viewport,
      state: getFormationState(this.formations[index].id),
    };
  }

  private layoutContext(seed: number): LayoutContext {
    const { width, height } = this.viewport;
    return {
      count: this.count,
      viewport: this.viewport,
      dir: this.options.dir,
      random: createRandom(seed),
      anchor(name: string): WorldRect | null {
        const el = document.querySelector(`[data-particle-anchor="${name}"]`);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        if (r.width === 0 && r.height === 0) return null;
        const left = r.left - width / 2;
        const right = r.right - width / 2;
        const top = height / 2 - r.top;
        const bottom = height / 2 - r.bottom;
        return { left, right, top, bottom, width: r.width, height: r.height, cx: (left + right) / 2, cy: (top + bottom) / 2 };
      },
    };
  }

  private resize = (): void => {
    this.viewport = readViewport();
    const { width, height, dpr } = this.viewport;
    if (this.canvas2d) {
      this.canvas.width = Math.round(width * dpr);
      this.canvas.height = Math.round(height * dpr);
    } else {
      this.renderer.setPixelRatio(dpr);
      this.renderer.setSize(width, height, false);
      const distance = height / 2 / Math.tan((FOV * Math.PI) / 360);
      this.camera.aspect = width / height;
      this.camera.position.set(0, 0, distance);
      this.camera.near = Math.max(1, distance * 0.05);
      this.camera.far = distance * 4;
      this.camera.updateProjectionMatrix();
      this.material.uniforms.uPixelRatio.value = dpr;
      this.material.uniforms.uFocal.value = distance;
    }
    this.formations.forEach((f, i) => f.layout(this.layoutContext(0x9e3779b1 ^ (i * 7919)), this.buffers[i]));
    this.dirty = true;
    this.wake();
  };

  private listen(): void {
    let pending = 0;
    const onResize = () => {
      cancelAnimationFrame(pending);
      pending = requestAnimationFrame(this.resize);
    };
    const onVisibility = () => {
      if (document.hidden) this.stop();
      else this.start();
    };
    const toWorld = (e: PointerEvent): [number, number] => [
      e.clientX - this.viewport.width / 2,
      this.viewport.height / 2 - e.clientY,
    ];
    let pendingTouch: [number, number] | null = null;
    const onDown = (e: PointerEvent) => {
      if (e.pointerType === 'touch' && !e.isPrimary) {
        this.endPointer();
        return;
      }
      const pointer = this.interactivePointer();
      if (!pointer || this.activePointer !== null || e.button > 0) return;
      if (!(e.target instanceof Element) || !e.target.closest('[data-particle-input]')) return;
      this.activePointer = e.pointerId;
      const start = toWorld(e);
      if (e.pointerType === 'touch') pendingTouch = start;
      else {
        pendingTouch = null;
        pointer.down(...start, this.time);
      }
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerId !== this.activePointer) return;
      const pointer = this.interactivePointer();
      const point = toWorld(e);
      if (pendingTouch) {
        const axis = touchAxis(point[0] - pendingTouch[0], point[1] - pendingTouch[1]);
        if (!axis) return;
        if (axis === 'y') {
          this.endPointer();
          return;
        }
        pointer?.down(...pendingTouch, this.time);
        pendingTouch = null;
      }
      pointer?.move(...point, this.time);
    };
    const onUp = (e: PointerEvent) => {
      if (e.pointerId !== this.activePointer) return;
      const point = toWorld(e);
      const pointer = this.interactivePointer();
      if (pendingTouch && Math.hypot(point[0] - pendingTouch[0], point[1] - pendingTouch[1]) < 8) {
        pointer?.down(...pendingTouch, this.time);
      }
      pendingTouch = null;
      pointer?.up(...point, this.time);
      this.activePointer = null;
    };
    const onCancel = (e: PointerEvent) => {
      if (e.pointerId === this.activePointer) this.endPointer();
    };
    window.addEventListener('resize', onResize);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    this.cleanups.push(subscribeFormationState((section) => {
      if (this.options.reducedMotion && this.formations[this.current].id === section) {
        this.dirty = true;
        this.wake();
      }
    }));
    this.cleanups.push(() => {
      cancelAnimationFrame(pending);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
    });
  }

  /** Pointer handler of the settled current formation; interaction is off during transitions and reduced motion. */
  private interactivePointer() {
    if (this.transition || this.options.reducedMotion) return undefined;
    return this.formations[this.current].pointer;
  }

  private endPointer(): void {
    if (this.activePointer === null) return;
    this.formations[this.current].pointer?.cancel();
    this.activePointer = null;
  }

  private start(): void {
    if (this.running || this.disposed || document.hidden) return;
    this.running = true;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  private stop(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  /** Under reduced motion the loop idles; this schedules a frame when something changed. */
  private wake(): void {
    if (this.options.reducedMotion) {
      if (!this.running) this.start();
    }
  }

  private frame = (now: number): void => {
    const reduced = this.options.reducedMotion;
    const dt = reduced ? 0 : Math.min(MAX_DT, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    this.time += dt;

    if (this.transition) {
      const { to, start, duration, via } = this.transition;
      const elapsed = Math.max(0, (now - start) / 1000);
      this.formations[to].update(this.frameContext(to, dt, Math.min(1, elapsed / duration)), this.buffers[to]);
      const done = via.step(elapsed, this.buffers[to], this.render);
      if (done) {
        this.current = to;
        this.transition = null;
        copyBuffers(this.render, this.buffers[to]);
      }
      this.upload();
    } else {
      const i = this.current;
      const changed = this.formations[i].update(this.frameContext(i, dt, 1), this.buffers[i]);
      if (changed !== false || this.dirty) {
        copyBuffers(this.render, this.buffers[i]);
        this.upload();
      }
    }
    this.dirty = false;
    if (this.canvas2d) this.drawStatic(this.canvas2d);
    else this.renderer.render(this.scene, this.camera);

    if (reduced && !this.transition) {
      this.running = false;
      return;
    }
    if (this.running) this.raf = requestAnimationFrame(this.frame);
  };

  private upload(): void {
    if (!this.geometry) return;
    const a = this.geometry.attributes;
    a.position.needsUpdate = true;
    a.aColor.needsUpdate = true;
    a.aAlpha.needsUpdate = true;
    a.aSize.needsUpdate = true;
    a.aGlyph.needsUpdate = true;
  }

  private drawStatic(ctx: CanvasRenderingContext2D): void {
    const { width, height, dpr } = this.viewport;
    const { alpha, color, glyph, position, size } = this.render;
    const focal = height / 2 / Math.tan((FOV * Math.PI) / 360);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < this.count; i++) {
      if (alpha[i] < 0.008) continue;
      const offset = i * 3;
      const distance = focal - position[offset + 2];
      if (distance <= 0) continue;
      const scale = focal / distance;
      const x = width / 2 + position[offset] * scale;
      const y = height / 2 - position[offset + 1] * scale;
      const fontSize = Math.round(size[i] * scale * 0.8);
      if (fontSize < 1) continue;
      ctx.font = `600 ${fontSize}px "JetBrains Mono Variable", monospace`;
      ctx.fillStyle = `rgb(${color[offset] * 255} ${color[offset + 1] * 255} ${color[offset + 2] * 255})`;
      ctx.globalAlpha = alpha[i];
      ctx.fillText(GLYPHS[Math.round(glyph[i])], x, y);
    }
  }
}
