// Converts the owner's ASCII portrait into the density map used by the About formation.
// Usage: node scripts/portrait-map.mjs [--src <ascii.txt>]
// Output: lib/particles/formations/portrait/portrait.json
//   rows[r][c]: ' ' outside the head, '.' inside the head silhouette without ink, '1'..'9' ink level (bright skin).
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const argv = process.argv.slice(2);
const srcArg = argv.indexOf('--src');
const src = srcArg >= 0 ? argv[srcArg + 1] : join('..', 'Personal Portfolio Website', 'ocean-portfolio-v1', 'me-ascii-art.txt');
const out = join('lib', 'particles', 'formations', 'portrait', 'portrait.json');

/** Character "ink" (how lit the skin is in the source photo) → level 0..9. */
const LEVEL = { ' ': 0, '-': 2, '+': 4, '1': 6, '2': 8, '7': 9, '3': 9 };
/** Height / width of one character cell of the source art (terminal glyph proportions). */
const CELL_ASPECT = 1.8;

const lines = readFileSync(src, 'utf8').split(/\r?\n/).map((l) => l.replace(/\s+$/, ''));
const used = lines.map((l, i) => (l.trim() ? i : -1)).filter((i) => i >= 0);
const r0 = used[0];
const r1 = used[used.length - 1];
let c0 = Infinity;
let c1 = -Infinity;
for (let r = r0; r <= r1; r++) {
  const l = lines[r];
  for (let c = 0; c < l.length; c++) {
    if (l[c] === ' ') continue;
    if (!(l[c] in LEVEL)) throw new Error(`Unexpected character "${l[c]}" at ${r + 1}:${c + 1}`);
    c0 = Math.min(c0, c);
    c1 = Math.max(c1, c);
  }
}
const rows = r1 - r0 + 1;
const cols = c1 - c0 + 1;
const level = new Uint8Array(rows * cols);
for (let r = 0; r < rows; r++) {
  const l = lines[r0 + r];
  for (let c = 0; c < cols; c++) level[r * cols + c] = LEVEL[l[c0 + c] ?? ' '] ?? 0;
}

const at = (a, r, c) => (r < 0 || c < 0 || r >= rows || c >= cols ? 0 : a[r * cols + c]);

// Clean: drop isolated specks (no inked neighbour in the 3×3 block).
const clean = level.slice();
for (let r = 0; r < rows; r++) {
  for (let c = 0; c < cols; c++) {
    if (!level[r * cols + c]) continue;
    let n = 0;
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) if ((dr || dc) && at(level, r + dr, c + dc)) n++;
    if (!n) clean[r * cols + c] = 0;
  }
}
// Drop disconnected ink islands: stray marks in the source art that sit outside the head.
const group = new Uint8Array(rows * cols);
for (let r = 0; r < rows; r++) {
  for (let c = 0; c < cols; c++) {
    const start = r * cols + c;
    if (!clean[start] || group[start]) continue;
    const comp = [start];
    group[start] = 1;
    for (let i = 0; i < comp.length; i++) {
      const k = comp[i];
      const rr = (k / cols) | 0;
      const cc = k % cols;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const nr = rr + dr;
          const nc = cc + dc;
          if (nr < 0 || nc < 0 || nr >= rows || nc >= cols) continue;
          const nk = nr * cols + nc;
          if (clean[nk] && !group[nk]) {
            group[nk] = 1;
            comp.push(nk);
          }
        }
      }
    }
    if (comp.length < 12) for (const k of comp) clean[k] = 0;
  }
}

// Head silhouette: morphological closing of the ink (elliptical element, round in screen space), then hole fill.
const RC = 5; // radius in columns
const RR = Math.round(RC / CELL_ASPECT);
const morph = (a, grow) => {
  const o = new Uint8Array(rows * cols);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      let hit = !grow;
      for (let dr = -RR; dr <= RR && hit !== grow; dr++) {
        for (let dc = -RC; dc <= RC; dc++) {
          if ((dr / RR) ** 2 + (dc / RC) ** 2 > 1) continue;
          const rr = r + dr;
          const cc = c + dc;
          const v = rr < 0 || cc < 0 || rr >= rows || cc >= cols ? 0 : a[rr * cols + cc];
          if (grow ? v : !v) {
            hit = grow;
            break;
          }
        }
      }
      o[r * cols + c] = hit ? 1 : 0;
    }
  }
  return o;
};
const inked = clean.map((v) => (v ? 1 : 0));
const closed = morph(morph(inked, true), false);
// Flood the outside from the border; whatever it cannot reach is inside the head.
const outside = new Uint8Array(rows * cols);
const stack = [];
for (let r = 0; r < rows; r++) stack.push([r, 0], [r, cols - 1]);
for (let c = 0; c < cols; c++) stack.push([0, c], [rows - 1, c]);
while (stack.length) {
  const [r, c] = stack.pop();
  if (r < 0 || c < 0 || r >= rows || c >= cols) continue;
  const k = r * cols + c;
  if (outside[k] || closed[k]) continue;
  outside[k] = 1;
  stack.push([r + 1, c], [r - 1, c], [r, c + 1], [r, c - 1]);
}

const map = [];
for (let r = 0; r < rows; r++) {
  let s = '';
  for (let c = 0; c < cols; c++) {
    const k = r * cols + c;
    s += clean[k] ? String(clean[k]) : outside[k] ? ' ' : '.';
  }
  map.push(s);
}
writeFileSync(out, `${JSON.stringify({ cellAspect: CELL_ASPECT, cols, rows: map }, null, 2)}\n`);
console.log(`Wrote ${out} (${cols}×${rows}).`);
