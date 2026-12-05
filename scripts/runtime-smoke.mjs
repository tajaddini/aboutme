import { chromium, firefox } from '@playwright/test';
import assert from 'node:assert/strict';

const base = process.env.TEST_URL || 'http://127.0.0.1:3000';
for (const browserType of [chromium, firefox]) {
  const browser = await browserType.launch({ headless: true });
  try {
    const page = await browser.newPage({ reducedMotion: 'reduce' });
    await page.goto(`${base}/fa/#skills`);
    await page.waitForSelector('html[data-section="skills"]');
    assert.equal(await page.locator('html').getAttribute('dir'), 'rtl');
    assert.equal(await page.evaluate(() => scrollY), 0, 'direct hash should not scroll the document');
    await page.locator('[role=tab]').nth(2).click();
    const selected = await page.locator('[role=tab][aria-selected=true]').getAttribute('id');
    const language = page.locator('a[hreflang=en]');
    await language.focus();
    await page.keyboard.press('Enter');
    await page.waitForURL(/\/#skills|\/\?.*#skills/);
    await page.waitForSelector('html[data-section="skills"]');
    assert.equal(await page.locator('[role=tab][aria-selected=true]').getAttribute('id'), selected);
    await page.waitForFunction(() => document.activeElement?.getAttribute('hreflang') === 'fa', null, { timeout: 3000 });
    assert.equal(await page.evaluate(() => document.activeElement?.matches(':focus-visible')), true, 'keyboard language focus ring');
    await page.goto(`${base}/#work`);
    await page.waitForSelector('html[data-section="work"]');
    const buttons = page.locator('#work [role=group] button');
    assert.equal(await buttons.count(), 12);
    await buttons.nth(3).focus();
    await page.keyboard.press('Enter');
    assert.equal(await buttons.nth(3).getAttribute('aria-expanded'), 'true');
    assert.equal(await buttons.nth(3).evaluate((el) => el === document.activeElement), true);
    await page.goto(`${base}/?project=data-mentoring#projects`);
    await page.waitForSelector('html[data-section="work"]');
    await page.waitForSelector('#work-card-quera-mentor');
    await page.goto(`${base}/`);
    await page.waitForSelector('html[data-section="landing"]');
    await page.mouse.wheel(0, 120);
    await page.waitForSelector('html[data-section="about"]');
    await page.goBack();
    await page.waitForSelector('html[data-section="landing"]');
    await page.goForward();
    await page.waitForSelector('html[data-section="about"]');
    const nojs = await browser.newPage({ javaScriptEnabled: false });
    await nojs.goto(`${base}/`);
    assert.equal(await nojs.locator('#work article').count(), 12);
    assert.equal(await nojs.locator('#skills article').count(), 6);
    await nojs.locator('a[href="#about"]').first().click();
    assert.equal(await nojs.evaluate(() => location.hash), '#about');
    await nojs.close();
    const mobile = await browser.newPage({ viewport: { width: 320, height: 568 }, reducedMotion: 'reduce', isMobile: browserType.name() === 'chromium', hasTouch: true });
    await mobile.goto(`${base}/#work`);
    await mobile.waitForSelector('html[data-section="work"]');
    console.log(browserType.name(), '320x568 work:', await mobile.locator('#work').evaluate((el) => {
      const buttons = [...el.querySelectorAll('article button')];
      const active = el.querySelector('article[data-active=true]');
      const body = active?.querySelector('[data-scroll-region]');
      return { cards: buttons.length, cardHeight: active?.getBoundingClientRect().height, bodyClient: body?.clientHeight, bodyScroll: body?.scrollHeight, hits: buttons.filter((b) => { const r = b.getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('button') === b; }).length, pageWidth: document.documentElement.scrollWidth };
    }));
    const mobileButtons = mobile.locator('#work article button');
    for (const i of [0, 5, 11]) {
      await mobileButtons.nth(i).scrollIntoViewIfNeeded();
      await mobileButtons.nth(i).click();
      assert.equal(await mobileButtons.nth(i).getAttribute('aria-expanded'), 'true');
    }
    await mobile.close();
    const blocked = await browser.newPage({ reducedMotion: 'reduce' });
    const blockedErrors = [];
    blocked.on('console', (message) => {
      if (message.type() === 'error' && /webgl|renderer|three\.js/i.test(message.text())) blockedErrors.push(message.text());
    });
    blocked.on('pageerror', (error) => blockedErrors.push(error.message));
    await blocked.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
        return kind === 'webgl2' || kind === 'webgl' ? null : original.call(this, kind, ...args);
      };
    });
    await blocked.goto(`${base}/#skills`);
    await blocked.waitForSelector('.stage[data-static=true][data-ready=true]');
    const pixels = () => blocked.locator('.stage').evaluate((canvas) => {
      const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      let count = 0, hash = 0;
      for (let i = 0; i < data.length; i += 4) if (data[i + 3]) { count++; hash = (hash * 31 + i + data[i]) | 0; }
      return { count, hash };
    });
    const before = await pixels();
    assert.ok(before.count > 100, 'fallback should draw actual numeral pixels');
    await blocked.locator('[role=tab]').nth(3).click();
    await blocked.waitForTimeout(200);
    const after = await pixels();
    assert.notEqual(after.hash, before.hash, 'reduced-motion fallback must redraw skill selection');
    assert.equal(await blocked.locator('[role=tab]').nth(3).getAttribute('aria-selected'), 'true');
    assert.deepEqual(blockedErrors, [], 'blocked WebGL should not emit renderer errors or uncaught exceptions');
    console.log(`${browserType.name()}: blocked WebGL fallback pixels ${before.count} -> ${after.count}; skill redraw pass`);
    await blocked.close();
    const loss = await browser.newPage({ reducedMotion: 'reduce' });
    await loss.goto(`${base}/#about`);
    await loss.waitForSelector('.stage[data-static=false][data-ready=true]');
    const canLose = await loss.locator('.stage').evaluate((canvas) => {
      const ext = canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context');
      ext?.loseContext();
      return !!ext;
    });
    if (canLose) {
      await loss.waitForSelector('.stage[data-static=true][data-ready=true]');
      assert.ok(await loss.locator('.stage').evaluate((canvas) => canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data.some((v, i) => i % 4 === 3 && v > 0)));
      console.log(`${browserType.name()}: context loss recovers to drawn 2D canvas`);
    } else console.log(`${browserType.name()}: context loss extension unavailable`);
    await loss.close();
    console.log(`${browserType.name()}: navigation, history, direct FA, keyboard language focus/skill, desktop project focus, no-JS content pass`);
  } finally { await browser.close(); }
}
