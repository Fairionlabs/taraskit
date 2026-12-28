import { expect, test } from '@playwright/test';

async function resetStudio(page: import('@playwright/test').Page) {
  // Tests run against the deterministic local scripted engine — never a live orchestrator.
  await page.route('http://127.0.0.1:4317/**', (route) => route.abort());
  await page.goto('/', { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
}

async function openProject(page: import('@playwright/test').Page, label: string) {
  await page.locator('.project-menu > button').click();
  await page.locator('.project-menu-list button', { hasText: label }).click();
  await expect(page.locator('.project-modal')).toBeVisible();
}

async function closeProject(page: import('@playwright/test').Page) {
  await page.locator('.project-modal-head .icon-btn').click();
  await expect(page.locator('.project-modal')).toHaveCount(0);
}

async function coop(page: import('@playwright/test').Page, command: string) {
  const input = page.getByLabel('AI Co-op command');
  await input.fill(command);
  await input.press('Enter');
}

test('right side is UI-only: preview and designs (no directions tab)', async ({ page }) => {
  await resetStudio(page);
  await expect(page.locator('.stage-tab')).toHaveCount(2);
  await expect(page.locator('.stage-tab', { hasText: 'Preview' })).toBeVisible();
  await expect(page.locator('.stage-tab', { hasText: 'Designs' })).toBeVisible();
  await expect(page.locator('.stage-tab', { hasText: 'Directions' })).toHaveCount(0);
  // Per-app closure for the starter brief: UI + Messages + Logic + Store (no Response block).
  await expect(page.locator('.block-card')).toHaveCount(4);
  await expect(page.locator('.test-node')).toHaveCount(6);
  await expect(page.locator('.palette-group')).toHaveCount(3);
  await expect(page.locator('.palette-group-title', { hasText: 'Interfaces' })).toBeVisible();
  await expect(page.locator('.palette-group-title', { hasText: 'Core loop' })).toBeVisible();
  await expect(page.locator('.palette-group-title', { hasText: 'Modifiers' })).toBeVisible();
  await expect(page.locator('.palette-item', { hasText: 'Response' })).toHaveCount(0);
});

test('project menu opens brief, config, tests, docs, history, plan and editor', async ({ page }) => {
  await resetStudio(page);

  await openProject(page, 'Project Brief');
  await expect(page.locator('.project-modal-head h3')).toHaveText('Project Brief');
  await expect(page.locator('.brief-page')).toBeVisible();
  await expect(page.locator('.brief-field--idea textarea')).toHaveValue(/pottery studio/);
  // The starter project is already committed, so its brief is locked.
  await expect(page.locator('.brief-locked-note')).toBeVisible();
  await expect(page.locator('.brief-commit-btn')).toHaveCount(0);
  await closeProject(page);

  await openProject(page, 'Config');
  await expect(page.locator('.project-modal-head h3')).toHaveText('Config');
  await expect(page.locator('.config-item').first()).toBeVisible();
  await closeProject(page);

  await openProject(page, 'Tests');
  await expect(page.locator('.project-modal-head h3')).toHaveText('Tests');
  await expect(page.locator('.test-case')).toHaveCount(6);
  await closeProject(page);

  await openProject(page, 'Docs');
  await expect(page.locator('.project-modal-head h3')).toHaveText('Docs');
  await expect(page.locator('.docs-item')).toHaveCount(2);
  await closeProject(page);

  await openProject(page, 'History');
  await expect(page.locator('.project-modal-head h3')).toHaveText('History');
  await expect(page.locator('.history-row')).toHaveCount(1);
  await closeProject(page);

  await openProject(page, 'Production plan');
  await expect(page.locator('.project-modal-head h3')).toHaveText('Production plan');
  await expect(page.locator('.decision-card')).toHaveCount(3);
  await closeProject(page);

  await openProject(page, 'Open in editor');
  await expect(page.locator('.project-modal-head h3')).toHaveText('Project editor');
  await expect(page.locator('.code-row').first()).toBeVisible();
  await closeProject(page);
});

test('tests are yellow before a run and green after passing', async ({ page }) => {
  await resetStudio(page);
  await expect(page.locator('.test-node--stale')).toHaveCount(6);

  await openProject(page, 'Tests');
  await page.locator('.run-tests-btn').click();
  await expect(page.locator('.test-summary')).toContainText('6/6 passed', { timeout: 10_000 });
  await closeProject(page);

  await expect(page.locator('.test-node--pass')).toHaveCount(6);
  await expect(page.locator('.test-node--stale')).toHaveCount(0);
});

test('block inspector shows ports, per-block code and opens the editor focused on it', async ({ page }) => {
  await resetStudio(page);
  await page.locator('[data-block="storage"]').click();
  await expect(page.locator('.inspector h3')).toHaveText('Reservation store');
  await expect(page.locator('.inspector')).toContainText('Store block');
  await expect(page.locator('.port-grid')).toContainText('write');
  await expect(page.locator('.port-grid')).toContainText('read');
  await expect(page.locator('.inspector .code-snippet')).toContainText('store.reservations');
  await page.locator('.inspector-btn--primary').click();
  await expect(page.locator('.project-modal-head h3')).toHaveText('Project editor');
  await expect(page.locator('.code-row.is-highlighted').first()).toBeVisible();
  await closeProject(page);
});

test('double-click collapses and expands sections', async ({ page }) => {
  await resetStudio(page);
  await page.locator('.palette-head').dblclick();
  await expect(page.locator('.palette')).toHaveClass(/is-collapsed/);
  await page.locator('.palette-head').dblclick();
  await expect(page.locator('.palette')).not.toHaveClass(/is-collapsed/);

  await page.locator('.canvas-head').dblclick();
  await expect(page.locator('.canvas-collapsed')).toBeVisible();
  await page.locator('.canvas-collapsed').dblclick();
  await expect(page.locator('.canvas-collapsed')).toHaveCount(0);
});

test('interfaces can be added later from the palette and expose in/out ports', async ({ page }) => {
  await resetStudio(page);
  await page.locator('.palette-item', { hasText: 'API' }).click();
  await page.locator('.palette-item', { hasText: 'MCP' }).click();
  await expect(page.locator('[data-block="api"]')).toBeVisible();
  await expect(page.locator('[data-block="mcp"]')).toBeVisible();

  await page.locator('[data-block="api"]').click();
  await expect(page.locator('.inspector h3')).toHaveText('Reservation API');
  await expect(page.locator('.inspector')).toContainText('Interface · program block');
  await expect(page.locator('.port-grid')).toContainText('request');
  await expect(page.locator('.port-grid')).toContainText('response');
  await expect(page.locator('.inspector')).toContainText('OpenAPI');
  await page.locator('.inspector .icon-btn').click();

  await page.locator('[data-block="mcp"]').click();
  await expect(page.locator('.inspector h3')).toHaveText('Reservation MCP server');
  await expect(page.locator('.inspector')).toContainText('MCP 2025-06-18');
});

test('AI Co-op answers why-questions from the docs folder', async ({ page }) => {
  await resetStudio(page);
  await page.locator('.topbar-btn--coop').click();
  await expect(page.locator('.coop-terminal')).toBeVisible();
  await coop(page, 'Why this architecture?');
  await expect(page.locator('.coop-terminal')).toContainText('From the docs folder', { timeout: 10_000 });
});

test('AI Co-op authors custom blocks and edits existing ones', async ({ page }) => {
  await resetStudio(page);
  await page.locator('.topbar-btn--coop').click();

  await coop(page, '/add modifier PDF export --role "Renders a PDF receipt" --out file:File');
  await expect(page.locator('.coop-line--success').last()).toContainText('Added pdf-export', { timeout: 10_000 });
  await expect(page.locator('[data-block="pdf-export"]')).toBeVisible();
  await expect(page.locator('[data-block="pdf-export"]')).toContainText('PDF export');

  // /add selects the new block, so its inspector is already open.
  await expect(page.locator('.inspector h3')).toHaveText('PDF export');
  await expect(page.locator('.inspector')).toContainText('Modifier block');
  await expect(page.locator('.inspector')).toContainText('Renders a PDF receipt');
  await expect(page.locator('.port-grid')).toContainText('file');
  await expect(page.locator('.inspector .code-snippet')).toContainText('@modifier');
  await page.locator('.inspector .icon-btn').click();

  await coop(page, '/move pdf-export loop');
  await expect(page.locator('.coop-line--success').last()).toContainText('Moved PDF export → loop', { timeout: 10_000 });
  await expect(page.locator('.lane[data-lane="loop"] [data-block="pdf-export"]')).toBeVisible();

  await coop(page, '/role storage Persists bookings with an audit trail');
  await expect(page.locator('.coop-line--success').last()).toContainText('Updated Reservation store functionality', {
    timeout: 10_000,
  });
  await page.locator('[data-block="storage"]').click();
  await expect(page.locator('.inspector-summary')).toContainText('Persists bookings with an audit trail');

  await coop(page, '/port storage in audit:AuditLog');
  await expect(page.locator('.coop-line--success').last()).toContainText('Added in port audit:AuditLog', { timeout: 10_000 });
  await expect(page.locator('.port-grid')).toContainText('audit');

  await coop(page, '/validate');
  await expect(page.locator('.coop-line--success').last()).toContainText('Schema valid', { timeout: 10_000 });

  await coop(page, '/commit custom blocks ready');
  await expect(page.locator('.coop-line--success').last()).toContainText('Committed “custom blocks ready”', { timeout: 10_000 });

  await page.locator('.topbar-btn--coop').click();
  await openProject(page, 'History');
  await expect(page.locator('.history-row').first()).toContainText('custom blocks ready');
});

test('AI Co-op applies natural-language requests to the graph', async ({ page }) => {
  await resetStudio(page);
  await page.locator('.topbar-btn--coop').click();
  await coop(page, 'add a cache block');
  await expect(page.locator('.coop-line--success').last()).toContainText('Applied to the project', { timeout: 10_000 });
  await expect(page.locator('[data-block="cache"]')).toBeVisible();
});

test('AI Co-op accepts attachments and expands to full screen', async ({ page }) => {
  await resetStudio(page);
  await page.locator('.topbar-btn--coop').click();
  await expect(page.locator('.coop-terminal')).toBeVisible();

  await page.locator('.coop-terminal input[type="file"]').setInputFiles({
    name: 'spec.md',
    mimeType: 'text/markdown',
    buffer: Buffer.from('# Spec\nNotes'),
  });
  await expect(page.locator('.coop-context .attach-chip')).toHaveCount(1);

  await page.locator('.coop-head-actions button').first().click();
  await expect(page.locator('.coop-terminal')).toHaveClass(/is-expanded/);
  await expect(page.locator('.coop-win-resize--se')).toBeVisible();

  // Move the expanded window by dragging its header.
  const before = await page.locator('.coop-terminal').boundingBox();
  if (!before) throw new Error('no terminal box');
  await page.mouse.move(before.x + 120, before.y + 18);
  await page.mouse.down();
  await page.mouse.move(before.x + 180, before.y + 58, { steps: 5 });
  await page.mouse.up();
  const moved = await page.locator('.coop-terminal').boundingBox();
  expect(Math.round((moved?.x ?? 0) - before.x)).toBeGreaterThan(30);
  expect(Math.round((moved?.y ?? 0) - before.y)).toBeGreaterThan(20);

  // Resize the expanded window with the bottom-right grip.
  const grip = await page.locator('.coop-win-resize--se').boundingBox();
  if (!grip) throw new Error('no resize grip');
  await page.mouse.move(grip.x + 8, grip.y + 8);
  await page.mouse.down();
  await page.mouse.move(grip.x - 40, grip.y - 30, { steps: 5 });
  await page.mouse.up();
  const resized = await page.locator('.coop-terminal').boundingBox();
  expect(Math.round((resized?.width ?? 0) - (moved?.width ?? 0))).toBeLessThan(-20);
  expect(Math.round((resized?.height ?? 0) - (moved?.height ?? 0))).toBeLessThan(-10);

  await page.locator('.coop-head-actions button').first().click();
  await expect(page.locator('.coop-terminal')).not.toHaveClass(/is-expanded/);

  await coop(page, '/help');
  await expect(page.locator('.coop-terminal')).toContainText('/add <kind>');
  await expect(page.locator('.coop-terminal')).toContainText('/models');
  await expect(page.locator('.coop-terminal')).toContainText('/agents');

  await coop(page, '/clear');
  await expect(page.locator('.coop-line')).toHaveCount(0);
  await coop(page, '/exit');
  await expect(page.locator('.coop-terminal')).toHaveCount(0);
});

test('accepts uploaded context and commits config edits', async ({ page }) => {
  await resetStudio(page);
  await openProject(page, 'Project Brief');
  await page.locator('.brief-page-section[aria-label="Context"] input[type="file"]').setInputFiles({
    name: 'notes.md',
    mimeType: 'text/markdown',
    buffer: Buffer.from('# Notes\nClay and cream.'),
  });
  await expect(page.locator('.attach-chip')).toHaveCount(1);
  await closeProject(page);

  await openProject(page, 'Config');
  await page.locator('.config-add input[aria-label="New config key"]').fill('OPENAI_KEY');
  await page.locator('.config-add button[type="submit"]').click();
  await expect(page.locator('.config-item-key code').last()).toContainText('OPENAI_KEY');
  await closeProject(page);

  await openProject(page, 'History');
  await expect(page.locator('.history-row').first()).toContainText('Config: add OPENAI_KEY');
});

test('a new test case starts yellow and turns green after a run', async ({ page }) => {
  await resetStudio(page);
  await openProject(page, 'Tests');
  await page.locator('.tests-new-btn').click();
  await page.locator('.test-modal-form input').first().fill('Confirms within a second');
  await page.locator('.test-modal-form textarea').fill('A valid booking shows the confirmation card immediately.');
  await page.locator('.test-modal-actions button[type="submit"]').click();
  await expect(page.locator('.test-case')).toHaveCount(7);
  await closeProject(page);
  await expect(page.locator('.test-node--stale')).toHaveCount(7);

  await openProject(page, 'Tests');
  await page.locator('.run-tests-btn').click();
  await expect(page.locator('.test-summary')).toContainText('7/7 passed', { timeout: 10_000 });
  await closeProject(page);
  await expect(page.locator('.test-node--pass')).toHaveCount(7);
});

test('new project opens the Project Brief and spawns blocks after generating', async ({ page }) => {
  await resetStudio(page);
  await page.locator('.project-menu > button').click();
  await page.locator('.project-menu-list button', { hasText: 'New project' }).click();

  await expect(page.locator('.project-modal-head h3')).toHaveText('Project Brief');
  await expect(page.locator('.brief-field--idea textarea')).toHaveValue('');
  await expect(page.locator('.brief-field').nth(1).locator('textarea')).toHaveValue('');
  await expect(page.locator('.brief-field').nth(2).locator('textarea')).toHaveValue('');

  await page.locator('.brief-field--idea textarea').fill('A booking page for a neighborhood pottery studio');
  await page.locator('.brief-field').nth(1).locator('textarea').fill('Small classes are hard to fill');
  await page.locator('.brief-field').nth(2).locator('textarea').fill('Local hobbyists');
  await page.locator('.brief-commit-btn').click();
  await expect(page.locator('.project-modal')).toHaveCount(0);
  // Committing compiles the best direction automatically — no direction picker.
  await expect(page.locator('.block-card')).toHaveCount(4, { timeout: 10_000 });
  await expect(page.locator('.stage-tab.is-active')).toContainText('Preview');
  await expect(page.locator('.stage-tab', { hasText: 'Designs' })).toBeVisible();
  await expect(page.locator('.topbar-project .project-name')).toHaveText('Kiln & Co.');

  // After the first commit the brief is locked.
  await openProject(page, 'Project Brief');
  await expect(page.locator('.brief-locked-note')).toBeVisible();
  await expect(page.locator('.brief-field--idea textarea')).toHaveAttribute('readonly', '');
  await closeProject(page);

  await page.locator('.project-menu > button').click();
  await expect(page.locator('.project-menu-label', { hasText: 'Projects' })).toBeVisible();
  await expect(page.locator('.project-menu-project')).toHaveCount(2);
});

test('project menu windows open while the stage is collapsed', async ({ page }) => {
  await resetStudio(page);
  await page.locator('.stage-status').dblclick();
  await expect(page.locator('.stage--collapsed')).toBeVisible();

  await openProject(page, 'Project Brief');
  await expect(page.locator('.project-modal-head h3')).toHaveText('Project Brief');
  await expect(page.locator('.brief-page')).toBeVisible();
  await closeProject(page);

  await openProject(page, 'Production plan');
  await expect(page.locator('.project-modal-head h3')).toHaveText('Production plan');
  await closeProject(page);

  await expect(page.locator('.stage--collapsed')).toBeVisible();
});

test('direction count is a 0–5 slider and 0 compiles straight from the brief', async ({ page }) => {
  await resetStudio(page);
  // The starter project is committed (locked brief) — start a fresh project first.
  await page.locator('.project-menu > button').click();
  await page.locator('.project-menu-list button', { hasText: 'New project' }).click();
  await expect(page.locator('.project-modal-head h3')).toHaveText('Project Brief');

  const slider = page.locator('[data-direction-count]');
  await expect(slider).toHaveAttribute('min', '0');
  await expect(slider).toHaveAttribute('max', '5');
  await expect(page.locator('.brief-commit-btn')).toHaveText(/Commit brief/);
  await expect(page.locator('.brief-page')).not.toContainText('Generate 3 directions');

  await page.locator('.brief-field--idea textarea').fill('A booking page for a neighborhood pottery studio');
  await slider.fill('0');
  await expect(page.locator('.count-value')).toHaveText('0');
  await expect(page.locator('.brief-count-note')).toBeVisible();

  await page.locator('.brief-commit-btn').click();
  await expect(page.locator('.project-modal')).toHaveCount(0);
  await expect(page.locator('.block-card')).toHaveCount(4, { timeout: 10_000 });
  await expect(page.locator('.topbar-project .project-name')).toHaveText('Kiln & Co.');

  await openProject(page, 'Project Brief');
  await expect(page.locator('.brief-locked-note')).toBeVisible();
  await closeProject(page);

  await openProject(page, 'History');
  await expect(page.locator('.history-row').first()).toContainText('Brief committed');
  await closeProject(page);
});

test('brief UI design section accepts inspiration links and reference images', async ({ page }) => {
  await resetStudio(page);
  await openProject(page, 'Project Brief');

  await page.getByLabel('Design inspiration link').fill('stripe.com');
  await page.locator('.brief-design-section .hint-link-form button[type="submit"]').click();
  await expect(page.locator('.brief-design-section .hint-link-chip')).toHaveCount(1);

  await page.locator('.brief-design-section input[type="file"]').setInputFiles({
    name: 'mood.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=',
      'base64',
    ),
  });
  await expect(page.locator('.brief-design-section .attach-chip--design')).toHaveCount(1);
  await closeProject(page);

  await page.locator('.stage-tab', { hasText: 'Designs' }).click();
  await expect(page.locator('.hint-link-chip')).toHaveCount(1);
});
