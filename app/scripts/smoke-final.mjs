import { chromium } from 'playwright';
import fs from 'node:fs';

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
const errors = [];
page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
page.on('pageerror', (err) => errors.push(String(err)));
const log = (...args) => console.log(...args);
const count = async (sel) => page.locator(sel).count();
const text = async (sel) => page.locator(sel).first().innerText().catch(() => '');

await page.goto('http://localhost:5173', { waitUntil: 'networkidle' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle' });
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(500);

log('layout', await page.evaluate(() => ({
  aiButtons: document.querySelectorAll('.ai-chat-btn').length,
  askAi: document.querySelectorAll('.topbar-btn--ai').length,
  handles: document.querySelectorAll('.resize-handle').length,
  blocks: document.querySelectorAll('.block-card').length,
  tabs: [...document.querySelectorAll('.stage-tab')].map(b => b.innerText.trim()),
})));

// Double-click collapse / expand
await page.locator('.prompt-panel .panel-heading').dblclick();
log('brief collapsed', await page.evaluate(() => document.querySelector('.prompt-panel').classList.contains('is-collapsed')));
await page.locator('.prompt-panel').dblclick();
log('brief expanded', await page.evaluate(() => !document.querySelector('.prompt-panel').classList.contains('is-collapsed')));

await page.locator('.palette-head').dblclick();
log('palette collapsed', await page.evaluate(() => document.querySelector('.palette').classList.contains('is-collapsed')));
await page.locator('.palette-head').dblclick();

await page.locator('.canvas-head').dblclick();
log('graph collapsed', await count('.canvas-collapsed'));
await page.locator('.canvas-collapsed').dblclick();
log('graph expanded', await count('.canvas-collapsed'));

await page.locator('.bench-head').dblclick();
log('bench collapsed', await page.evaluate(() => document.querySelector('.tuning-bench').classList.contains('is-collapsed')));
await page.locator('.bench-head').dblclick();

await page.locator('.testbench-head').dblclick();
log('testbench collapsed', await page.evaluate(() => document.querySelector('.testbench').classList.contains('is-collapsed')));
await page.locator('.testbench-head').dblclick();

await page.locator('.stage-bar').dblclick({ position: { x: 620, y: 25 } });
log('stage collapsed', await count('.stage--collapsed'));
await page.locator('.stage-collapsed-expand').click();
log('stage expanded', await count('.stage--collapsed'));

// Attachments in brief
await page.locator('.attach-btn').click();
// Playwright can't easily use the native picker; set files directly on the hidden input
await page.locator('.brief-attachments input[type="file"]').setInputFiles({
  name: 'notes.md',
  mimeType: 'text/markdown',
  buffer: Buffer.from('# Studio notes\nBrand colours: clay and cream.'),
});
await page.waitForTimeout(400);
log('attachments', await count('.attach-chip'), await text('.attach-name'));

// Single AI chat from topbar
await page.locator('.topbar-btn--ai').click();
await page.waitForSelector('.ai-chat');
log('chat targets', await page.locator('.ai-chat-target select option').allInnerTexts());
await page.getByLabel('Message the AI assistant').fill('Why this architecture?');
await page.locator('.ai-chat-form button[type="submit"]').click();
await page.waitForTimeout(300);
log('chat reply', await page.locator('.ai-chat-bubble').last().innerText());
await page.locator('.ai-chat-head .icon-btn').click();

// Code tab git status
await page.click('[data-tab="code"]');
await page.waitForSelector('[data-testid="code-view"]');
log('git status', await text('.code-git-status'), 'gutters', await count('.line-git.is-committed'), await count('.line-git.is-uncommitted'));

// Docs tab
await page.click('[data-tab="docs"]');
await page.waitForSelector('[data-testid="docs"]');
log('docs', await count('.docs-item'), await page.locator('.docs-item-title').allInnerTexts());
await page.screenshot({ path: '/tmp/opencode/docs-tab.png' });

// History includes docs changes
await page.click('[data-tab="history"]');
log('history rows', await count('.history-row'), await page.locator('.history-message').allInnerTexts());

console.log('errors', errors);
await browser.close();
