import { hex } from './util';

/** Particle colours (sRGB). Mirrors the CSS tokens in app/globals.css. */
export const PALETTE = {
  bg: hex('#0b0f0e'),
  mallardAbyss: hex('#0c2a25'),
  mallardDeep: hex('#123f37'),
  mallard: hex('#1f5a4e'),
  mallardLight: hex('#2f7a69'),
  shallow: hex('#4f9fa0'),
  sky: hex('#7cc0c6'),
  pearl: hex('#8ccbb8'),
  pearlLight: hex('#b9e3d6'),
  pearlSky: hex('#a9d6e4'),
  foam: hex('#e6f2ee'),
  crest: hex('#d9a24e'),
  crestDeep: hex('#c98a3b'),
  copper: hex('#c4703a'),
} as const;
