import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto('http://localhost:5173', { waitUntil: 'networkidle' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(400);
console.log('tabs', await page.locator('.stage-tab').allInnerTexts());
await page.locator('.project-menu > button').click();
await page.waitForTimeout(200);
console.log('menu items', await page.locator('.project-menu-list button span').allInnerTexts());
// tests
await page.locator('.project-menu-list button', { hasText: 'Tests' }).click();
await page.waitForSelector('.project-modal');
console.log('tests modal', await page.locator('.project-modal-head h3').innerText(), 'cases', await page.locator('.test-case').count());
await page.locator('.project-modal-head .icon-btn').click();
// docs
await page.locator('.project-menu > button').click();
await page.locator('.project-menu-list button', { hasText: 'Docs' }).click();
console.log('docs modal', await page.locator('.project-modal-head h3').innerText(), await page.locator('.docs-item').count());
await page.locator('.project-modal-head .icon-btn').click();
// history
await page.locator('.project-menu > button').click();
await page.locator('.project-menu-list button', { hasText: 'History' }).click();
console.log('history modal', await page.locator('.project-modal-head h3').innerText(), await page.locator('.history-simple-row').count());
await page.locator('.project-modal-head .icon-btn').click();
// runbook
await page.locator('.project-menu > button').click();
await page.locator('.project-menu-list button', { hasText: 'Production plan' }).click();
console.log('runbook modal', await page.locator('.project-modal-head h3').innerText(), await page.locator('.decision-card').count());
await page.locator('.project-modal-head .icon-btn').click();
// editor
await page.locator('.project-menu > button').click();
await page.locator('.project-menu-list button', { hasText: 'Open in editor' }).click();
console.log('editor modal', await page.locator('.project-modal-head h3').innerText(), await page.locator('.code-row').count());
await page.locator('.project-modal-head .icon-btn').click();
console.log('errors', errors);
await browser.close();
