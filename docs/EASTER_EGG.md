# Easter egg — the owl whirlpool

Not mentioned anywhere in the UI. Lives in `lib/particles/formations/ocean/whirlpool.ts` (trigger, timing, owl mask)
and is rendered by `ocean.ts`.

**Trigger** (landing ocean only, motion enabled): in a single drag (mouse or touch), draw a closed loop:

- the path must come back within `max(22 px, 3.5 % of min(width, ocean height))` of an earlier point of the same drag,
- the enclosed area must be ≥ `max(24 000 px², 4.5 % of the ocean area)`,
- the loop must be roundish: `4π·area / perimeter² ≥ 0.42` (circles ≈ 1, squares ≈ 0.79; slivers and figure-eights fail),
- at most once per ~15 s (6.4 s effect + 9 s cooldown).

**Effect** (6.4 s):

1. 0–1.1 s: the water inside the loop spins up into a vortex (differential rotation, inward pull, a darker sunken core).
2. ~1.4–2.3 s: the swirl slows and the digits passing through an **owl** mask centred on the loop light up, so the
   swirling digits form a front-facing owl silhouette (mask side = 2.4 × the loop radius). Digits outside it dim.
   - body: mallard digits; folded wings: darker mallard; pale facial disc and chest: pearl;
   - **two big round eyes in golden crest** (their digits become `0`s), with pupils left as gaps (negative space);
   - ear tufts, a small copper beak and feet.
3. ~2.3–4.0 s: the owl holds while digits keep streaming through it.
4. 4.0–4.8 s: the owl fades; from 4.2 s the vortex lets go, unwinds and throws the digits outward. At 4.4 s it
   emits a strong ring wave plus foam, which disperse into the ocean.

The owl is drawn procedurally (canvas, 160×160 class mask: body, wing, face, eye, pupil, beak) the first time it is needed.

# Planned — Witcher medallion (not implemented)

English only. Place a very small wolf-medallion icon next to "I can take care of your monsters." in
`content/en/about.md` (rendered by `components/sections/About.tsx`). Draw an original SVG (the official art is
CD Projekt's) in the site's palette; no tooltip or label beyond an `aria-hidden` icon.
