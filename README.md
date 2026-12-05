# Tajaddini — portfolio

**Live:** https://tajaddini.github.io/aboutme/ (Persian: https://tajaddini.github.io/aboutme/fa/)

A bilingual (English `/`, Persian RTL `/fa/`) personal site where everything you see is made of digits. One
field of numerals forms an ocean, then pours into a portrait, a laptop, skill icons and back into the sea as
you move through the page.

## How it works

**One page, five scenes.** The site is a single page split into full-screen sections: landing ocean, about,
work, skills and contact. A scroll, swipe or key press moves exactly one section, and the site plays the
transition through to the end. The URL hash follows along (`#about`, `#work`, …). Small nudges are ignored, so
the page never changes section by accident.

**One cloud of particles.** A single three.js point cloud of 5–20k digit glyphs (fewer on phones) is drawn in
one GPU call. Each section owns a *formation* that says where every particle should be and what it looks like:

- **Landing:** an ocean seen from above. Waves travel towards the shore, the water shoals, and the digits fade
  into the sand. Click to make ripples. Drag to steer a boat and leave a wake that keeps drifting after you let go.
- **About:** a portrait of the owner drawn in digits, with brighter skin shown as denser and heavier numerals.
- **Work:** a 3D point-cloud laptop that opens, lights up and scrolls code, next to a deck of project cards.
- **Skills:** an icon for each skill, picked with a 3D die.
- **Contact:** a calm closing sea.

**Transitions carry meaning.** The particles are never swapped out; they travel. Going down, they swirl into a
funnel that drips onto the next scene. Going up, they gather into one river of digits that flows into the
section above. Arriving at the contact section, the scene collapses into a drop that hits the water and sends
out ring waves.

**Text sits on top.** Readable content is ordinary HTML laid over the canvas. Invisible anchor elements in that
HTML tell the particles where to draw, so the art and the text stay aligned at every screen size and in both
reading directions.

**Content is plain markdown.** Every word lives in `content/en` and `content/fa`. The files are checked when the
site is built: a missing field, a file that exists in only one language, or a broken link between cards stops
the build instead of shipping a broken page.

## Tech stack

- **Next.js (App Router), TypeScript, React:** static export only, with no server. Each language is its own
  root layout.
- **three.js:** one `Points` mesh with a custom shader that reads digits from a glyph atlas made at runtime. All
  particle motion is plain TypeScript working on typed arrays each frame.
- **gray-matter, zod, unified/remark:** markdown with frontmatter, schema-checked and turned into HTML at
  build time.
- **CSS modules + design tokens:** dark palette, WCAG AA contrast checked by `npm run check:contrast`. Fonts
  are self-hosted (Vazirmatn, JetBrains Mono).
- **GitHub Actions → GitHub Pages:** every push to `main` type-checks, builds and publishes the site.

Code-level details (the formation API, the section controller, the transitions):
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Develop

```bash
npm install
npm run dev          # http://localhost:3000
```

## Build

```bash
npm run build                              # static site in out/, served from the domain root
PAGES_BASE_PATH=/aboutme npm run build     # same, for https://<user>.github.io/aboutme/
npx serve out                              # preview a root build (any static server works)
```

Checks: `npm run typecheck`, `npm run check:contrast` (WCAG AA of every colour pair),
`node scripts/screenshots.mjs [--base /aboutme] [--lang fa]` (Playwright captures of every section).

## Edit content

All text lives in `content/en/` and `content/fa/` (markdown + frontmatter, validated at build). See
[content/README.md](content/README.md). The CV download button (Persian site only) links to the PDF in `public/cv/` (preferring `*-fa.pdf`) and
disappears when there is none.

## Deploy

`.github/workflows/pages.yml` type-checks and builds every push and pull request. Pushes to `main` (and manual
runs from `main`) deploy the static export to GitHub Pages under the repository base path (`/aboutme`).
Repository setting required once: **Settings → Pages → Source: GitHub Actions**.
The canonical origin is `https://tajaddini.github.io`; update `components/RootDocument.tsx` if the deployment
uses a different origin or custom domain.
