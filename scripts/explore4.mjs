import { chromium } from 'playwright';

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
const errors = [];
page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
page.on('pageerror', (err) => errors.push(String(err)));
const setColor = async (key, value) => {
  await page.locator(`[data-hint-color="${key}"]`).evaluate((el, v) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }, value);
};

await page.goto('http://localhost:5173', { waitUntil: 'networkidle' });
await page.evaluate(() => { localStorage.clear(); });
await page.reload({ waitUntil: 'networkidle' });
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(400);

// 1. Designs tab
await page.click('[data-tab="designs"]');
await page.waitForSelector('[data-testid="designs"]');
await page.waitForTimeout(400);
console.log('design cards:', await page.locator('.design-card').count(), 'names:', await page.locator('.design-name').allInnerTexts());
await page.screenshot({ path: '/tmp/opencode/designs-gallery.png' });

// 2. Select each design and screenshot preview
for (const id of ['swiss', 'midnight', 'gallery']) {
  await page.locator(`[data-design-card="${id}"] .design-select`).click();
  await page.waitForTimeout(250);
  await page.click('[data-tab="preview"]');
  await page.waitForTimeout(350);
  console.log('preview design', id, '->', await page.locator('.browser-body .site').getAttribute('data-design'), 'class:', await page.locator('.browser-body .site').getAttribute('class'));
  await page.screenshot({ path: `/tmp/opencode/preview-${id}.png` });
  await page.click('[data-tab="designs"]');
  await page.waitForTimeout(200);
}

// 3. Hints: colours + inspiration
await setColor('accent', '#2f6bff');
await setColor('background', '#f3f6fb');
await page.waitForTimeout(300);
await page.locator('.hint-link-form input').fill('stripe.com');
await page.locator('.hint-link-form button').click();
await page.waitForTimeout(400);
console.log('hints pill:', await page.locator('.designs-pill').innerText(), 'cue:', await page.locator('.hint-cue').innerText());
console.log('design tags:', await page.locator('.design-card').first().locator('.design-tag').allInnerTexts());
await page.screenshot({ path: '/tmp/opencode/designs-hints.png' });

// select signature again and preview with hints
await page.locator('[data-design-card="signature"] .design-select').click();
await page.click('[data-tab="preview"]');
await page.waitForTimeout(350);
await page.screenshot({ path: '/tmp/opencode/preview-hints.png' });

// 4. Full page desktop
await page.click('[data-tab="designs"]');
await page.waitForTimeout(250);
await page.locator('[data-design-card="midnight"] .design-view-btn').first().click();
await page.waitForSelector('.design-fullpage');
await page.waitForTimeout(500);
console.log('fullpage title:', await page.locator('.dfp-title h2').innerText(), 'design:', await page.locator('.dfp-frame-body .site').getAttribute('data-design'), 'device:', await page.locator('.dfp-device button.is-active').innerText());
await page.screenshot({ path: '/tmp/opencode/fullpage-midnight-desktop.png' });
await page.locator('.dfp-device button', { hasText: 'Mobile' }).click();
await page.waitForTimeout(450);
console.log('fullpage mobile class:', await page.locator('.dfp-frame-body .site').getAttribute('class'));
await page.screenshot({ path: '/tmp/opencode/fullpage-midnight-mobile.png' });
// switch design inside full page
await page.locator('.dfp-switcher button', { hasText: 'Gallery Paper' }).click();
await page.waitForTimeout(450);
await page.locator('.dfp-device button', { hasText: 'Desktop' }).click();
await page.waitForTimeout(450);
await page.screenshot({ path: '/tmp/opencode/fullpage-gallery-desktop.png' });
await page.locator('.dfp-close').click();
await page.waitForTimeout(300);
console.log('fullpage closed:', await page.locator('.design-fullpage').count());

// 5. Resize checks
await page.click('[data-tab="preview"]');
await page.waitForTimeout(350);
const sizesBefore = await page.evaluate(() => ({
  wb: Math.round(document.querySelector('.workbench').getBoundingClientRect().width),
  prompt: Math.round(document.querySelector('.prompt-panel').getBoundingClientRect().height),
  bench: Math.round(document.querySelector('.tuning-bench').getBoundingClientRect().height),
  palette: Math.round(document.querySelector('.palette').getBoundingClientRect().width),
  test: Math.round(document.querySelector('.testbench').getBoundingClientRect().height),
}));
const split = await page.locator('.resize-handle--split').boundingBox();
await page.mouse.move(split.x + split.width / 2, split.y + split.height / 2);
await page.mouse.down();
await page.mouse.move(split.x + split.width / 2 - 80, split.y + split.height / 2, { steps: 8 });
await page.mouse.up();
const prompt = await page.locator('.resize-handle--prompt').boundingBox();
await page.mouse.move(prompt.x + prompt.width / 2, prompt.y + prompt.height / 2);
await page.mouse.down();
await page.mouse.move(prompt.x + prompt.width / 2, prompt.y + prompt.height / 2 + 40, { steps: 8 });
await page.mouse.up();
const palette = await page.locator('.resize-handle--palette').boundingBox();
await page.mouse.move(palette.x + palette.width / 2, palette.y + palette.height / 2);
await page.mouse.down();
await page.mouse.move(palette.x + palette.width / 2 + 40, palette.y + palette.height / 2, { steps: 8 });
await page.mouse.up();
const testHandle = await page.locator('.resize-handle--test').boundingBox();
await page.mouse.move(testHandle.x + testHandle.width / 2, testHandle.y + testHandle.height / 2);
await page.mouse.down();
await page.mouse.move(testHandle.x + testHandle.width / 2, testHandle.y + testHandle.height / 2 - 50, { steps: 8 });
await page.mouse.up();
await page.waitForTimeout(300);
const sizesAfter = await page.evaluate(() => ({
  wb: Math.round(document.querySelector('.workbench').getBoundingClientRect().width),
  prompt: Math.round(document.querySelector('.prompt-panel').getBoundingClientRect().height),
  bench: Math.round(document.querySelector('.tuning-bench').getBoundingClientRect().height),
  palette: Math.round(document.querySelector('.palette').getBoundingClientRect().width),
  test: Math.round(document.querySelector('.testbench').getBoundingClientRect().height),
}));
console.log('sizes before:', sizesBefore, 'after:', sizesAfter);
await page.screenshot({ path: '/tmp/opencode/resized.png' });
console.log('layout stored:', await page.evaluate(() => localStorage.getItem('taraskit:layout:v1')));

// 6. Graph fullscreen
await page.locator('.canvas-fs-btn').click();
await page.waitForSelector('.graph-fullscreen');
await page.waitForTimeout(500);
console.log('graph fullscreen lanes cols:', await page.locator('.graph-fs-body .lane-cards').first().evaluate((el) => getComputedStyle(el).gridTemplateColumns));
await page.screenshot({ path: '/tmp/opencode/graph-fullscreen.png' });
await page.locator('.graph-fs-body [data-block="processing"]').click();
await page.waitForSelector('.graph-fs-body .inspector');
await page.waitForTimeout(350);
await page.screenshot({ path: '/tmp/opencode/graph-fullscreen-inspector.png' });
await page.keyboard.press('Escape');
await page.waitForTimeout(350);
console.log('graph fullscreen closed:', await page.locator('.graph-fullscreen').count());

console.log('errors:', errors);
await browser.close();
