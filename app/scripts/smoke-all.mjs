import { chromium } from 'playwright';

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

// Initial layout
log('initial', await page.evaluate(() => ({
  handles: document.querySelectorAll('.resize-handle').length,
  aiButtons: document.querySelectorAll('.ai-chat-btn').length,
  blocks: document.querySelectorAll('.block-card').length,
  tabs: [...document.querySelectorAll('.stage-tab')].map(b => b.innerText.trim()),
})));

// Resize handles visible and draggable
const split = await page.locator('.resize-handle--split').boundingBox();
log('split handle', split);
await page.mouse.move(split.x + split.width / 2, split.y + split.height / 2);
await page.mouse.down();
await page.mouse.move(split.x - 40, split.y, { steps: 6 });
await page.mouse.up();
log('after split drag wb width', await page.evaluate(() => document.querySelector('.workbench').getBoundingClientRect().width));

// Prompt collapse
await page.locator('.prompt-panel .section-collapse-btn').click();
log('prompt collapsed height', await page.evaluate(() => document.querySelector('.prompt-panel').getBoundingClientRect().height));
await page.locator('.prompt-panel .section-collapse-btn').click();

// Palette collapse
await page.locator('.palette .section-collapse-btn').first().click();
log('palette collapsed width', await page.evaluate(() => document.querySelector('.palette').getBoundingClientRect().width));
await page.locator('.palette .section-collapse-btn').first().click();

// Graph collapse + placeholder
await page.locator('.canvas-collapse-btn').click();
log('graph collapsed?', await count('.canvas-collapsed'));
await page.locator('.canvas-collapsed-actions .veil-btn').first().click();
log('graph expanded?', await count('.canvas-collapsed'));

// Focus button
await page.locator('.canvas-focus-btn').click();
log('focus active?', await page.evaluate(() => ({
  prompt: document.querySelector('.prompt-panel').classList.contains('is-collapsed'),
  palette: document.querySelector('.palette').classList.contains('is-collapsed'),
  bench: document.querySelector('.tuning-bench').classList.contains('is-collapsed'),
})));
await page.locator('.canvas-focus-btn').click();

// Config open/add/edit
await page.locator('.config-head-main').click();
await page.waitForTimeout(200);
log('config items', await count('.config-item'), await text('.config-sub'));
await page.locator('.config-add input[aria-label="New config key"]').fill('OPENAI_KEY');
await page.locator('.config-add button[type="submit"]').click();
await page.waitForTimeout(200);
log('config after add', await count('.config-item'));

// Tests tab: pipeline + cases + graph nodes
await page.click('[data-tab="tests"]');
await page.waitForSelector('[data-testid="tests"]');
log('tests cases', await count('.test-case'), 'modes', await page.locator('.pipeline-modes button').allInnerTexts());
await page.locator('.pipeline-modes button', { hasText: 'Every deploy' }).click();
await page.waitForTimeout(200);
// create custom test
await page.locator('.tests-new-btn').click();
await page.waitForSelector('.test-modal');
await page.locator('.test-modal-form input').first().fill('Booking confirms within a second');
await page.locator('.test-modal-form textarea').fill('A valid booking shows the confirmation card immediately.');
await page.locator('.test-modal-actions button[type="submit"]').click();
await page.waitForTimeout(300);
log('tests after add', await count('.test-case'));
// graph test nodes
await page.click('[data-tab="preview"]');
log('test nodes in graph', await count('.test-node'), await page.locator('.test-node-label').allInnerTexts());
await page.locator('.test-node').last().click();
await page.waitForSelector('.test-modal');
log('test modal opened for', await text('.test-modal-head h3'));
await page.locator('.test-modal-actions button[type="button"]').click();

// Run tests in stage
await page.click('[data-tab="preview"]');
await page.locator('.run-tests-btn').click();
await page.waitForFunction(() => document.querySelector('.test-summary')?.textContent?.includes('passed'), null, { timeout: 9000 });
log('test summary', await text('.test-summary'));

// History tab
await page.click('[data-tab="history"]');
await page.waitForSelector('[data-testid="history"]');
log('history commits', await count('.history-row'), await page.locator('.history-message').allInnerTexts());

// Chat from brief
await page.locator('.prompt-panel .ai-chat-btn').click();
await page.waitForSelector('.ai-chat');
await page.locator('.ai-chat-form input').fill('What does this component do?');
await page.locator('.ai-chat-form button[type="submit"]').click();
await page.waitForTimeout(300);
log('chat messages', await count('.ai-chat-bubble'), await page.locator('.ai-chat-bubble').last().innerText());
await page.locator('.ai-chat-head .icon-btn').click();

// Designs tab still works
await page.click('[data-tab="designs"]');
log('design cards', await count('.design-card'));

console.log('errors', errors);
await browser.close();
