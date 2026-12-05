// WCAG contrast check for every text/background pair used by app/globals.css (all states).
// Text pairs need ≥ 4.5:1 (AA); focus rings / UI indicators need ≥ 3:1.
const C = {
  bg: '#0b0f0e',
  bgRaised: '#121a18',
  bgRaised2: '#18221f',
  cardCurrent: '#12302a',
  cardCurrentHover: '#173a33',
  cardPast: '#161c1b',
  cardPastHover: '#1c2422',
  text: '#eef3f1',
  muted: '#9db0aa',
  mallard900: '#0c2a25',
  mallard800: '#123f37',
  mallard700: '#1f5a4e',
  pearl: '#8ccbb8',
  pearlLight: '#b9e3d6',
  crest: '#d9a24e',
  crestDeep: '#c98a3b',
  onAccent: '#0b0f0e',
};

const PAIRS = [
  // [label, foreground, background, minimum]
  ['body text', 'text', 'bg', 4.5],
  ['muted text', 'muted', 'bg', 4.5],
  ['eyebrow / current nav', 'crest', 'bg', 4.5],
  ['label', 'pearl', 'bg', 4.5],
  ['nav link hover', 'text', 'bg', 4.5],
  ['chip', 'pearlLight', 'mallard800', 4.5],
  ['lang default', 'pearlLight', 'mallard800', 4.5],
  ['lang hover', 'text', 'mallard700', 4.5],
  ['lang active', 'pearlLight', 'mallard900', 4.5],
  ['cv default', 'onAccent', 'crest', 4.5],
  ['cv hover', 'onAccent', 'pearlLight', 4.5],
  ['cv active', 'onAccent', 'crestDeep', 4.5],
  ['menu button', 'pearlLight', 'mallard800', 4.5],
  ['menu button hover/open', 'text', 'mallard700', 4.5],
  ['menu sheet link', 'text', 'bgRaised', 4.5],
  ['menu sheet link hover', 'text', 'bgRaised2', 4.5],
  ['menu sheet current', 'crest', 'bgRaised', 4.5],
  ['menu sheet current hover', 'crest', 'bgRaised2', 4.5],
  ['card title (past)', 'text', 'cardPast', 4.5],
  ['card title (past hover)', 'text', 'cardPastHover', 4.5],
  ['card period (past)', 'muted', 'cardPast', 4.5],
  ['card period (past hover)', 'muted', 'cardPastHover', 4.5],
  ['card title (current)', 'text', 'cardCurrent', 4.5],
  ['card title (current hover)', 'text', 'cardCurrentHover', 4.5],
  ['card period (current)', 'crest', 'cardCurrent', 4.5],
  ['card period (current hover)', 'crest', 'cardCurrentHover', 4.5],
  ['card role (past)', 'pearlLight', 'cardPast', 4.5],
  ['card role (current)', 'pearlLight', 'cardCurrent', 4.5],
  ['card prose (current)', 'muted', 'cardCurrent', 4.5],
  ['card prose (past)', 'muted', 'cardPast', 4.5],
  ['card prose (past hover)', 'muted', 'cardPastHover', 4.5],
  ['card chip', 'pearlLight', 'mallard800', 4.5],
  ['skill tab', 'muted', 'bgRaised2', 4.5],
  ['skill tab hover', 'text', 'mallard800', 4.5],
  ['skill tab selected', 'onAccent', 'crest', 4.5],
  ['contact label (on scrim ≈ bg)', 'pearl', 'bg', 4.5],
  ['contact value / lede (on scrim ≈ bg)', 'text', 'bg', 4.5],
  ['contact footer (on scrim ≈ bg)', 'muted', 'bg', 4.5],
  ['contact link hover label', 'pearl', 'mallard800', 4.5],
  ['contact link hover value', 'text', 'mallard800', 4.5],
  ['contact link hover arrow', 'crest', 'mallard800', 3],
  ['contact link active label', 'pearl', 'mallard900', 4.5],
  ['contact link active value', 'text', 'mallard900', 4.5],
  ['menu sheet number', 'muted', 'bgRaised', 4.5],
  ['menu sheet number hover', 'muted', 'bgRaised2', 4.5],
  ['menu sheet pressed', 'text', 'mallard800', 4.5],
  ['focus ring on bg', 'crest', 'bg', 3],
  ['focus ring on raised', 'crest', 'bgRaised', 3],
];

const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const lum = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => lin(v / 255));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

let failed = 0;
for (const [label, fg, bg, min] of PAIRS) {
  const r = ratio(C[fg], C[bg]);
  const ok = r >= min;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${r.toFixed(2).padStart(5)}:1  (min ${min})  ${label}: ${fg} on ${bg}`);
}
if (failed) {
  console.error(`\n${failed} pair(s) below WCAG AA.`);
  process.exit(1);
}
console.log('\nAll pairs meet WCAG AA.');
