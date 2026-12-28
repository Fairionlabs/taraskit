import { chromium } from 'playwright';

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
const errors = [];
page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
page.on('pageerror', (err) => errors.push(String(err)));

const setSlider = async (key, value) => {
  await page.locator(`[data-slider="${key}"]`).evaluate((el, v) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(el, String(v));
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }, value);
};
const blockIds = () => page.locator('.block-card').evaluateAll((els) => els.map((e) => e.getAttribute('data-block')));
const waitIdle = async () => {
  await page.waitForFunction(() => !document.querySelector('.bench-status')?.classList.contains('is-tuning'), null, { timeout: 4000 });
  await page.waitForTimeout(150);
};

await page.goto('http://localhost:5173', { waitUntil: 'networkidle' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle' });
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(400);

// Directions tightened
await page.click('[data-tab="directions"]');
await page.waitForSelector('[data-testid="directions"]');
await page.waitForTimeout(300);
await page.screenshot({ path: '/tmp/opencode/directions-tight.png' });

// Back to preview
await page.click('[data-tab="preview"]');

// Slider strategy: security + observability -> sidecar
await setSlider('security', 70);
await setSlider('observability', 70);
await page.waitForTimeout(900);
await waitIdle();
console.log('sidecar blocks:', await blockIds());
await page.click('[data-tab="runbook"]');
await page.waitForTimeout(300);
console.log('sidecar decisions:', await page.locator('.decision-card h4').allInnerTexts());
await page.screenshot({ path: '/tmp/opencode/runbook-sidecar.png' });

// Add concurrency -> micro + partition
await setSlider('concurrency', 80);
await page.waitForTimeout(900);
await waitIdle();
console.log('micro blocks:', await blockIds());
await page.waitForTimeout(200);
console.log('micro decisions:', await page.locator('.decision-card h4').allInnerTexts());
await page.screenshot({ path: '/tmp/opencode/runbook-micro.png' });

// Add consistency -> sharded
await setSlider('consistency', 80);
await page.waitForTimeout(900);
await waitIdle();
console.log('shard decisions:', await page.locator('.decision-card h4').allInnerTexts());
console.log('shard stack:', await page.locator('.stack-row').allInnerTexts());
await page.screenshot({ path: '/tmp/opencode/runbook-shard.png' });

// Code target
await page.click('[data-tab="code"]');
await page.waitForTimeout(300);
console.log('code target:', await page.locator('.code-target code').innerText());

// Back to preview: auth gate if added manually via palette
await page.click('[data-tab="preview"]');
// click Auth palette item
await page.locator('.palette-item', { hasText: 'Auth' }).click();
await page.waitForTimeout(600);
console.log('auth inspector:', await page.locator('.inspector h3').innerText());
await page.click('.inspector .icon-btn');
await page.waitForTimeout(300);
console.log('auth gate visible:', await page.locator('.site-gate-card').count());
await page.screenshot({ path: '/tmp/opencode/auth-gate.png' });
await page.locator('.site-gate-card button[type="submit"]').click();
await page.waitForTimeout(400);
console.log('after gate h1:', await page.locator('.site-hero h1').innerText());

// Remove storage and check preview + tests skipped
await page.locator('[data-block="storage"]').click();
await page.waitForSelector('.inspector');
await page.locator('.inspector-btn--danger').click();
await page.waitForTimeout(500);
console.log('blocks after removing storage:', await blockIds());
await page.click('.run-tests-btn');
await page.waitForFunction(() => document.querySelector('.test-summary')?.textContent?.includes('skipped'), null, { timeout: 8000 });
console.log('tests after storage removed:', await page.locator('.test-summary').innerText(), await page.locator('.test-row.is-skipped').allInnerTexts());
await page.screenshot({ path: '/tmp/opencode/storage-removed.png' });

console.log('errors:', errors);
await browser.close();
