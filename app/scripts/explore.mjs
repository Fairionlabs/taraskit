import { chromium } from 'playwright';

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
const errors = [];
page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
page.on('pageerror', (err) => errors.push(String(err)));

await page.goto('http://localhost:5173', { waitUntil: 'networkidle' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle' });
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(400);

// 1. Inspector
await page.click('[data-block="storage"]');
await page.waitForSelector('.inspector');
await page.waitForTimeout(300);
await page.screenshot({ path: '/tmp/opencode/state-inspector.png' });
console.log('inspector title:', await page.locator('.inspector h3').innerText());
console.log('inspector rows:', await page.locator('.detail-row').count());

// close inspector
await page.click('.inspector .icon-btn');

// 2. Run tests
await page.click('.run-tests-btn');
await page.waitForFunction(() => document.querySelector('.test-summary')?.textContent?.includes('6/6 passed'), null, { timeout: 8000 });
await page.screenshot({ path: '/tmp/opencode/state-tests.png' });
console.log('test summary:', await page.locator('.test-summary').innerText());

// 3. Submit live form
await page.fill('#preview-field-name', 'Maya Chen');
await page.fill('#preview-field-email', 'maya@example.com');
await page.click('.site-submit');
await page.waitForSelector('.site-success');
await page.waitForTimeout(300);
await page.screenshot({ path: '/tmp/opencode/state-success.png' });
console.log('success title:', await page.locator('.site-success-card h2').innerText());
console.log('events:', await page.locator('.event-row').allInnerTexts());

// 4. Code tab
await page.click('[data-tab="code"]');
await page.waitForSelector('[data-testid="code-view"]');
await page.waitForTimeout(300);
await page.screenshot({ path: '/tmp/opencode/state-code.png' });

// 5. Runbook tab
await page.click('[data-tab="runbook"]');
await page.waitForSelector('[data-testid="runbook"]');
await page.waitForTimeout(300);
await page.screenshot({ path: '/tmp/opencode/state-runbook.png' });
console.log('runbook decisions:', await page.locator('.decision-card h4').allInnerTexts());

// 6. Directions tab
await page.click('[data-tab="directions"]');
await page.waitForSelector('[data-testid="directions"]');
await page.waitForTimeout(300);
await page.screenshot({ path: '/tmp/opencode/state-directions.png' });

// 7. Choose second direction
await page.click('[data-option="pottery-quick"]');
await page.waitForTimeout(500);
await page.screenshot({ path: '/tmp/opencode/state-quick.png' });
console.log('after quick title:', await page.locator('.project-name').innerText(), 'blocks:', await page.locator('.block-card').count());

// 8. Tune speed + security high
await page.locator('[data-slider="speed"]').evaluate((el) => {
  const input = el;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  setter.call(input, '85');
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
});
await page.waitForTimeout(1200);
console.log('blocks after speed 85:', await page.locator('.block-card').evaluateAll((els) => els.map((e) => e.getAttribute('data-block'))));
await page.click('[data-tab="runbook"]');
await page.waitForTimeout(300);
await page.screenshot({ path: '/tmp/opencode/state-runbook-speed.png' });
console.log('decisions after speed:', await page.locator('.decision-card h4').allInnerTexts());

console.log('errors:', errors);
await browser.close();
