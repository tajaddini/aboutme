/**
 * Formation API — see docs/ARCHITECTURE.md for the full contract.
 *
 * World space: origin at the viewport centre, +x right, +y UP, +z towards the viewer.
 * One world unit = one CSS pixel on the z = 0 plane (the camera is fitted to that plane).
 */

export interface Viewport {
  /** CSS px. */
  width: number;
  height: number;
  /** Clamped device pixel ratio used by the renderer. */
  dpr: number;
  /** Coarse pointer or narrow screen: formations should simplify. */
  mobile: boolean;
}

/** A DOM rectangle converted to world space. */
export interface WorldRect {
  left: number;
  right: number;
  top: number;
  bottom: number;
  width: number;
  height: number;
  cx: number;
  cy: number;
}

/** Per-particle data. Every array is indexed by particle index i (vec3 arrays at 3*i). */
export interface ParticleBuffers {
  readonly count: number;
  /** xyz in world units. */
  readonly position: Float32Array;
  /** sRGB 0..1, written to the screen as-is. */
  readonly color: Float32Array;
  /** 0..1. Particles with alpha < 0.004 are culled in the vertex shader. */
  readonly alpha: Float32Array;
  /** Glyph cell edge in CSS px at z = 0 (perspective scales it). The digit fills ~60% of it. */
  readonly size: Float32Array;
  /** Glyph index into the atlas (see GLYPHS in atlas.ts; 0..9 are the digits "0".."9"). */
  readonly glyph: Float32Array;
}

export interface LayoutContext {
  /** Particle count N (fixed for the engine's lifetime). */
  readonly count: number;
  readonly viewport: Viewport;
  readonly dir: 'ltr' | 'rtl';
  /** World rect of the element carrying `data-particle-anchor="<name>"`, or null if absent. */
  anchor(name: string): WorldRect | null;
  /** Deterministic PRNG in [0, 1), reseeded for every layout call. */
  random(): number;
}

export interface FrameContext {
  /** Seconds since the engine started (frozen when reduced motion is on). */
  readonly time: number;
  /** Seconds since the previous frame, clamped to [0, 1/20]. 0 under reduced motion. */
  readonly dt: number;
  /** Seconds since this formation became the destination (transition start) or was shown instantly. */
  readonly age: number;
  /** 0..1 progress of the transition into this formation; 1 once it is settled. */
  readonly arrival: number;
  readonly reducedMotion: boolean;
  readonly viewport: Viewport;
  /** UI state published by the section's DOM through `setFormationState(section, patch)`. */
  readonly state: Readonly<Record<string, unknown>>;
}

/** Pointer input in world coordinates, forwarded only while the formation is settled and visible. */
export interface FormationPointer {
  down(x: number, y: number, time: number): void;
  move(x: number, y: number, time: number): void;
  up(x: number, y: number, time: number): void;
  cancel(): void;
}

export interface Formation {
  /** Section id this formation belongs to. */
  readonly id: string;
  /**
   * Called before the first update and after every resize. Compute static targets here.
   * `out` belongs to this formation and persists between frames.
   */
  layout(ctx: LayoutContext, out: ParticleBuffers): void;
  /**
   * Called every frame while the formation is shown or is the destination of a transition.
   * Write the particles' current targets into `out`. Return `false` when nothing changed
   * (lets the engine skip the GPU upload); return nothing/true otherwise.
   */
  update(frame: FrameContext, out: ParticleBuffers): boolean | void;
  /** Present only on interactive formations (the landing ocean). */
  readonly pointer?: FormationPointer;
  dispose?(): void;
}

export type FormationFactory = () => Formation;
