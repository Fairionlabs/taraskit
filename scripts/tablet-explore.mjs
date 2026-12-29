import { chromium } from 'playwright';

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true });
for (const [w, h] of [[1024, 768], [768, 1024], [1180, 800], [1181, 800]]) {
  const context = await browser.newContext({ viewport: { width: w, height: h } });
  const page = await context.newPage();
  await page.goto('http://localhost:5173', { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  const info = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    cw: document.documentElement.clientWidth,
    studioCols: getComputedStyle(document.querySelector('.studio')).gridTemplateColumns,
    tabsOverflow: document.querySelector('.stage-bar').scrollWidth > document.querySelector('.stage-bar').clientWidth + 1,
    stageTop: Math.round(document.querySelector('.stage').getBoundingClientRect().top + window.scrollY),
    stageHeight: Math.round(document.querySelector('.stage').getBoundingClientRect().height),
  }));
  console.log(w, h, JSON.stringify(info));
  if (w === 1024 || w === 768) {
    await page.evaluate(() => document.querySelector('.stage').scrollIntoView({ block: 'start' }));
    await page.waitForTimeout(300);
    await page.screenshot({ path: `/tmp/opencode/taraskit-${w}-stage.png` });
  }
  await context.close();
}
await browser.close();
