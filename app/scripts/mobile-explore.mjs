import { chromium } from 'playwright';

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const page = await context.newPage();
const errors = [];
page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
page.on('pageerror', (err) => errors.push(String(err)));
await page.goto('http://localhost:5173', { waitUntil: 'networkidle' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle' });
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(500);

// top of page
await page.screenshot({ path: '/tmp/opencode/m-top.png' });

// scroll to stage
await page.locator('.stage').scrollIntoViewIfNeeded();
await page.evaluate(() => document.querySelector('.stage').scrollIntoView({ block: 'start' }));
await page.waitForTimeout(400);
await page.screenshot({ path: '/tmp/opencode/m-preview.png' });

// run tests and submit
await page.locator('.run-tests-btn').scrollIntoViewIfNeeded();
await page.locator('.run-tests-btn').click();
await page.waitForFunction(() => document.querySelector('.test-summary')?.textContent?.includes('6/6 passed'), null, { timeout: 8000 });
await page.evaluate(() => document.querySelector('.preview-panel').scrollIntoView({ block: 'start' }));
await page.waitForTimeout(300);
await page.screenshot({ path: '/tmp/opencode/m-preview-tests.png' });

// directions
await page.evaluate(() => window.scrollTo(0, 0));
await page.locator('.stage').scrollIntoViewIfNeeded();
await page.locator('[data-tab="directions"]').click();
await page.waitForTimeout(400);
await page.evaluate(() => document.querySelector('.stage').scrollIntoView({ block: 'start' }));
await page.waitForTimeout(300);
await page.screenshot({ path: '/tmp/opencode/m-directions.png' });

// runbook
await page.locator('[data-tab="runbook"]').click();
await page.waitForTimeout(400);
await page.evaluate(() => document.querySelector('.stage').scrollIntoView({ block: 'start' }));
await page.waitForTimeout(300);
await page.screenshot({ path: '/tmp/opencode/m-runbook.png' });

// code
await page.locator('[data-tab="code"]').click();
await page.waitForTimeout(400);
await page.evaluate(() => document.querySelector('.stage').scrollIntoView({ block: 'start' }));
await page.waitForTimeout(300);
await page.screenshot({ path: '/tmp/opencode/m-code.png' });

console.log(JSON.stringify({ errors, sw: await page.evaluate(() => document.documentElement.scrollWidth), cw: await page.evaluate(() => document.documentElement.clientWidth) }));
await browser.close();
