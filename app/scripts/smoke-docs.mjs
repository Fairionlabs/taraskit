import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto('http://localhost:5173', { waitUntil: 'networkidle' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(400);

// Config doc
await page.locator('.config-head-main').click();
await page.locator('.config-add input[aria-label="New config key"]').fill('OPENAI_KEY');
await page.locator('.config-add button[type="submit"]').click();
await page.waitForTimeout(300);

// Test doc
await page.click('[data-tab="tests"]');
await page.locator('.pipeline-modes button', { hasText: 'Every deploy' }).click();
await page.waitForTimeout(300);

// Retune doc
await page.evaluate(() => { const input = document.querySelector('[data-slider="speed"]'); const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; setter.call(input, '85'); input.dispatchEvent(new Event('input', { bubbles: true })); });
await page.waitForTimeout(1200);

// Design doc
await page.click('[data-tab="designs"]');
await page.locator('[data-design-card="midnight"] .design-select').click();
await page.waitForTimeout(300);

await page.click('[data-tab="docs"]');
console.log('docs', await page.locator('.docs-item-title').allInnerTexts());
await page.click('[data-tab="history"]');
console.log('history', await page.locator('.history-message').allInnerTexts());
console.log('errors', errors);
await browser.close();
