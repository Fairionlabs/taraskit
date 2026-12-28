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

// Collapsed config bar
console.log('config closed count:', await page.locator('.config-section').count(), 'open?', await page.locator('.config-section.is-open').count(), 'sub:', await page.locator('.config-sub').innerText());
await page.screenshot({ path: '/tmp/opencode/config-closed.png' });

// Open
await page.locator('.config-head').click();
await page.waitForTimeout(350);
console.log('config items:', await page.locator('.config-item').count(), 'keys:', await page.locator('.config-item-key code').allInnerTexts());
await page.screenshot({ path: '/tmp/opencode/config-open.png' });

// Add custom item
await page.locator('.config-add input[aria-label="New config key"]').fill('SUPABASE_URL');
await page.locator('.config-add input[aria-label="Provider or service"]').fill('Supabase');
await page.locator('.config-add select').selectOption('preview');
await page.locator('.config-add input[aria-label="Note for new config"]').fill('Optional auth provider');
await page.locator('.config-add button[type="submit"]').click();
await page.waitForTimeout(300);
console.log('after add:', await page.locator('.config-item').count(), 'custom:', await page.locator('.config-item.origin-custom .config-item-key code').allInnerTexts());

// Edit first generated item
await page.locator('.config-item').first().locator('.config-item-actions button').first().click();
await page.waitForTimeout(250);
await page.locator('.config-edit-grid input[aria-label="Config key"]').fill('POSTGRES_URL');
await page.locator('.config-edit-grid input[aria-label="Note"]').fill('Edited by the developer');
await page.locator('.config-edit-actions button').first().click();
await page.waitForTimeout(250);
console.log('after edit first key:', await page.locator('.config-item').first().locator('.config-item-key code').innerText(), 'origin:', await page.locator('.config-item').first().locator('.config-item-origin').innerText());
await page.screenshot({ path: '/tmp/opencode/config-edited.png' });

// Filter preview
await page.locator('.config-filters button', { hasText: 'Preview' }).click();
await page.waitForTimeout(200);
console.log('preview filter rows:', await page.locator('.config-item').count(), await page.locator('.config-item-key code').allInnerTexts());

// Persist check
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(500);
console.log('after reload open?', await page.locator('.config-section.is-open').count(), 'items:', await page.locator('.config-item').count(), 'keys:', await page.locator('.config-item-key code').allInnerTexts());

// Tuning should extend generated config
await page.evaluate(() => { const input = document.querySelector('[data-slider="speed"]'); const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; setter.call(input, '85'); input.dispatchEvent(new Event('input', { bubbles: true })); });
await page.waitForTimeout(1200);
console.log('after speed 85 items:', await page.locator('.config-item-key code').allInnerTexts());
await page.locator('.config-head').click();
await page.waitForTimeout(300);
await page.screenshot({ path: '/tmp/opencode/config-generated.png' });

// Removing a block should drop its generated key (unless edited)
await page.locator('[data-block="cache"]').click();
await page.waitForSelector('.inspector');
await page.locator('.inspector-btn--danger').click();
await page.waitForTimeout(700);
console.log('after removing cache:', await page.locator('.config-item-key code').allInnerTexts());

console.log('errors:', errors);
await browser.close();
