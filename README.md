# Tajaddini — portfolio

**Live:** https://tajaddini.github.io/aboutme/ (Persian: https://tajaddini.github.io/aboutme/fa/)

Bilingual (EN `/`, FA `/fa/`) static Next.js site with a three.js digit-particle ocean. Architecture:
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
