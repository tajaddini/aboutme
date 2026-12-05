import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter } from 'three';

/** Glyphs in the atlas, in index order. Index i draws GLYPHS[i]; 0..9 are the digits. Append to extend. */
export const GLYPHS = '0123456789';
export const ATLAS_COLUMNS = 8;
export const ATLAS_ROWS = Math.ceil(GLYPHS.length / ATLAS_COLUMNS);

const FONT_FAMILY = '"JetBrains Mono Variable", "JetBrains Mono", ui-monospace, monospace';
const CELL = 96;

/** Waits for the mono font, then rasterises every glyph (white on transparent) into one texture. */
export async function createGlyphAtlas(): Promise<CanvasTexture> {
  const font = `600 ${Math.round(CELL * 0.8)}px ${FONT_FAMILY}`;
  try {
    await document.fonts.load(font, GLYPHS);
  } catch {
    // Font loading failures fall back to the system monospace; the atlas still renders.
  }
  const canvas = document.createElement('canvas');
  canvas.width = CELL * ATLAS_COLUMNS;
  canvas.height = CELL * ATLAS_ROWS;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  // Vertically centre on the digits' ink box rather than the font's em box.
  const m = ctx.measureText('0');
  const baseline = CELL / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
  for (let i = 0; i < GLYPHS.length; i++) {
    const cx = (i % ATLAS_COLUMNS) * CELL + CELL / 2;
    const top = Math.floor(i / ATLAS_COLUMNS) * CELL;
    ctx.fillText(GLYPHS[i], cx, top + baseline);
  }
  const texture = new CanvasTexture(canvas);
  texture.generateMipmaps = true;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}
