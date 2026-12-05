import {
  ACESFilmicToneMapping,
  BufferGeometry,
  CanvasTexture,
  DirectionalLight,
  Float32BufferAttribute,
  HemisphereLight,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  MeshPhysicalMaterial,
  PerspectiveCamera,
  Quaternion,
  Scene,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { SkillId } from '@/lib/content/types';
import { easeOutCubic } from '@/lib/particles/util';

export interface DieFace {
  id: SkillId;
  /** Category title in the page's language. */
  title: string;
}

export interface DieOptions {
  host: HTMLElement;
  canvas: HTMLCanvasElement;
  faces: readonly DieFace[];
  lang: 'en' | 'fa';
  initial: SkillId;
  /** Called once a throw has settled, with the face now towards the viewer. */
  onSelect(id: SkillId): void;
}

export interface DieHandle {
  /** Rolls the die so the given face ends up towards the viewer (instant under reduced motion). */
  select(id: SkillId): void;
  dispose(): void;
}

const TAU = Math.PI * 2;
const SIZE = 1.5;
const RADIUS = 0.16;
const SPIN = 0.0092; // radians per dragged pixel
const AXIS_X = new Vector3(1, 0, 0);
const AXIS_Y = new Vector3(0, 1, 0);
const FONT = '"Vazirmatn Variable", "Vazirmatn", system-ui, sans-serif';
const SKILL_ORDER: readonly SkillId[] = ['data', 'development', 'consulting', 'office', 'english', 'design'];
const LINE_HEIGHT = 1.22;

/**
 * Die faces in geometry-material order (px, nx, py, ny, pz, nz). `up` is the direction the face
 * texture's top edge points in local space, derived from RoundedBoxGeometry's per-face UVs.
 */
const GEOMETRY: Record<SkillId, { slot: number; normal: readonly [number, number, number]; up: readonly [number, number, number] }> = {
  data: { slot: 0, normal: [1, 0, 0], up: [0, 1, 0] },
  office: { slot: 1, normal: [-1, 0, 0], up: [0, 1, 0] },
  consulting: { slot: 2, normal: [0, 1, 0], up: [0, 0, -1] },
  english: { slot: 3, normal: [0, -1, 0], up: [0, 0, 1] },
  development: { slot: 4, normal: [0, 0, 1], up: [0, 1, 0] },
  design: { slot: 5, normal: [0, 0, -1], up: [0, 1, 0] },
};

interface Face {
  id: SkillId;
  normal: Vector3;
  up: Vector3;
  /** Orientation that brings this face squarely towards the viewer, its title upright. */
  rest: Quaternion;
}

/** Rotation mapping (normal, up) to the viewer's (+z, +y), so the face reads upright. */
function restQuaternion(normal: Vector3, up: Vector3): Quaternion {
  const right = new Vector3().crossVectors(up, normal).normalize();
  const basis = new Matrix4().makeBasis(right, up, normal).invert();
  return new Quaternion().setFromRotationMatrix(basis);
}

/** Greedy word wrap; a single word wider than `max` stays on its own (over-wide) line. */
function wrapWords(ctx: CanvasRenderingContext2D, text: string, max: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > max) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** Largest title size (px on the 512 face) whose wrapped lines fit `max` wide and `maxHeight` tall. */
function fitTitle(ctx: CanvasRenderingContext2D, text: string, max: number, maxHeight: number): { lines: string[]; size: number } {
  let lines: string[] = [text];
  let size = 40;
  for (let trial = 72; trial >= 40; trial -= 4) {
    ctx.font = `400 ${trial}px ${FONT}`;
    lines = wrapWords(ctx, text, max);
    size = trial;
    if (lines.length <= 3 && lines.length * trial * LINE_HEIGHT <= maxHeight && lines.every((l) => ctx.measureText(l).width <= max)) break;
  }
  return { lines, size };
}

/** One die face: deep mallard gradient, pearl sheen, crest rule, and the title in the page language only. */
function faceCanvas(title: string, rtl: boolean): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const s = canvas.width;

  const base = ctx.createLinearGradient(0, 0, s, s);
  base.addColorStop(0, '#b9e3e0');
  base.addColorStop(0.55, '#78aaa8');
  base.addColorStop(1, '#426f70');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, s, s);

  const sheen = ctx.createRadialGradient(s * 0.3, s * 0.22, s * 0.02, s * 0.3, s * 0.22, s * 0.68);
  sheen.addColorStop(0, 'rgba(185, 227, 214, 0.24)');
  sheen.addColorStop(0.55, 'rgba(169, 214, 228, 0.07)');
  sheen.addColorStop(1, 'rgba(169, 214, 228, 0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, s, s);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.direction = rtl ? 'rtl' : 'ltr';
  const { lines, size } = fitTitle(ctx, title, s * 0.84, s * 0.6);
  const lineHeight = size * LINE_HEIGHT;
  const blockTop = s * 0.5 - (lines.length * lineHeight) / 2;

  ctx.font = `400 ${size}px ${FONT}`;
  ctx.fillStyle = '#102c2c';
  lines.forEach((line, i) => ctx.fillText(line, s * 0.5, blockTop + lineHeight * (i + 0.5)));

  return canvas;
}

/** Gold lines hugging the twelve rounded edges, so the accents sit on the surface. */
function edgeLines(half: number, radius: number): BufferGeometry {
  const h = half - radius;
  const c = h + radius * Math.SQRT1_2 + 0.005;
  const corners: readonly [number, number][] = [
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ];
  const points: number[] = [];
  for (const [ax, ay] of corners) {
    points.push(ax * c, ay * c, -h, ax * c, ay * c, h);
    points.push(ax * c, -h, ay * c, ax * c, h, ay * c);
    points.push(-h, ax * c, ay * c, h, ax * c, ay * c);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(points, 3));
  return geometry;
}

/**
 * Builds the skills die: a rounded, pearlescent mallard cube with golden edge accents and the six
 * category titles printed on its faces. Selector picks roll it; dragging and flicking throw it with
 * inertia until it settles on the face nearest the viewer, which is then reported through
 * `onSelect`. No pips — the faces carry only the titles.
 */
export async function createDie(options: DieOptions): Promise<DieHandle> {
  try {
    await document.fonts.load(`400 72px ${FONT}`, options.faces.map((f) => f.title).join(' '));
  } catch {
    // A failed font load falls back to the system family; the textures still render.
  }

  const { host, canvas } = options;
  const mql = window.matchMedia('(prefers-reduced-motion: reduce)');
  let reduced = mql.matches;

  const attributes = { alpha: true, antialias: true, powerPreference: 'high-performance' } as const;
  const context = canvas.getContext('webgl2', attributes) as WebGL2RenderingContext | null;
  if (!context) throw new Error('WebGL 2 is unavailable');
  const renderer = new WebGLRenderer({ canvas, context, ...attributes });
  renderer.setClearAlpha(0);
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  const anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());

  const scene = new Scene();
  const camera = new PerspectiveCamera(30, 1, 0.1, 40);
  camera.position.set(0, 0, 4.65);

  scene.add(new HemisphereLight(0xb9e3d6, 0x0b2420, 1.15));
  const key = new DirectionalLight(0xf3f8f6, 1.55);
  key.position.set(2.6, 3.4, 4.2);
  const crest = new DirectionalLight(0xd9a24e, 1.5);
  crest.position.set(-3.4, 0.5, 1.8);
  const fill = new DirectionalLight(0x7cc0c6, 0.85);
  fill.position.set(0.6, -3.2, -2.4);
  scene.add(key, crest, fill);

  const faces: Face[] = [];
  const materials: MeshPhysicalMaterial[] = [];
  const textures: CanvasTexture[] = [];
  for (const id of SKILL_ORDER) {
    const geometry = GEOMETRY[id];
    const normal = new Vector3(...geometry.normal);
    const up = new Vector3(...geometry.up);
    faces.push({ id, normal, up, rest: restQuaternion(normal, up) });
    const title = options.faces.find((f) => f.id === id)?.title ?? id;
    const texture = new CanvasTexture(faceCanvas(title, options.lang === 'fa'));
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = anisotropy;
    textures.push(texture);
    materials[geometry.slot] = new MeshPhysicalMaterial({
      map: texture,
      metalness: 0.06,
      roughness: 0.68,
      clearcoat: 1,
      clearcoatRoughness: 0.22,
      sheen: 0.7,
      sheenColor: 0xb9e3d6,
      sheenRoughness: 0.55,
    });
  }

  const body = new RoundedBoxGeometry(SIZE, SIZE, SIZE, 6, RADIUS);
  const mesh = new Mesh(body, materials);
  scene.add(mesh);
  const edges = edgeLines(SIZE / 2, RADIUS);
  scene.add(
    new LineSegments(edges, new LineBasicMaterial({ color: 0xd9a24e, transparent: true, opacity: 0.8, depthWrite: false })),
  );

  const byId = new Map(faces.map((f) => [f.id, f]));
  const q = byId.get(options.initial)?.rest.clone() ?? new Quaternion();
  let settledFace = options.initial;
  const tmpQ = new Quaternion();
  const tmpV = new Vector3();
  const velocity = new Vector3();
  let tween: {
    q0: Quaternion;
    axis: Vector3;
    total: number;
    elapsed: number;
    duration: number;
    target: Quaternion;
    face: SkillId | null;
  } | null = null;
  let inertia: Vector3 | null = null;
  let dragging: number | null = null;
  let px = 0;
  let py = 0;
  let pt = 0;
  let raf = 0;
  let last = 0;
  let dirty = true;
  let disposed = false;

  const render = () => {
    if (disposed) return;
    mesh.quaternion.copy(q);
    renderer.render(scene, camera);
    dirty = false;
  };

  const wake = () => {
    if (raf || disposed) return;
    last = performance.now();
    raf = requestAnimationFrame(tick);
  };

  const startRoll = (target: Quaternion, turns: number, duration: number, face: SkillId | null = null) => {
    tween = null;
    inertia = null;
    if (reduced) {
      q.copy(target);
      if (face) {
        settledFace = face;
        options.onSelect(face);
      }
      dirty = true;
      host.removeAttribute('data-rolling');
      wake();
      return;
    }
    const from = q.clone();
    const delta = target.clone().multiply(from.clone().invert());
    const angle = 2 * Math.acos(Math.max(-1, Math.min(1, delta.w)));
    const axis = new Vector3(delta.x, delta.y, delta.z);
    if (axis.lengthSq() < 1e-9) axis.copy(AXIS_Y);
    else axis.normalize();
    tween = { q0: from, axis, total: angle + turns * TAU, elapsed: 0, duration, target: target.clone(), face };
    host.setAttribute('data-rolling', '');
    wake();
  };

  const faceTowardViewer = (): Face => {
    let best = faces[0];
    let bestZ = -Infinity;
    for (const face of faces) {
      const z = tmpV.copy(face.normal).applyQuaternion(q).z;
      if (z > bestZ) {
        bestZ = z;
        best = face;
      }
    }
    return best;
  };

  /** Snaps to the face closest to the viewer and settles its title upright. */
  const settle = () => {
    const face = faceTowardViewer();
    startRoll(face.rest, 0, 0.42, face.id);
  };

  const rotate = (yaw: number, pitch: number) => {
    q.premultiply(tmpQ.setFromAxisAngle(AXIS_Y, yaw));
    q.premultiply(tmpQ.setFromAxisAngle(AXIS_X, pitch));
  };

  const step = (dt: number): boolean => {
    if (tween) {
      tween.elapsed += dt;
      const k = Math.min(1, tween.elapsed / tween.duration);
      q.copy(tween.q0).premultiply(tmpQ.setFromAxisAngle(tween.axis, tween.total * easeOutCubic(k)));
      dirty = true;
      if (k >= 1) {
        q.copy(tween.target);
        const face = tween.face;
        tween = null;
        if (face) {
          settledFace = face;
          options.onSelect(face);
        }
      }
    }
    if (inertia) {
      const speed = inertia.length();
      if (speed < 0.05) {
        inertia = null;
      } else {
        tmpV.copy(inertia).divideScalar(speed);
        q.premultiply(tmpQ.setFromAxisAngle(tmpV, speed * dt));
        inertia.multiplyScalar(Math.exp(-2.6 * dt));
        dirty = true;
        if (inertia.length() < 0.75) {
          inertia = null;
          settle();
        }
      }
    }
    return !!(tween || inertia);
  };

  const tick = (now: number) => {
    raf = 0;
    if (disposed) return;
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    const active = step(dt);
    if (dirty || active) render();
    if (active) raf = requestAnimationFrame(tick);
    else if (dragging === null) host.removeAttribute('data-rolling');
  };

  const onDown = (e: PointerEvent) => {
    if (e.button > 0 || dragging !== null) return;
    e.preventDefault();
    dragging = e.pointerId;
    host.setAttribute('data-rolling', '');
    host.setPointerCapture(e.pointerId);
    tween = null;
    inertia = null;
    px = e.clientX;
    py = e.clientY;
    pt = performance.now();
    velocity.set(0, 0, 0);
  };

  const onMove = (e: PointerEvent) => {
    if (dragging !== e.pointerId) return;
    const now = performance.now();
    const dt = Math.max(8, now - pt) / 1000;
    const dx = e.clientX - px;
    const dy = e.clientY - py;
    px = e.clientX;
    py = e.clientY;
    pt = now;
    if (!dx && !dy) return;
    rotate(dx * SPIN, dy * SPIN);
    velocity.set((dy * SPIN) / dt, (dx * SPIN) / dt, 0).clampLength(0, 26);
    dirty = true;
    wake();
  };

  const onUp = (e: PointerEvent) => {
    if (dragging !== e.pointerId) return;
    dragging = null;
    if (host.hasPointerCapture(e.pointerId)) host.releasePointerCapture(e.pointerId);
    if (performance.now() - pt > 90) velocity.set(0, 0, 0);
    if (!reduced && velocity.length() > 0.8) {
      inertia = velocity.clone();
      wake();
      return;
    }
    settle();
  };

  const onMotion = () => {
    reduced = mql.matches;
  };

  const resize = () => {
    const width = host.clientWidth;
    const height = host.clientHeight;
    if (!width || !height) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    dirty = true;
    wake();
  };

  const observer = new ResizeObserver(resize);
  observer.observe(host);
  host.addEventListener('pointerdown', onDown);
  host.addEventListener('pointermove', onMove);
  host.addEventListener('pointerup', onUp);
  host.addEventListener('pointercancel', onUp);
  host.addEventListener('lostpointercapture', onUp);
  mql.addEventListener('change', onMotion);
  resize();
  render();

  return {
    select(id: SkillId) {
      const face = byId.get(id);
      if (!face) return;
      if (settledFace === id && !tween && dragging === null) return;
      settledFace = id;
      startRoll(face.rest, reduced ? 0 : 1, reduced ? 0 : 0.95);
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      observer.disconnect();
      host.removeEventListener('pointerdown', onDown);
      host.removeEventListener('pointermove', onMove);
      host.removeEventListener('pointerup', onUp);
      host.removeEventListener('pointercancel', onUp);
      host.removeEventListener('lostpointercapture', onUp);
      mql.removeEventListener('change', onMotion);
      body.dispose();
      edges.dispose();
      for (const material of materials) material.dispose();
      for (const texture of textures) texture.dispose();
      renderer.dispose();
    },
  };
}
