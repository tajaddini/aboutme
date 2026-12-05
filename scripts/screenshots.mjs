// Serves out/ (optionally under a base path) and captures every section at several viewports.
// Usage: node scripts/screenshots.mjs [--base /aboutme] [--lang en|fa] [--out screenshots] [--funnel]
//                                     [--upto <section>] [--viewports 1920x1080,390x844] [--interact]
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { chromium } from '@playwright/test';

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, all) => {
    if (a.startsWith('--')) acc.push([a.slice(2), all[i + 1]?.startsWith('--') || all[i + 1] === undefined ? 'true' : all[i + 1]]);
    return acc;
  }, []),
);
const base = args.base ?? '';
const lang = args.lang ?? 'en';
const outDir = args.out ?? 'screenshots';
const root = join(process.cwd(), 'out');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.pdf': 'application/pdf', '.txt': 'text/plain', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };

const server = createServer((req, res) => {
  let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (base && !path.startsWith(base)) return res.writeHead(404).end();
  path = path.slice(base.length) || '/';
  let file = normalize(join(root, path));
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!file.startsWith(root) || !existsSync(file)) return res.writeHead(404).end('not found');
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, r));
const origin = `http://127.0.0.1:${server.address().port}${base}${lang === 'fa' ? '/fa/' : '/'}`;

const VIEWPORTS = [
  { name: '1920x1080', width: 1920, height: 1080 },
  { name: '1366x768', width: 1366, height: 768 },
  { name: '390x844', width: 390, height: 844, mobile: true },
];
const ALL_SECTIONS = ['landing', 'about', 'work', 'skills', 'contact'];
const SECTIONS = ALL_SECTIONS.slice(0, args.upto ? ALL_SECTIONS.indexOf(args.upto) + 1 : ALL_SECTIONS.length);
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errors = [];
for (const vp of VIEWPORTS.filter((v) => !args.viewports || args.viewports.split(',').includes(v.name))) {
  const page = await browser.newPage({
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: vp.mobile ? 2 : 1,
    hasTouch: !!vp.mobile,
    isMobile: !!vp.mobile,
  });
  page.on('pageerror', (e) => errors.push(`${vp.name}: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`${vp.name}: ${m.text()}`));
  await page.goto(origin, { waitUntil: 'networkidle' });
  await page.waitForSelector('.stage[data-ready="true"]', { timeout: 30000 });
  await page.waitForTimeout(2500);
  if (args.interact) {
    // Ripples + a jet-ski drag across the ocean, captured while the water still moves.
    const { width: w, height: h } = vp;
    for (const [fx, fy] of [[0.25, 0.3], [0.32, 0.42], [0.7, 0.25]]) await page.mouse.click(w * fx, h * fy);
    await page.mouse.move(w * 0.12, h * 0.55);
    await page.mouse.down();
    for (let k = 1; k <= 40; k++) {
      await page.mouse.move(w * (0.12 + k * 0.018), h * (0.55 - Math.sin(k / 12) * 0.2));
      await page.waitForTimeout(16);
    }
    await page.mouse.up();
    await page.waitForTimeout(350);
    await page.screenshot({ path: join(outDir, `${lang}-${vp.name}-landing-interact.png`) });
    await page.waitForTimeout(3000);
  }
  for (let i = 0; i < SECTIONS.length; i++) {
    if (i > 0) {
      await page.keyboard.press('ArrowDown');
      if (args.funnel && vp.name === '1920x1080') {
        for (const at of [700, 1400, 2000]) {
          await page.waitForTimeout(at - (at === 700 ? 0 : at === 1400 ? 700 : 1400));
          await page.screenshot({ path: join(outDir, `${lang}-${vp.name}-${SECTIONS[i]}-funnel-${at}.png`) });
        }
        await page.waitForTimeout(1600);
      } else {
        await page.waitForTimeout(3600);
      }
    }
    await page.screenshot({ path: join(outDir, `${lang}-${vp.name}-${SECTIONS[i]}.png`) });
  }
  await page.close();
}
await browser.close();
server.close();
console.log(errors.length ? `Errors:\n${errors.join('\n')}` : 'No page errors.');
console.log(`Screenshots in ${outDir}/`);
