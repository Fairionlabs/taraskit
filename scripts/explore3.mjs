import { chromium } from 'playwright';
import fs from 'node:fs';

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
const page = await context.newPage();
const errors = [];
page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
page.on('pageerror', (err) => errors.push(String(err)));

await page.goto('http://localhost:5173', { waitUntil: 'networkidle' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle' });
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(300);

// 1. Preset + count 4 + generate
await page.locator('.preset-chip', { hasText: 'Habit tracker' }).click();
await page.locator('.count-btn', { hasText: '4' }).click();
await page.locator('.generate-btn').click();
await page.waitForTimeout(350);
await page.screenshot({ path: '/tmp/opencode/generating.png' });
await page.waitForSelector('[data-testid="directions"] .option-card', { timeout: 5000 });
await page.waitForTimeout(350);
console.log('directions after generate:', await page.locator('.directions-head h2').innerText(), 'options:', await page.locator('.option-card').count(), 'badge:', await page.locator('.tab-count').innerText());
await page.screenshot({ path: '/tmp/opencode/directions-habit.png' });

// 2. Choose household option
await page.click('[data-option="habit-house"]');
await page.waitForTimeout(600);
console.log('chosen:', await page.locator('.project-name').innerText(), 'blocks:', await page.locator('.block-card').evaluateAll((els) => els.map((e) => e.getAttribute('data-block'))));
console.log('live pill:', await page.locator('.site-live').innerText());
await page.screenshot({ path: '/tmp/opencode/habit-house.png' });

// 3. Drag cache onto canvas
await page.locator('.palette-item', { hasText: 'Cache' }).dragTo(page.locator('[data-testid="program-canvas"]'));
await page.waitForTimeout(600);
console.log('after drag cache blocks:', await page.locator('.block-card').evaluateAll((els) => els.map((e) => e.getAttribute('data-block'))), 'inspector:', await page.locator('.inspector h3').innerText().catch(() => 'none'));
await page.screenshot({ path: '/tmp/opencode/cache-inspector.png' });

// 4. View in program code
await page.locator('.inspector-btn--primary').click();
await page.waitForTimeout(500);
console.log('tab code active:', await page.locator('[data-tab="code"]').getAttribute('aria-selected'), 'highlighted rows:', await page.locator('.code-row.is-highlighted').count(), 'highlight text:', (await page.locator('.code-row.is-highlighted').first().innerText()).split('\n')[1]);
await page.screenshot({ path: '/tmp/opencode/cache-code.png' });

// 5. Export
await page.click('[data-tab="preview"]');
const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export .tsr' }).click()]);
const path = await download.path();
console.log('download:', download.suggestedFilename(), 'has program:', fs.readFileSync(path, 'utf8').includes('program "Morning Assembly'));
const exported = fs.readFileSync(path, 'utf8');
fs.writeFileSync('/tmp/opencode/exported.tsr', exported);

// 6. Persistence reload
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(500);
console.log('after reload:', await page.locator('.project-name').innerText(), 'blocks:', await page.locator('.block-card').count(), 'tab preview:', await page.locator('[data-tab="preview"]').getAttribute('aria-selected'));

// 7. Reset
await page.getByRole('button', { name: 'Reset to starter program' }).click();
await page.waitForTimeout(500);
console.log('after reset:', await page.locator('.project-name').innerText(), 'blocks:', await page.locator('.block-card').count(), 'idea:', (await page.locator('.brief-field--idea textarea').inputValue()).slice(0, 40));

// 8. Generic idea with count 2
await page.fill('.brief-field--idea textarea', 'A tool for tracking community garden plots and watering schedules');
await page.locator('.brief-field').nth(1).locator('textarea').fill('Volunteers forget which beds were watered and when.');
await page.locator('.brief-field').nth(2).locator('textarea').fill('Volunteer coordinators');
await page.locator('.count-btn', { hasText: '2' }).click();
await page.locator('.brief-field--idea textarea').press('Control+Enter');
await page.waitForSelector('[data-testid="directions"] .option-card', { timeout: 5000 });
await page.waitForTimeout(350);
console.log('generic options:', await page.locator('.option-card').count(), 'headline:', await page.locator('.directions-head h2').innerText());
await page.screenshot({ path: '/tmp/opencode/directions-generic.png' });
await page.click('[data-option="generic-signature"]');
await page.waitForTimeout(500);
console.log('generic compiled:', await page.locator('.project-name').innerText(), 'site h1:', await page.locator('.site-hero h1').innerText());
await page.screenshot({ path: '/tmp/opencode/generic-preview.png' });

console.log('errors:', errors);
await browser.close();
