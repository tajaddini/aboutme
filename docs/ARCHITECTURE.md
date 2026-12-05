# Architecture

Static Next.js (App Router, `output: 'export'`) site. One page per language (`/` EN, `/fa/` FA RTL); every
"section" lives on that page as a full-viewport layer. A single three.js `Points` draw call renders all digit
particles; each section owns a **formation** that tells the particles where to be.

## File map

```
app/
  globals.css               design tokens (palette, type scale, spacing, motion) + all section/header styles
  (en)/layout.tsx, page.tsx  EN root layout (<html lang="en" dir="ltr">) + page
  (fa)/layout.tsx, fa/page.tsx  FA root layout (<html lang="fa" dir="rtl">) + page
components/
  RootDocument.tsx          shared <html>, fonts, metadata/viewport
  Site.tsx                  client root: boots the section controller + input, renders stage, header, sections
  ParticleStage.tsx         creates the ParticleEngine, wires controller → engine
  Header.tsx                brand (surname morph), section nav/progress, language toggle, CV, mobile menu
  useSection.ts             React hook over the section controller
  sections/Section.tsx      full-viewport layer with data-state (idle | entering | active | leaving)
  sections/{Landing,About,Work,Skills,Contact}.tsx   DOM shells (particle anchors + markdown content)
lib/
  content/                  build-time markdown loader (gray-matter + zod + unified/remark)
    schema.ts  load.ts  markdown.ts  types.ts
  sections/
    sections.ts             SECTION_IDS, SECTION_TRANSITION_MS, hash helpers
    controller.ts           SectionController (state, progress, go/next/prev, DOM sync)
    input.ts                wheel / touch / keys / hash / in-page anchor navigation
  particles/
    engine.ts               ParticleEngine: renderer, camera, loop, resize, visibility, pointer forwarding
    types.ts                Formation API (read this first)
    atlas.ts                glyph atlas (JetBrains Mono, canvas-generated after font load)
    material.ts             digit ShaderMaterial (atlas lookup, per-particle colour/alpha/size/glyph)
    funnel.ts               the funnel transition (downward), artBounds/cdfRank helpers, SectionTransition
    stream.ts               river-stream transition (upward)
    ripple.ts               splash + ring-wave transition into the closing ocean (contact)
    state.ts                setFormationState / getFormationState (DOM → formation channel)
    palette.ts  util.ts     colours (mirror of CSS tokens), buffers, PRNG, easing
    formations/
      index.ts              FORMATIONS: one factory per section, in SECTION_IDS order
      ocean/ocean.ts        OceanFormation (landing ocean with shore; calm contact ocean)
      ocean/field.ts        analytic ripple rings, Kelvin wake, foam trail
      ocean/whirlpool.ts    easter egg: owl whirlpool (see EASTER_EGG.md)
      shape.ts              fillShape() helper for 2D target shapes
      about.ts  work.ts  skills.ts   TEMPORARY hand-off formations (replace these)
  paths.ts                  BASE_PATH / withBase() for asset URLs
  i18n.ts                   aria labels for icon-only controls
scripts/
  screenshots.mjs           serves out/ (optionally under --base) and captures every section with Playwright
  check-contrast.mjs        WCAG AA check of every text/background pair (all states)
```

## Section controller

`lib/sections/controller.ts` exports the singleton `sectionController`.

| Member | Meaning |
| --- | --- |
| `getState(): SectionState` | `{ index, from, transitioning, start, duration, serial }`. During a transition `index` is the destination, `from` the section being left. `serial` increments on every change. |
| `progress(now?)` | 0..1 progress of the running transition (1 when idle). |
| `go(i)`, `next()`, `prev()` | Start a transition (instant when reduced motion is on). Ignored if `i` is already the destination. |
| `subscribe(fn)` | Called on start and end of every transition. |

DOM sync: `<html data-section data-from data-transitioning>` and CSS custom property `--tp` (0..1, updated each frame
during a transition). The URL hash is replaced (`#about`, …; landing has none) when a transition finishes.

Sections use `data-state` (`components/sections/Section.tsx`): `leaving` fades out early, `entering` fades in at
~70 % of `--dur-section` (= `SECTION_TRANSITION_MS`, 2600 ms), children with `data-reveal` stagger in by `--reveal-i`.

Input (`lib/sections/input.ts`): one wheel *gesture* (events without a 160 ms pause, incl. trackpad inertia) must accumulate ≥ 120 px (line/page deltas scaled; the sum is forgotten after 450 ms idle) and then moves at
most one section. Elements with `data-scroll-region` scroll natively first; a gesture that scrolled one never advances
the section. Touch swipes ≥ max(90 px, 12 % of the viewport height) advance; inside `data-gesture-owner` (the landing ocean) only quick flicks
(< 320 ms) do, so drags stay jet-ski wakes. Keys: ↓/PageDown/Space, ↑/PageUp/Shift+Space, Home, End.
`<a href="#work">` anywhere navigates through the controller.

## Particle engine

- One `WebGLRenderer`, one `THREE.Points` (one draw call), one `ShaderMaterial`.
- Particle count N is fixed at start: desktop `clamp(area/112, 12k, 20k)`, mobile `clamp(area/46, 5k, 8k)`,
  ×0.8 when `hardwareConcurrency ≤ 4`. DPR clamped to 2. Loop stops while the tab is hidden.
- Each formation owns its own `ParticleBuffers`; the engine copies the active one to the GPU attributes (skipped when
  `update` returns `false`). During a transition, `FunnelTransition` blends a snapshot of what was on screen into the
  destination formation's (live) buffers.
- Reduced motion: no funnel (instant swap), frozen time, no interaction, frames only rendered on change.

### World space

Origin at the viewport centre, **+x right, +y up**, +z towards the viewer. **1 unit = 1 CSS px on the z = 0
plane** (a 30° perspective camera is fitted to that plane), so 2D layouts can be done in pixels, and 3D shapes get
real perspective (sizes scale by `focal / depth`).

## Formation API (`lib/particles/types.ts`)

```ts
interface Formation {
  readonly id: string;                                   // section id ('about', 'work', …)
  layout(ctx: LayoutContext, out: ParticleBuffers): void; // first time + every resize
  update(frame: FrameContext, out: ParticleBuffers): boolean | void; // every shown frame
  readonly pointer?: FormationPointer;                   // landing only (interaction is landing-only by brief)
  dispose?(): void;
}
```

**`ParticleBuffers`** (all length N, vec3 arrays at `3*i`; `out` belongs to the formation and persists between frames,
so write only what changes):

| Field | Meaning |
| --- | --- |
| `position` | xyz world units |
| `color` | sRGB 0..1, written to the screen unconverted (use `PALETTE` from `palette.ts`) |
| `alpha` | 0..1; `< 0.004` is culled in the vertex shader (use 0 to hide spare particles) |
| `size` | glyph cell edge in CSS px at z = 0; a digit is ~60 % of the cell tall. ~1.3× the spacing reads well |
| `glyph` | index into `GLYPHS` (`atlas.ts`): 0..9 are the digits "0".."9". Append to `GLYPHS` to add glyphs |

**`LayoutContext`**: `count` (N), `viewport` (`width`, `height`, `dpr`, `mobile`), `dir` ('ltr' | 'rtl'),
`random()` (deterministic PRNG, reseeded per layout), and `anchor(name)` → `WorldRect | null`
(`left right top bottom width height cx cy`, world coords) of the DOM element `[data-particle-anchor="name"]`.
Anchors of hidden sections still measure (they use `visibility`, not `display:none`). Place the art via anchors so DOM
layout and particles stay aligned at every breakpoint.

**`FrameContext`**: `time` (s since start), `dt` (s, ≤ 1/20, 0 under reduced motion), `age` (s since this formation
became the destination or was shown), `arrival` (0..1 progress of the transition into it; 1 once settled),
`reducedMotion`, `viewport`, `state` (see below).

Rules:
- Use **all N particles**: visible ones form the shape; spare ones get alpha 0 and sit *inside* the shape (keeps the
  funnel assembly compact). `formations/shape.ts → fillShape(ctx, out, { rect, inside(u,v), color, alpha, density })`
  does this for 2D shapes.
- Static formations: compute everything in `layout`, `update` returns `false`.
- Animated formations (laptop lid, blinking cursor, ocean): write in `update`; use `age`/`arrival` to choreograph
  (e.g. the laptop can stay a closed slab until `arrival === 1`, then open the lid over the next second, then turn
  the screen on). `update` is called during the incoming transition, so targets may move while particles fly in.
- The funnel assembles **bottom-up by target y** at transition start, so it works for any shape; nothing to do.
- Per-frame work is CPU JavaScript over typed arrays: avoid allocation in `update`.

**UI → formation state**: the section's DOM calls `setFormationState('skills', { selected: 'data' })`
(`lib/particles/state.ts`); the formation reads `frame.state.selected` on the next frame. Plain data only. The
Skills shell already publishes `{ selected: SkillId }`.

**Registering**: `formations/index.ts` exports `FORMATIONS`, one factory per `SECTION_IDS` entry. Replace the factory
for your section; keep the file per section.

### Hand-off points (replace the temporary formations)

| Section | Anchor(s) in DOM shell | Temporary formation | To build |
| --- | --- | --- | --- |
| about | `about-portrait` | `formations/about.ts` (oval) | 2D ASCII portrait from `Personal Portfolio Website/ocean-portfolio-v1/me-ascii-art.txt`: brightness → density/alpha/digit |
| work | `work-laptop` | `formations/work.ts` (closed-laptop slab) | 3D point-cloud laptop: slab → perspective laptop, lid opens, screen turns on (mallard body, crest screen) |
| skills | `skills-icon` | `formations/skills.ts` (ring) | per-skill icons driven by `frame.state.selected`; the die is a DOM/3D concern of the Skills section |
| contact | `contact-content` (quiet zone) | `OceanFormation` calm variant (final) | — |

## Section transitions

`engine.transitionTo` picks one by direction: going up → `StreamTransition`; going down into the last section
(contact) → `RippleTransition`; any other downward move → `FunnelTransition`.

**Stream** (`stream.ts`): particles leave the current art (nearest the source first), join one river of digits (cubic
Bézier from the bottom of the screen to the destination art's centre, travelling meander, lane spread) and fan out
from its mouth to their targets.

**Ripple** (`ripple.ts`): the art collapses into a drop at its centre (0–0.3 D), a ring front expands from it
(0.3–0.8 D) carrying each particle until it reaches its target, where it bobs in a damped oscillation.

### Funnel (`funnel.ts`)

Phases as fractions of the duration D: gather (stagger ≤ 0.11 D by distance, 0.30 D long) into a 3D vortex funnel
centred over the destination art (`artBounds`: alpha-weighted centre; the neck sits just above the art's top); orbit down while it drains (0.24–0.66 D), angular speed rising towards the neck; exit
clustered into drops (24 desktop / 16 mobile) that fall from the neck (0.07 D); burst out and fly along curved paths
to the targets (0.25 D). Exit order = empirical CDF of target y → bottom-up assembly. Funnel tint runs mallard → pearl
→ crest at the neck; drops are crest gold.

## Landing ocean (`formations/ocean/`)

Jittered digit grid drifting with a current (wrapping off-screen), eddy displacement, five directional
Gerstner-style waves travelling towards the shore. Near the shore (the bottom edge of the `ocean` anchor) waves
shoal (closed-form phase warp: shorter, steeper) and refract parallel to the beach. The waterline swashes per 192 shore
bins; digits lighten as the water shoals, then dissolve over ~20 % of the ocean height (alpha, size and a per-digit
threshold) before it, so the shore is pure negative space, never a foam line. Depth LUT: deep mallard → lighter,
sky-leaning shallow mallard; crests are pearlescent. Digit pitch has a floor (≈10.5–14 px desktop, 9 px phones), so
fewer particles than the engine budget are shown. Interaction field (`field.ts`): analytic click ripples (a front plus
~4 decaying crests; any number superpose), explicit Kelvin-angle wake arms from the drag trail, diffusing foam for the
turbulent centre trail (lasts seconds).

## Content

`lib/content/load.ts` reads `content/{en,fa}` at build time, validates with zod (`schema.ts`) and fails the build on
any invalid or unmirrored file. See `content/README.md` for the editing guide.

## Base path

`next.config.mjs` reads `PAGES_BASE_PATH` (e.g. `/aboutme`) into `basePath` and `NEXT_PUBLIC_BASE_PATH`; use
`withBase()` from `lib/paths.ts` for any hand-written asset URL (Next handles its own assets).
