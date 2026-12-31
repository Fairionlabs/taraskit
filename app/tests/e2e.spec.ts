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

const TOOL_LABELS: Record<string, string> = {
  'Project Brief': 'Project Brief',
  Config: 'Config',
  Tests: 'Tests',
  Docs: 'Docs',
  History: 'History',
  'Production plan': 'Production plan',
  'Open in editor': 'Code',
};

async function openProject(page: import('@playwright/test').Page, label: string) {
  if (label === 'Open project…') {
    await page.locator('.project-switch-btn').click();
    await page.locator('.project-popover button', { hasText: 'Open project…' }).click();
  } else if (TOOL_LABELS[label]) {
    await page.locator(`.deck-rail-btn[aria-label="${TOOL_LABELS[label]}"]`).click();
  } else {
    await page.locator('.project-switch-btn').click();
    await page.locator('.project-popover button', { hasText: label }).click();
  }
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

function fnvHash(text: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(36).padStart(7, '0');
}

interface PseudocodeStore {
  posts: string[];
  files: Record<string, unknown>;
  delayMs?: number;
}

/** Mock a connected orchestrator whose code manifest is ready (for inspector/code-state tests). */
async function mockOrchestratorWithCode(
  page: import('@playwright/test').Page,
  projectId: string,
  manifest: Record<string, unknown>,
  files: unknown[] = [],
  pseudocodeStore: PseudocodeStore | null = null,
) {
  await page.route('http://127.0.0.1:4317/**', async (route) => {
    const url = new URL(route.request().url());
    const method = route.request().method();
    if (url.pathname === '/health') return route.fulfill({ json: { ok: true, mode: 'opencode', agent: 'taraskit-coop' } });
    if (url.pathname === '/api/projects') return route.fulfill({ json: { projects: [] } });
    if (url.pathname.endsWith('/code') && method === 'GET') {
      return route.fulfill({ json: { manifest, contractHash: null, files } });
    }
    if (url.pathname.endsWith('/pseudocode') && method === 'GET') {
      return route.fulfill({ json: { files: pseudocodeStore?.files ?? {} } });
    }
    if (url.pathname.endsWith('/pseudocode') && method === 'POST') {
      const body = route.request().postDataJSON() as { file?: string; content?: string };
      if (!pseudocodeStore || !body?.file) return route.fulfill({ status: 400, json: { error: 'file required' } });
      if (pseudocodeStore.delayMs) await new Promise((resolve) => setTimeout(resolve, pseudocodeStore.delayMs));
      pseudocodeStore.posts.push(body.file);
      const entry = {
        text: `1. Regenerated steps for ${body.file}\n2. Done`,
        sourceHash: fnvHash(body.content ?? ''),
        generatedAt: Date.now(),
        engine: 'scripted',
      };
      pseudocodeStore.files[body.file] = entry;
      return route.fulfill({ json: { ok: true, entry } });
    }
    if (url.pathname.endsWith('/health') && url.pathname !== '/health') {
      return route.fulfill({
        json: {
          health: {
            aligned: 'aligned',
            boot: 'stopped',
            schema: 'ready',
            tests: { status: 'none', passed: 0, failed: 0 },
            orphans: { count: 0, files: [] },
            git: { state: 'clean' },
          },
        },
      });
    }
    if (url.pathname.endsWith('/run') && method === 'GET') return route.fulfill({ json: { run: { status: 'stopped', logs: [] } } });
    if (url.pathname.endsWith('/deploy') && method === 'GET') return route.fulfill({ json: { deploy: { status: 'none' } } });
    if (url.pathname.endsWith('/run/tests') && method === 'GET') return route.fulfill({ json: { run: null } });
    if (url.pathname.endsWith('/tests') && method === 'GET') return route.fulfill({ json: { tests: null } });
    if (url.pathname.endsWith('/history') && method === 'GET') return route.fulfill({ json: { entries: [] } });
    if (url.pathname.endsWith('/session') && method === 'GET') {
      return route.fulfill({ json: { projectId, busy: false, events: [], metrics: null } });
    }
    if (url.pathname.endsWith('/contract') && method === 'GET') return route.fulfill({ status: 404, json: { error: 'no contract' } });
    return route.fulfill({ status: 200, json: { ok: true } });
  });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(900);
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
  // Studio 3001: blocks live in the left rail flyout.
  await page.locator('[aria-label="Toggle blocks palette"]').click();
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
  // Blueprint block collapses and expands from its header.
  const blueprintToggle = page.locator('.inspector-collapse-head');
  await expect(blueprintToggle).toHaveAttribute('aria-expanded', 'true');
  await blueprintToggle.click();
  await expect(blueprintToggle).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('.inspector .code-snippet')).toHaveCount(0);
  await blueprintToggle.click();
  await expect(page.locator('.inspector .code-snippet')).toContainText('store.reservations');
  await page.locator('.inspector-btn', { hasText: 'View in blueprint' }).click();
  await expect(page.locator('.project-modal-head h3')).toHaveText('Project editor');
  await expect(page.locator('.code-row.is-highlighted').first()).toBeVisible();
  await closeProject(page);
});

test('block inspector is the same in full screen: View code enabled and opens focused', async ({ page }) => {
  await mockOrchestratorWithCode(page, 'proj-fs-inspector', {
    status: 'ready',
    files: [{ path: 'src/app.js', size: 40 }],
    agent: 'scripted',
  });

  // Normal canvas: View code is enabled when app code exists.
  await page.locator('[data-block="storage"]').click();
  await expect(page.locator('.inspector-btn--primary')).toBeEnabled();
  await page.locator('.inspector .icon-btn').click();

  // Full screen: same inspector props — View code is enabled and opens the editor focused on the block.
  await page.locator('[aria-label="View program graph in full screen"]').click();
  await expect(page.locator('.graph-fullscreen')).toBeVisible();
  await page.locator('.graph-fullscreen [data-block="storage"]').click();
  await expect(page.locator('.graph-fullscreen .inspector h3')).toHaveText('Reservation store');
  await expect(page.locator('.graph-fullscreen .inspector-btn--primary')).toBeEnabled();
  await page.locator('.graph-fullscreen .inspector-btn--primary').click();
  await expect(page.locator('.graph-fullscreen')).toHaveCount(0);
  await expect(page.locator('.project-modal-head h3')).toHaveText('Project editor');
  await closeProject(page);
});

test('block inspector keeps actions visible when "Code lives in" is long', async ({ page }) => {
  const locations = Array.from({ length: 24 }, (_, index) => ({
    file: `src/very/deep/generated/folder/block-file-${index + 1}.tsx`,
    start: index * 10 + 1,
    end: index * 10 + 9,
  }));
  await mockOrchestratorWithCode(page, 'proj-long-code-map', {
    status: 'ready',
    files: [{ path: 'src/app.tsx', size: 40 }],
    agent: 'scripted',
    blockMap: { storage: locations },
  });

  const assertActionsVisible = async (scope: string) => {
    await expect(page.locator(`${scope}.inspector-code-files`)).toBeVisible();
    // Code locations scroll with the panel content, not pushing the action row out.
    await expect(page.locator(`${scope}.inspector-scroll .inspector-code-files`)).toBeVisible();
    const actions = page.locator(`${scope}.inspector-actions`);
    await expect(actions).toBeVisible();
    const box = await actions.boundingBox();
    expect(box).not.toBeNull();
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(900);
    await page.locator(`${scope}.inspector-btn`, { hasText: 'View in blueprint' }).click();
    await expect(page.locator('.graph-fullscreen')).toHaveCount(0);
    await expect(page.locator('.project-modal-head h3')).toHaveText('Project editor');
    await closeProject(page);
  };

  // Regular view.
  await page.locator('[data-block="storage"]').click();
  await assertActionsVisible('');
  await page.locator('.inspector .icon-btn').click();

  // Full screen.
  await page.locator('[aria-label="View program graph in full screen"]').click();
  await expect(page.locator('.graph-fullscreen')).toBeVisible();
  await page.locator('.graph-fullscreen [data-block="storage"]').click();
  await assertActionsVisible('.graph-fullscreen ');
});

test('View code shows code even when a block maps to many files', async ({ page }) => {
  const files = Array.from({ length: 12 }, (_, index) => {
    const path = `src/very/deep/generated/folder/block-file-${index + 1}.tsx`;
    return {
      path,
      size: 140,
      content: Array.from({ length: 20 }, (_, line) => `const line${line + 1} = ${line + 1};`).join('\n'),
    };
  });
  const blockMap = {
    storage: files.flatMap((file) => [
      { file: file.path, start: 1, end: 3 },
      { file: file.path, start: 10, end: 12 },
    ]),
  };
  await mockOrchestratorWithCode(
    page,
    'proj-long-code-files',
    { status: 'ready', files: files.map(({ path, size }) => ({ path, size })), agent: 'scripted', blockMap },
    files,
  );

  await page.locator('[data-block="storage"]').click();
  await page.locator('.inspector-btn--primary').click();
  await expect(page.locator('.project-modal-head h3')).toHaveText('Project editor');
  await expect(page.locator('[data-testid="app-code-view"]')).toBeVisible();

  // Chips are grouped by file (two ranges → one chip) and capped: 12 files → 6 visible + "+6 more files".
  const chips = page.locator('.app-code-location');
  await expect(chips).toHaveCount(6);
  await expect(page.locator('[data-testid="app-code-locations-toggle"]')).toHaveText('+6 more files');
  await expect(page.locator('.app-code-locations')).toContainText('1–3, 10–12');

  // The code area stays visible and scrollable instead of being pushed out by the chip bar.
  const scroll = page.locator('.app-code-scroll');
  const scrollBox = await scroll.boundingBox();
  expect(scrollBox).not.toBeNull();
  expect(scrollBox?.height ?? 0).toBeGreaterThan(120);
  expect((scrollBox?.y ?? 0) + (scrollBox?.height ?? 0)).toBeLessThanOrEqual(900);
  await expect(page.locator('.app-code-line').first()).toBeVisible();

  // Expanding shows every file chip (bounded by its own scroll), and a chip jumps to its file.
  await page.locator('[data-testid="app-code-locations-toggle"]').click();
  await expect(chips).toHaveCount(12);
  await expect(page.locator('[data-testid="app-code-locations-toggle"]')).toHaveText('Show fewer');
  const locationsBox = await page.locator('.app-code-locations').boundingBox();
  expect(locationsBox?.height ?? 0).toBeLessThanOrEqual(80);
  await chips.filter({ hasText: 'block-file-9.tsx' }).click();
  await expect(page.locator('.code-filename')).toContainText('block-file-9.tsx');
  await expect(page.locator('.app-code-scroll')).toContainText('const line10 = 10;');
});

test('View code generates pseudocode on demand, marks it outdated and regenerates on request', async ({ page }) => {
  const fileA = 'src/a.tsx';
  const fileB = 'src/b.tsx';
  const contentA = 'export function A() {\n  return 1;\n}\n';
  const contentB = 'export function B() {\n  return 2;\n}\n';
  const files = [
    { path: fileA, size: contentA.length, content: contentA },
    { path: fileB, size: contentB.length, content: contentB },
  ];
  const store: PseudocodeStore = {
    posts: [],
    delayMs: 300,
    files: {
      [fileA]: { text: '1. Old cached step', sourceHash: 'oldhash', generatedAt: 1, engine: 'scripted' },
    },
  };
  await mockOrchestratorWithCode(
    page,
    'proj-pseudocode',
    {
      status: 'ready',
      files: files.map(({ path, size }) => ({ path, size })),
      agent: 'scripted',
      blockMap: {
        storage: [
          { file: fileA, start: 1, end: 3 },
          { file: fileB, start: 1, end: 3 },
        ],
      },
    },
    files,
    store,
  );

  await page.locator('[data-block="storage"]').click();
  await page.locator('.inspector-btn--primary').click();
  await expect(page.locator('[data-testid="app-code-view"]')).toBeVisible();
  await expect(page.locator('.app-code-scroll')).toContainText('export function A()');

  // Cached pseudocode opens without calling the AI; changed code marks it outdated (no auto-regenerate).
  const toggle = page.locator('[data-testid="pseudocode-toggle"]');
  await expect(toggle).toContainText('Pseudocode');
  await toggle.click();
  await expect(page.locator('[data-testid="pseudocode-view"]')).toContainText('Old cached step');
  await expect(page.locator('[data-testid="pseudocode-stale"]')).toContainText('Outdated — code changed');
  expect(store.posts).toHaveLength(0);

  // Regenerate on request shows a visible loading banner, updates the cache and clears the outdated badge.
  await page.locator('[data-testid="pseudocode-regenerate"]').click();
  await expect(page.locator('[data-testid="pseudocode-loading"]')).toBeVisible();
  await expect(page.locator('[data-testid="pseudocode-view"]')).toContainText(`Regenerated steps for ${fileA}`, {
    timeout: 10_000,
  });
  await expect(page.locator('[data-testid="pseudocode-loading"]')).toHaveCount(0);
  await expect(page.locator('[data-testid="pseudocode-stale"]')).toHaveCount(0);
  expect(store.posts).toEqual([fileA]);

  // Toggle back to code and to pseudocode again: cached, no extra generation.
  await expect(toggle).toContainText('Code');
  await toggle.click();
  await expect(page.locator('.app-code-scroll')).toContainText('export function A()');
  await toggle.click();
  await expect(page.locator('[data-testid="pseudocode-view"]')).toContainText(`Regenerated steps for ${fileA}`);
  expect(store.posts).toEqual([fileA]);

  // Another file with no cache lands on code first, then generates on first click.
  await page.locator('.app-code-location', { hasText: 'b.tsx' }).click();
  await expect(page.locator('.app-code-scroll')).toContainText('export function B()');
  await expect(toggle).toContainText('Pseudocode');
  await toggle.click();
  await expect(page.locator('[data-testid="pseudocode-view"]')).toContainText(`Regenerated steps for ${fileB}`, {
    timeout: 10_000,
  });
  expect(store.posts).toEqual([fileA, fileB]);
  await expect(page.locator('[data-testid="pseudocode-stale"]')).toHaveCount(0);
});

test('block inspector stays inside the viewport and scrolls on narrow screens', async ({ page }) => {
  await resetStudio(page);
  await page.setViewportSize({ width: 1024, height: 600 });
  await page.locator('[data-block="storage"]').click();

  // The floating inspector never extends below the viewport, so its actions stay reachable.
  const box = await page.locator('.inspector').boundingBox();
  expect(box).not.toBeNull();
  expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(600);
  const actions = await page.locator('.inspector-actions').boundingBox();
  expect((actions?.y ?? 0) + (actions?.height ?? 0)).toBeLessThanOrEqual(600);

  // Its content scrolls inside the panel and the actions remain visible.
  const scroll = page.locator('.inspector-scroll');
  const before = await scroll.evaluate((el) => ({ scrollTop: el.scrollTop, scrollHeight: el.scrollHeight, clientHeight: el.clientHeight }));
  expect(before.scrollHeight).toBeGreaterThan(before.clientHeight);
  await scroll.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  expect(await scroll.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);

  await page.locator('.inspector-btn', { hasText: 'View in blueprint' }).click();
  await expect(page.locator('.project-modal-head h3')).toHaveText('Project editor');
});

test('double-click collapses and expands sections', async ({ page }) => {
  await resetStudio(page);
  await page.locator('[aria-label="Toggle blocks palette"]').click();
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
  await page.locator('[aria-label="Toggle blocks palette"]').click();
  await page.locator('.palette-item', { hasText: 'API' }).click();
  await page.locator('[aria-label="Toggle blocks palette"]').click();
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

test('AI Co-op switches between build and plan mode', async ({ page }) => {
  await resetStudio(page);
  await page.locator('.topbar-btn--coop').click();
  const toggle = page.locator('[data-testid="coop-mode-toggle"]');
  await expect(toggle).toContainText('Build');

  // Plan mode is read-only: mutating slash commands and natural-language edits are blocked.
  await toggle.click();
  await expect(toggle).toContainText('Plan');
  await expect(page.locator('.coop-terminal')).toHaveClass(/is-plan/);
  await coop(page, '/add modifier PDF export --role "Renders a PDF receipt"');
  await expect(page.locator('.coop-line--error').last()).toContainText('Plan mode is read-only');
  await expect(page.locator('[data-block="pdf-export"]')).toHaveCount(0);

  await coop(page, 'add a cache block');
  await expect(page.locator('.coop-terminal')).toContainText('proposal only; nothing changed');
  await expect(page.locator('[data-block="cache"]')).toHaveCount(0);

  // /build switches back; mutations apply.
  await coop(page, '/build');
  await expect(toggle).toContainText('Build');
  await coop(page, '/add modifier PDF export --role "Renders a PDF receipt"');
  await expect(page.locator('.coop-line--success').last()).toContainText('Added pdf-export', { timeout: 10_000 });
  await expect(page.locator('[data-block="pdf-export"]')).toBeVisible();

  // Tab toggles the mode when the command palette is closed, and the mode persists per project.
  const input = page.getByLabel('AI Co-op command');
  await input.focus();
  await input.press('Tab');
  await expect(toggle).toContainText('Plan');
  await page.reload({ waitUntil: 'networkidle' });
  await page.locator('.topbar-btn--coop').click();
  await expect(page.locator('[data-testid="coop-mode-toggle"]')).toContainText('Plan');
});

test('AI Co-op /config and /tune edit config keys and tuning bars from the terminal', async ({ page }) => {
  await resetStudio(page);
  await page.locator('.topbar-btn--coop').click();
  await expect(page.locator('[data-testid="coop-status"]')).toBeVisible();
  await expect(page.locator('.coop-prompt')).toContainText('build');

  // /config list shows the generated keys.
  await coop(page, '/config');
  await expect(page.locator('.coop-line--output').last()).toContainText('STRIPE_SECRET_KEY', { timeout: 10_000 });

  // /config add creates a custom key; /config set edits it.
  await coop(page, '/config add PAYMENTS_WEBHOOK_SECRET --provider Stripe --env production --note "Webhook signing"');
  await expect(page.locator('.coop-line--success').last()).toContainText('Added config key PAYMENTS_WEBHOOK_SECRET', {
    timeout: 10_000,
  });
  await coop(page, '/config set PAYMENTS_WEBHOOK_SECRET --provider "Stripe Billing" --env preview');
  await expect(page.locator('.coop-line--success').last()).toContainText('Updated config key PAYMENTS_WEBHOOK_SECRET', {
    timeout: 10_000,
  });

  // /tune sets a tuning bar (debounced retune).
  await coop(page, '/tune security 80');
  await expect(page.locator('.coop-line--success').last()).toContainText('Security bar → 80', { timeout: 10_000 });

  // Config window lists the custom key with its edited provider.
  await page.locator('.topbar-btn--coop').click();
  await openProject(page, 'Config');
  await expect(page.locator('.config-item', { hasText: 'PAYMENTS_WEBHOOK_SECRET' })).toContainText('Stripe Billing');
  await closeProject(page);

  // Plan mode blocks /config changes and /tune, but /config list still works.
  await page.locator('.topbar-btn--coop').click();
  await coop(page, '/plan');
  await expect(page.locator('.coop-prompt')).toContainText('plan');
  await coop(page, '/config add BLOCKED_KEY');
  await expect(page.locator('.coop-line--error').last()).toContainText('Plan mode is read-only');
  await coop(page, '/tune security 20');
  await expect(page.locator('.coop-line--error').last()).toContainText('Plan mode is read-only');
  await coop(page, '/config');
  await expect(page.locator('.coop-line--output').last()).toContainText('PAYMENTS_WEBHOOK_SECRET');
  await coop(page, '/config remove PAYMENTS_WEBHOOK_SECRET');
  await expect(page.locator('.coop-line--error').last()).toContainText('Plan mode is read-only');

  // Ctrl+L clears the transcript like a terminal.
  const input = page.getByLabel('AI Co-op command');
  await input.focus();
  await input.press('Control+l');
  await expect(page.locator('.coop-line')).toHaveCount(0);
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
  await page.locator('.project-switch-btn').click();
  await page.locator('.project-popover button', { hasText: 'New project' }).click();

  await expect(page.locator('.project-modal-head h3')).toHaveText('Project Brief');
  // A brand-new project has no placeholder graph/UI/tests before the brief is set up.
  await expect(page.locator('[data-testid="setup-state"]')).toHaveAttribute('data-setup-status', 'none');
  await expect(page.locator('.block-card')).toHaveCount(0);
  await expect(page.locator('.brief-field--idea textarea')).toHaveValue('');
  await expect(page.locator('.brief-field').nth(1).locator('textarea')).toHaveValue('');
  await expect(page.locator('.brief-field').nth(2).locator('textarea')).toHaveValue('');

  await page.locator('.brief-field--idea textarea').fill('A booking page for a neighborhood pottery studio');
  await page.locator('.brief-field').nth(1).locator('textarea').fill('Small classes are hard to fill');
  await page.locator('.brief-field').nth(2).locator('textarea').fill('Local hobbyists');
  await page.locator('.brief-commit-btn').click();
  await expect(page.locator('.project-modal')).toHaveCount(0);
  // While setting up, the graph/UI show a fuzzy working state instead of placeholder blocks.
  await expect(page.locator('[data-testid="setup-state"]')).toHaveAttribute('data-setup-status', 'working');
  await expect(page.locator('[data-testid="stage-setup"]')).toHaveAttribute('data-setup-status', 'working');
  // Committing compiles the best direction automatically — no direction picker.
  await expect(page.locator('.block-card')).toHaveCount(4, { timeout: 10_000 });
  await expect(page.locator('.stage-tab.is-active')).toContainText('Preview');
  await expect(page.locator('.stage-tab', { hasText: 'Designs' })).toBeVisible();
  // Without an app name, the project falls back to its generated project ID.
  await expect(page.locator('.topbar-project .project-name')).toHaveText(/^proj-/);

  // New projects start with no generic tests — the Test menu shows an empty state.
  await openProject(page, 'Tests');
  await expect(page.locator('.test-case')).toHaveCount(0);
  await expect(page.locator('[data-testid="tests-empty"]')).toContainText('No tests yet');
  await closeProject(page);

  // After the first commit the brief is locked.
  await openProject(page, 'Project Brief');
  await expect(page.locator('.brief-locked-note')).toBeVisible();
  await expect(page.locator('.brief-field--idea textarea')).toHaveAttribute('readonly', '');
  await closeProject(page);

  await page.locator('.project-switch-btn').click();
  await expect(page.locator('.project-popover')).toBeVisible();
  await expect(page.locator('.project-menu-label', { hasText: 'Projects' })).toBeVisible();
  await expect(page.locator('.project-menu-project')).toHaveCount(2);
  await expect(page.locator('.project-popover button', { hasText: 'Open project…' })).toBeVisible();
});

test('project tools reopen the deck even when the stage is collapsed', async ({ page }) => {
  await resetStudio(page);
  await page.locator('.stage-status').dblclick();
  await expect(page.locator('.stage--collapsed')).toBeVisible();

  await openProject(page, 'Project Brief');
  await expect(page.locator('.project-modal-head h3')).toHaveText('Project Brief');
  await expect(page.locator('.brief-page')).toBeVisible();
  await closeProject(page);
  await expect(page.locator('.stage--collapsed')).toHaveCount(0);

  await page.locator('.stage-status').dblclick();
  await expect(page.locator('.stage--collapsed')).toBeVisible();
  await openProject(page, 'Production plan');
  await expect(page.locator('.project-modal-head h3')).toHaveText('Production plan');
  await closeProject(page);
  await expect(page.locator('.stage--collapsed')).toHaveCount(0);
});

test('direction count is a 0–5 slider and 0 compiles straight from the brief', async ({ page }) => {
  await resetStudio(page);
  // The starter project is committed (locked brief) — start a fresh project first.
  await page.locator('.project-switch-btn').click();
  await page.locator('.project-popover button', { hasText: 'New project' }).click();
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
  await expect(page.locator('.topbar-project .project-name')).toHaveText(/^proj-/);

  await openProject(page, 'Project Brief');
  await expect(page.locator('.brief-locked-note')).toBeVisible();
  await closeProject(page);

  await openProject(page, 'History');
  await expect(page.locator('.history-row').first()).toContainText('Brief committed');
  await closeProject(page);
});

test('optional app name on a new project becomes the project name', async ({ page }) => {
  await resetStudio(page);
  await page.locator('.project-switch-btn').click();
  await page.locator('.project-popover button', { hasText: 'New project' }).click();
  await expect(page.locator('.project-modal-head h3')).toHaveText('Project Brief');
  await page.locator('[data-testid="brief-app-name"]').fill('Twist Tac Toe');
  await page.locator('.brief-field--idea textarea').fill('Tic tac toe with twist modes');
  await page.locator('.brief-commit-btn').click();
  await expect(page.locator('.project-modal')).toHaveCount(0);
  await expect(page.locator('.block-card')).toHaveCount(4, { timeout: 10_000 });
  await expect(page.locator('.topbar-project .project-name')).toHaveText('Twist Tac Toe');
  await page.locator('.project-switch-btn').click();
  await expect(page.locator('.project-menu-project', { hasText: 'Twist Tac Toe' })).toBeVisible();
  await expect(page.locator('.project-menu-project', { hasText: 'Twist Tac Toe' })).toContainText('current');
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
  // A reference link supplies a whole-design reading, not only colours.
  await expect(page.locator('.hint-cue-profile')).toContainText('Read as:');
  await expect(page.locator('.hint-cue-profile')).toContainText('developer-finance');
});

test('design directions are four distinct concepts and palettes', async ({ page }) => {
  await resetStudio(page);
  await page.locator('.stage-tab', { hasText: 'Designs' }).click();
  const cards = page.locator('[data-design-card]');
  await expect(cards).toHaveCount(4);

  const accents = await page.locator('.design-swatches code').allTextContents();
  expect(new Set(accents).size).toBe(4);

  const ideas = await page.locator('.design-essence').allTextContents();
  expect(ideas.filter((text) => text.trim().length > 20)).toHaveLength(4);
  expect(new Set(ideas).size).toBe(4);

  const layouts = await page.locator('.design-thumb').evaluateAll((nodes) =>
    nodes.map((node) => [...node.classList].find((name) => name.startsWith('design-thumb--') && !name.includes('density')) ?? ''),
  );
  expect(new Set(layouts).size).toBeGreaterThanOrEqual(3);

  await page.locator('.stage-tab', { hasText: 'Preview' }).click();
  await expect(page.locator('.site').first()).toHaveClass(/site--density-(airy|compact)/);
});

test('App Model preview runs entities, flows, roles and jobs; model tests are generated', async ({ page }) => {
  await resetStudio(page);
  const model = {
    entities: [
      { id: 'projects', name: 'Project', fields: [{ id: 'name', label: 'Name', type: 'text', required: true }] },
      {
        id: 'tasks',
        name: 'Task',
        tenantScoped: true,
        fields: [
          { id: 'title', label: 'Title', type: 'text', required: true },
          { id: 'status', label: 'Status', type: 'enum', required: true, options: ['todo', 'doing', 'done'] },
          { id: 'project', label: 'Project', type: 'relation', required: true, relation: { entity: 'projects', kind: 'one' } },
          { id: 'assignee', label: 'Assignee', type: 'email' },
        ],
      },
    ],
    flows: [
      {
        id: 'create_task',
        label: 'Create task',
        input: [
          { id: 'title', label: 'Title', type: 'text', required: true },
          { id: 'project_id', label: 'Project', type: 'text', required: true },
        ],
        steps: [
          { op: 'validate', fields: ['title', 'project_id'] },
          { op: 'create', entity: 'tasks' },
        ],
        output: { entity: 'tasks', message: 'Task created' },
      },
      {
        id: 'complete_task',
        label: 'Complete task',
        input: [{ id: 'task_id', label: 'Task', type: 'text', required: true }],
        steps: [
          { op: 'read', entity: 'tasks' },
          { op: 'update', entity: 'tasks', field: 'status', value: 'done' },
        ],
        output: { message: 'Task completed' },
      },
      {
        id: 'remind_due',
        label: 'Remind due tasks',
        steps: [
          { op: 'read', entity: 'tasks' },
          { op: 'notify', target: 'email' },
        ],
        output: { message: 'Reminders sent' },
      },
    ],
    views: [
      { id: 'task_list', label: 'Tasks', kind: 'list', entity: 'tasks', fields: ['title', 'status'], roles: ['admin', 'member'], actions: ['complete_task'] },
      { id: 'task_form', label: 'New task', kind: 'form', entity: 'tasks', fields: ['title', 'project'], roles: ['admin', 'member'], actions: ['create_task'] },
    ],
    roles: [
      { id: 'admin', name: 'Admin', views: ['task_list', 'task_form'], actions: ['create_task', 'complete_task'] },
      { id: 'member', name: 'Member', views: ['task_list', 'task_form'], actions: ['complete_task'] },
    ],
    jobs: [{ id: 'reminder', label: 'Daily reminder', trigger: 'schedule', schedule: '0 8 * * *', flow: 'remind_due' }],
    integrations: [],
  };
  await page.evaluate((value) => {
    const snap = JSON.parse(localStorage.getItem('taraskit:project:v1') || '{}');
    snap.model = value;
    snap.optional = { ...(snap.optional || {}), auth: { source: 'manual' }, queue: { source: 'manual' } };
    // Simulate AI-authored project-specific tests (no generic defaults are auto-added anymore).
    snap.tests = [
      ...value.entities.map((entity) => ({
        id: `model-entity-${entity.id}`,
        label: `Entity ${entity.name} is defined`,
        target: 'storage',
        kind: 'contract',
        expectation: `Entity ${entity.id} has valid fields.`,
        origin: 'generated',
        enabled: true,
      })),
      ...value.flows.map((flow) => ({
        id: `model-flow-${flow.id}`,
        label: `Flow: ${flow.label}`,
        target: 'processing',
        kind: 'unit',
        expectation: `Running ${flow.id} succeeds with sample input.`,
        origin: 'generated',
        enabled: true,
      })),
      ...value.roles.map((role) => ({
        id: `model-role-${role.id}`,
        label: `Role: ${role.name}`,
        target: 'ui',
        kind: 'contract',
        expectation: `${role.name} only sees its allowed views and actions.`,
        origin: 'generated',
        enabled: true,
      })),
      ...value.jobs.map((job) => ({
        id: `model-job-${job.id}`,
        label: `Job: ${job.label}`,
        target: 'queue',
        kind: 'integration',
        expectation: `${job.id} runs flow ${job.flow}.`,
        origin: 'generated',
        enabled: true,
      })),
    ];
    localStorage.setItem('taraskit:project:v1', JSON.stringify(snap));
  }, model);
  await page.reload({ waitUntil: 'networkidle' });

  // Multi-view preview replaces the simple form preview.
  await expect(page.locator('[data-testid="model-preview"]')).toBeVisible();
  await expect(page.locator('[data-model-view]')).toHaveCount(2);
  await page.locator('[data-model-view="task_form"]').click();
  await page.locator('.mp-form input').nth(0).fill('Fix the boiler');
  await page.locator('.mp-form input').nth(1).fill('Project 1');
  await page.locator('.mp-form button[type="submit"]').click();
  await expect(page.locator('.mp-message')).toContainText('Task created');
  await page.locator('[data-model-view="task_list"]').click();
  await expect(page.locator('[data-model-record]')).toHaveCount(4);
  await page.locator('[data-model-job]').click();
  await expect(page.locator('.mp-log')).toContainText('notify');

  // Model tests appear in the test bench and pass against the interpreter.
  await openProject(page, 'Tests');
  await expect(page.locator('.test-case')).toHaveCount(8);
  await page.locator('.run-tests-btn').click();
  await expect(page.locator('.test-summary')).toContainText('8/8 passed', { timeout: 10_000 });

  // Each test case exposes its executable test code (including model tests).
  await page.locator('[data-test-case="model-flow-create_task"] .test-case-actions button').first().click();
  await expect(page.locator('[data-testid="test-code"]')).toContainText("runFlow(state, 'create_task'");
  await page.locator('.test-modal-head .icon-btn').click();
});

test('agent-authored design prototype takes priority over generic model preview', async ({ page }) => {
  await resetStudio(page);
  await page.waitForFunction(() => Boolean(localStorage.getItem('taraskit:project:v1')));
  await page.evaluate(() => {
    const snap = JSON.parse(localStorage.getItem('taraskit:project:v1') || '{}');
    snap.model = {
      entities: [
        { id: 'projects', name: 'Project', fields: [{ id: 'name', label: 'Name', type: 'text', required: true }] },
        { id: 'tasks', name: 'Task', fields: [{ id: 'title', label: 'Title', type: 'text', required: true }] },
      ],
      flows: [{ id: 'create_task', label: 'Create task', steps: [{ op: 'create', entity: 'tasks' }] }],
      views: [
        { id: 'task_list', label: 'Tasks', kind: 'list', entity: 'tasks', fields: ['title'] },
        { id: 'task_form', label: 'New task', kind: 'form', entity: 'tasks', fields: ['title'] },
      ],
      roles: [],
      jobs: [],
      integrations: [],
    };
    snap.designId = 'studio-3001';
    snap.designDirections = [
      {
        id: 'studio-3001',
        name: 'Ink Shell',
        essence: 'Real shell',
        tags: ['dark'],
        layout: 'split',
        radius: 'soft',
        display: 'sans',
        density: 'compact',
        bg: '#0b1211',
        card: '#15201e',
        ink: '#f3efe5',
        accent: '#ff6b3d',
        soft: '#1a2724',
        muted: '#7d948d',
        danger: '#d64b3c',
        dark: true,
        prototype: {
          summary: 'Real shell prototype',
          primaryKind: 'dashboard',
          interaction: ['open deck'],
          sections: [
            { id: 'deck', kind: 'tabs', title: 'Right deck tools', items: [{ label: 'Preview', value: 'Live app' }, { label: 'Tests', value: 'App tests' }] },
          ],
        },
      },
    ];
    localStorage.setItem('taraskit:project:v1', JSON.stringify(snap));
  });
  await page.reload({ waitUntil: 'networkidle' });
  await expect(page.locator('[data-testid="preview-app"]')).toBeVisible();
  await expect(page.locator('[data-testid="preview-app"]')).toHaveAttribute('data-prototype', 'dashboard');
  await expect(page.locator('[data-testid="model-preview"]')).toHaveCount(0);
  await expect(page.locator('.proto-section--tabs')).toContainText('Right deck tools');
  await expect(page.locator('.proto-tabs button')).toHaveCount(2);
});

test('viewing a design prototype does not select it; selection is explicit', async ({ page }) => {
  await resetStudio(page);
  await page.locator('.stage-tab', { hasText: 'Designs' }).click();
  const selected = page.locator('.design-card.is-selected');
  const initialId = await selected.getAttribute('data-design-card');
  const other = page.locator(`[data-design-card]:not([data-design-card="${initialId}"])`).first();
  const otherId = await other.getAttribute('data-design-card');
  const third = page.locator(`[data-design-card]:not([data-design-card="${initialId}"]):not([data-design-card="${otherId}"])`).first();
  const thirdName = (await third.locator('.design-name').innerText()).trim();

  // Viewing another design opens the full-page prototype without changing the selection.
  await other.locator('.design-view-btn').first().click();
  await expect(page.locator('.design-fullpage')).toBeVisible();
  await page.locator('.dfp-close').click();
  await expect(page.locator('.design-fullpage')).toHaveCount(0);
  await expect(page.locator('.design-card.is-selected')).toHaveAttribute('data-design-card', initialId);

  // Reopen, switch the viewed design in the overlay switcher — still not selected.
  await other.locator('.design-view-btn').first().click();
  await expect(page.locator('.design-fullpage')).toBeVisible();
  await page.locator('.dfp-switcher button', { hasText: thirdName }).click();
  await expect(page.locator('.dfp-title h2')).toHaveText(thirdName);
  await expect(page.locator('[data-testid="use-this-design"]')).toBeVisible();
  await page.locator('.dfp-close').click();
  await expect(page.locator('.design-card.is-selected')).toHaveAttribute('data-design-card', initialId);

  // Selecting is explicit via "Use this design".
  await other.locator('.design-view-btn').first().click();
  await page.locator('[data-testid="use-this-design"]').click();
  await expect(page.locator('[data-testid="use-this-design"]')).toHaveCount(0);
  await page.locator('.dfp-close').click();
  await expect(page.locator('.design-card.is-selected')).toHaveAttribute('data-design-card', otherId);
});

test('AI Co-op autocompletes slash commands with the keyboard', async ({ page }) => {
  await resetStudio(page);
  await page.locator('.topbar-btn--coop').click();
  const input = page.getByLabel('AI Co-op command');
  await input.fill('/he');
  const suggestions = page.locator('[data-testid="coop-suggest"]');
  await expect(suggestions).toBeVisible();
  await expect(suggestions).toContainText('/help');
  await input.press('Tab');
  await expect(input).toHaveValue('/help');
  await expect(suggestions).toHaveCount(0);
  await input.press('Enter');
  await expect(page.locator('.coop-terminal')).toContainText('/add <kind>', { timeout: 10_000 });
});

test('the header, editor and preview say clearly when code is not generated and how to scaffold it', async ({ page }) => {
  await resetStudio(page);

  // One app-code status control in the header — no generate buttons per block.
  const codeBtn = page.locator('[data-testid="code-status-btn"]');
  await expect(codeBtn).toContainText('Code not generated');
  await expect(page.getByRole('button', { name: /generate app code/i })).toHaveCount(0);

  // Preview is the blueprint runtime, labelled as such, pointing to /code.
  await expect(page.locator('[data-testid="preview-code-note"]')).toContainText('Blueprint preview');
  await expect(page.locator('[data-testid="preview-code-note"]')).toContainText('code not generated');
  await expect(page.locator('[data-testid="preview-code-note"]')).toContainText('/code');

  // Inspector calls it a blueprint block and does NOT carry code generation controls.
  await page.locator('[data-block="storage"]').click();
  await expect(page.locator('.inspector')).toContainText('Blueprint block');
  await expect(page.locator('.inspector')).not.toContainText('Generate app code');
  await expect(page.locator('.inspector-btn--primary')).toContainText('View code');
  await expect(page.locator('.inspector-btn--primary')).toBeDisabled();
  await page.locator('.inspector-btn', { hasText: 'View in blueprint' }).click();

  // Editor: prominent status + blueprint filename + no generate button.
  await expect(page.locator('[data-testid="code-status"]')).toContainText('Code not generated');
  await expect(page.locator('[data-testid="code-status"]')).toContainText('/code in AI Co-op');
  await expect(page.locator('.code-filename')).toContainText('Blueprint · taraskit.tsr');
  await expect(page.locator('.code-status-btn')).toHaveCount(0);
  await closeProject(page);
});

test('AI Co-op /code command is offered by autocomplete', async ({ page }) => {
  await resetStudio(page);
  await page.locator('.topbar-btn--coop').click();
  const input = page.getByLabel('AI Co-op command');
  await input.fill('/cod');
  await expect(page.locator('[data-testid="coop-suggest"]')).toContainText('/code');
  await input.press('Tab');
  await expect(input).toHaveValue('/code');
  await input.press('Enter');
  await expect(page.locator('.coop-terminal')).toContainText('needs the orchestrator', { timeout: 10_000 });
});

test('Open project picker can open a workspace folder by path', async ({ page }) => {
  const contract = {
    schemaVersion: '0.2.0',
    brief: { name: 'Local Folder App', idea: 'App from a folder on disk', problem: '', audience: '', directionCount: 3 },
    app: {
      title: 'Local Folder App',
      kicker: 'Local',
      headline: 'Local folder app',
      description: 'Loaded from a workspace folder.',
      ctaLabel: 'Go',
      formTitle: 'Go',
      submitLabel: 'Submit',
      successTitle: 'Done',
      successBody: 'Thanks {name} — {reference}.',
      itemsLabel: 'Items',
      items: [{ id: 'item-1', title: 'First item', subtitle: '', meta: '', price: 0, capacity: 5 }],
      fields: [{ id: 'name', label: 'Name', type: 'text', required: true }],
      storage: { collection: 'records', label: 'records', unit: 'records', seedCount: 0 },
      processing: { verb: 'save', summary: 'Saves a record', rules: [], priceFromItem: false, capacityFromItem: true, referencePrefix: 'TS' },
      io: { inbound: 'Form', outbound: 'Email', outboundDetail: 'Sent after submit' },
      output: { kind: 'confirmation', label: 'Confirmation' },
      theme: 'clay',
      motif: 'spark',
      tags: [],
    },
    blocks: { custom: [], overrides: {}, enabled: {}, removed: [] },
    tuning: { performance: 50, speed: 50, reliability: 50, concurrency: 50, cost: 50, security: 50, observability: 50, consistency: 50 },
    design: { designId: 'workbench', hints: { accent: null, background: null, text: null, surface: null, inspiration: [] }, directions: [], references: [] },
    config: [],
    tests: { cases: [], runMode: 'demand' },
    context: { attachments: [], links: [] },
  };
  let openedDir = '';
  await page.route('http://127.0.0.1:4317/**', async (route) => {
    const url = new URL(route.request().url());
    const method = route.request().method();
    if (url.pathname === '/health') return route.fulfill({ json: { ok: true, mode: 'opencode', agent: 'taraskit-coop' } });
    if (url.pathname === '/api/projects' && method === 'GET') return route.fulfill({ json: { projects: [] } });
    if (url.pathname === '/api/workspaces/register' && method === 'POST') {
      const body = route.request().postDataJSON() as { dir?: string };
      openedDir = body?.dir ?? '';
      return route.fulfill({
        json: { ok: true, projectId: 'local-folder-app', title: 'Local Folder App', workspaceDir: openedDir, contract },
      });
    }
    if (url.pathname.endsWith('/run') && method === 'GET') return route.fulfill({ json: { run: { status: 'stopped', logs: [] } } });
    if (url.pathname.endsWith('/run/tests') && method === 'GET') return route.fulfill({ json: { run: null } });
    if (url.pathname.endsWith('/code') && method === 'GET') return route.fulfill({ json: { manifest: { status: 'none', files: [] }, contractHash: null, files: [] } });
    if (url.pathname.endsWith('/tests') && method === 'GET') return route.fulfill({ json: { tests: null } });
    if (url.pathname.endsWith('/history') && method === 'GET') return route.fulfill({ json: { entries: [] } });
    if (url.pathname.endsWith('/session') && method === 'GET') return route.fulfill({ json: { projectId: 'local-folder-app', busy: false, events: [], metrics: null } });
    if (url.pathname.endsWith('/contract') && method === 'GET') return route.fulfill({ status: 404, json: { error: 'no contract' } });
    return route.fulfill({ status: 200, json: { ok: true } });
  });

  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(900);

  await page.locator('.project-switch-btn').click();
  await page.locator('.project-popover button', { hasText: 'Open project…' }).click();
  await expect(page.locator('[data-testid="project-picker"]')).toBeVisible();
  await page.locator('[data-testid="workspace-path-input"]').fill('/tmp/my-local-app');
  await page.locator('[data-testid="workspace-path-open"]').click();
  await expect(page.locator('.project-modal')).toHaveCount(0);
  await expect(page.locator('.topbar-project .project-name')).toHaveText('Local Folder App');
  expect(openedDir).toBe('/tmp/my-local-app');
});

test('project switch popover shows projects and an Open project picker', async ({ page }) => {
  await resetStudio(page);
  await page.locator('.project-switch-btn').click();
  await expect(page.locator('.project-popover')).toBeVisible();
  await expect(page.locator('.project-menu-label', { hasText: 'Projects' })).toBeVisible();
  expect(await page.locator('.project-menu-project').count()).toBeGreaterThan(0);
  await page.locator('.project-popover button', { hasText: 'Open project…' }).click();
  await expect(page.locator('.project-modal-head h3')).toHaveText('Open project');
  await expect(page.locator('[data-testid="project-picker"]')).toBeVisible();
  expect(await page.locator('.project-picker-row').count()).toBeGreaterThan(0);
  await page.getByLabel('Search projects').fill('zzz-no-match');
  await expect(page.locator('.project-picker-empty')).toContainText('No projects match');
  await page.locator('.project-modal-head .icon-btn').click();
});

test('complex brief infers a system and shows the system graph with drill-down and runtime override', async ({ page }) => {
  await resetStudio(page);
  await page.locator('.project-switch-btn').click();
  await page.locator('.project-popover button', { hasText: 'New project' }).click();
  await expect(page.locator('.project-modal-head h3')).toHaveText('Project Brief');
  await page
    .locator('.brief-field--idea textarea')
    .fill('A multi-tenant SaaS platform with a React frontend, Node backend and PostgreSQL database');
  await page.locator('.brief-commit-btn').click();
  await expect(page.locator('.project-modal')).toHaveCount(0);
  await expect(page.locator('[data-testid="setup-state"]')).toHaveAttribute('data-setup-status', 'working');

  await expect(page.locator('[data-testid="system-view"]')).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('[data-system-node]')).toHaveCount(4);
  await expect(page.locator('.system-edge-label')).toHaveCount(4);
  await expect(page.locator('[data-testid="system-constraints"]')).toContainText('Database access only through backend');
  await expect(page.locator('[data-system-tree-item]')).toHaveCount(8);

  // Drill into Backend → child blocks (authn, tenant resolution, authz).
  await page.locator('[data-open-block="backend"]').click();
  await expect(page.locator('[data-testid="system-view"]')).toHaveAttribute('data-view-parent', 'backend');
  await expect(page.locator('[data-system-node]')).toHaveCount(3);
  await page.locator('[data-system-root]').click();
  await expect(page.locator('[data-system-node]')).toHaveCount(4);

  // Complex apps default to the Cloudflare D1 target; runtime override changes config keys.
  await page.locator('[data-system-node="database"]').click();
  await expect(page.locator('[data-testid="inspector-system"]')).toContainText('recommended');
  await expect(page.locator('[data-testid="runtime-select"]')).toHaveValue('SQLite');
  await expect(page.locator('.inspector')).toContainText('D1_DATABASE_ID');
  await page.locator('[data-testid="runtime-select"]').selectOption('PostgreSQL');
  await page.locator('[data-testid="hosting-select"]').selectOption('External provider');
  await expect(page.locator('.inspector')).toContainText('DATABASE_URL');
  await expect(page.locator('.inspector')).toContainText('developer');
});

test('AI Co-op system commands connect blocks, add constraints and override runtime', async ({ page }) => {
  await resetStudio(page);
  await page.locator('.project-switch-btn').click();
  await page.locator('.project-popover button', { hasText: 'New project' }).click();
  await page
    .locator('.brief-field--idea textarea')
    .fill('A multi-tenant SaaS platform with a React frontend, Node backend and PostgreSQL database');
  await page.locator('.brief-commit-btn').click();
  await expect(page.locator('[data-testid="system-view"]')).toBeVisible({ timeout: 10_000 });

  await page.locator('.topbar-btn--coop').click();
  await coop(page, '/constraint All writes are audited');
  await expect(page.locator('[data-testid="system-constraints"]')).toContainText('All writes are audited');

  await coop(page, '/runtime database SQLite | Cloudflare D1');
  await page.locator('[data-system-node="database"]').click();
  await expect(page.locator('[data-testid="runtime-select"]')).toHaveValue('SQLite');
  await expect(page.locator('[data-testid="hosting-select"]')).toHaveValue('Cloudflare D1');
  await page.locator('.inspector .icon-btn').click();

  // A connection that violates the boundary constraint is caught by /validate.
  await coop(page, '/connect frontend database SQL');
  await expect(page.locator('.coop-terminal')).toContainText('Connected frontend → database (SQL)');
  await coop(page, '/validate');
  await expect(page.locator('.coop-line--error')).toContainText('Database access only through backend');
});

test('live app preview runs the generated app and app tests are visible', async ({ page }) => {
  const projectId = 'proj-live-test';
  const runner = {
    status: 'running',
    port: 4999,
    url: 'http://127.0.0.1:4999/',
    apiUrl: 'http://127.0.0.1:4999/api',
    mode: 'node',
    logs: [{ time: Date.now(), stream: 'stdout', text: '[runner] listening on http://127.0.0.1:4999' }],
  };
  await page.route('http://127.0.0.1:4317/**', async (route) => {
    const url = new URL(route.request().url());
    const method = route.request().method();
    if (url.pathname === '/health') {
      return route.fulfill({ json: { ok: true, mode: 'opencode', agent: 'taraskit-coop' } });
    }
    if (url.pathname === '/api/projects') return route.fulfill({ json: { projects: [] } });
    if (url.pathname.endsWith('/run') && method === 'GET') return route.fulfill({ json: { run: runner } });
    if (url.pathname.endsWith('/run') && method === 'POST') return route.fulfill({ json: { ok: true, run: runner } });
    if (url.pathname.endsWith('/health') && url.pathname !== '/health') {
      return route.fulfill({
        json: {
          health: {
            aligned: 'aligned',
            boot: 'running',
            schema: 'ready',
            tests: { status: 'pass', passed: 2, failed: 0, ranAt: Date.now() },
            orphans: { count: 0, files: [] },
            git: { state: 'clean', lastCommit: 'abc1234', message: 'code: align app' },
            checkedAt: Date.now(),
          },
        },
      });
    }
    if (url.pathname.endsWith('/deploy') && method === 'GET') return route.fulfill({ json: { deploy: { status: 'none' } } });
    if (url.pathname.endsWith('/run/tests') && method === 'GET') return route.fulfill({ json: { run: null } });
    if (url.pathname.endsWith('/run/tests') && method === 'POST') {
      return route.fulfill({
        json: {
          ok: true,
          run: {
            ranAt: Date.now(),
            passed: 2,
            failed: 0,
            skipped: 0,
            command: 'node --test tests/model.test.mjs',
            output: 'ok 1 - health\nok 2 - flow',
            results: [
              { id: 'app-health', label: 'Worker health endpoint responds', status: 'pass', durationMs: 12 },
              { id: 'app-flow', label: 'Flow create_task works', status: 'pass', durationMs: 9 },
            ],
          },
        },
      });
    }
    if (url.pathname.endsWith('/code') && method === 'GET') {
      return route.fulfill({
        json: {
          manifest: { status: 'ready', files: [{ path: 'backend/worker.js', size: 120 }], agent: 'scripted' },
          contractHash: null,
          files: [],
        },
      });
    }
    if (url.pathname.endsWith('/tests') && method === 'GET') return route.fulfill({ json: { tests: null } });
    if (url.pathname.endsWith('/history') && method === 'GET') return route.fulfill({ json: { entries: [] } });
    if (url.pathname.endsWith('/session') && method === 'GET') {
      return route.fulfill({ json: { projectId, busy: false, events: [], metrics: null } });
    }
    if (url.pathname.endsWith('/contract') && method === 'GET') {
      return route.fulfill({ status: 404, json: { error: 'no contract' } });
    }
    return route.fulfill({ status: 200, json: { ok: true } });
  });
  await page.route('http://127.0.0.1:4999/**', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><html><body><h1>Live generated app</h1><p id="status">real worker</p></body></html>',
    }),
  );

  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(900);

  await expect(page.locator('[data-testid="app-health"]')).toContainText('Aligned: aligned');
  await expect(page.locator('[data-testid="app-health"] [data-health="boot"]')).toContainText('Boot: running');
  await expect(page.locator('[data-testid="app-health"] [data-health="schema"]')).toContainText('Schema: ready');
  await expect(page.locator('[data-testid="app-health"] [data-health="tests"]')).toContainText('Tests: pass 2/2');
  await expect(page.locator('[data-testid="app-health"] [data-health="orphans"]')).toContainText('Orphans: 0');
  await expect(page.locator('[data-testid="app-health"] [data-health="git"]')).toContainText('Git: clean');
  await page.locator('[data-testid="preview-mode-live"]').click();
  await expect(page.locator('[data-testid="live-app-frame"]')).toBeVisible({ timeout: 10_000 });
  const frame = page.frameLocator('[data-testid="live-app-frame"]');
  await expect(frame.locator('h1')).toHaveText('Live generated app');
  await expect(page.locator('[data-testid="runner-logs"]')).toContainText('listening on http://127.0.0.1:4999');

  await openProject(page, 'Tests');
  await expect(page.locator('[data-testid="app-tests"]')).toContainText('App tests');
  await page.locator('[data-testid="run-app-tests"]').click();
  await expect(page.locator('[data-testid="app-tests"]')).toContainText('2/2 passed', { timeout: 10_000 });
  await expect(page.locator('[data-testid="app-tests"]')).toContainText('Flow create_task works');
});

test('preview can share the generated app to Workers and shows the public link', async ({ page }) => {
  const projectId = 'proj-deploy-test';
  let deployState: any = { status: 'none' };
  await page.route('http://127.0.0.1:4317/**', async (route) => {
    const url = new URL(route.request().url());
    const method = route.request().method();
    if (url.pathname === '/health') return route.fulfill({ json: { ok: true, mode: 'opencode', agent: 'taraskit-coop' } });
    if (url.pathname === '/api/projects') return route.fulfill({ json: { projects: [] } });
    if (url.pathname.endsWith('/run') && method === 'GET') return route.fulfill({ json: { run: { status: 'stopped', logs: [] } } });
    if (url.pathname.endsWith('/run/tests') && method === 'GET') return route.fulfill({ json: { run: null } });
    if (url.pathname.endsWith('/deploy') && method === 'GET') return route.fulfill({ json: { deploy: deployState } });
    if (url.pathname.endsWith('/deploy') && method === 'POST') {
      deployState = {
        status: 'ready',
        url: 'https://taraskit-tool-library-ab12.rasha.workers.dev',
        workerName: 'taraskit-tool-library-ab12',
        deployedAt: Date.now(),
        logs: ['Uploaded taraskit-tool-library-ab12', 'Deployed to https://taraskit-tool-library-ab12.rasha.workers.dev'],
      };
      return route.fulfill({ json: { ok: true, deploy: deployState } });
    }
    if (url.pathname.endsWith('/deploy') && method === 'DELETE') {
      deployState = { status: 'none' };
      return route.fulfill({ json: { ok: true, deploy: deployState } });
    }
    if (url.pathname.endsWith('/health') && url.pathname !== '/health') {
      return route.fulfill({
        json: {
          health: {
            aligned: 'aligned',
            boot: 'stopped',
            schema: 'not-required',
            tests: { status: 'none', passed: 0, failed: 0 },
            orphans: { count: 0, files: [] },
            git: { state: 'clean' },
            checkedAt: Date.now(),
          },
        },
      });
    }
    if (url.pathname.endsWith('/code') && method === 'GET') {
      return route.fulfill({
        json: {
          manifest: { status: 'ready', files: [{ path: 'worker.js', size: 80 }], agent: 'scripted' },
          contractHash: null,
          files: [],
        },
      });
    }
    if (url.pathname.endsWith('/tests') && method === 'GET') return route.fulfill({ json: { tests: null } });
    if (url.pathname.endsWith('/history') && method === 'GET') return route.fulfill({ json: { entries: [] } });
    if (url.pathname.endsWith('/session') && method === 'GET') {
      return route.fulfill({ json: { projectId, busy: false, events: [], metrics: null } });
    }
    if (url.pathname.endsWith('/contract') && method === 'GET') return route.fulfill({ status: 404, json: { error: 'no contract' } });
    return route.fulfill({ status: 200, json: { ok: true } });
  });

  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(900);

  await page.locator('[data-testid="preview-mode-live"]').click();
  await expect(page.locator('[data-testid="deploy-controls"]')).toBeVisible();
  await page.locator('[data-testid="deploy-controls"] button', { hasText: 'Share' }).click();
  await expect(page.locator('[data-testid="deploy-controls"] .deploy-link')).toHaveAttribute(
    'href',
    'https://taraskit-tool-library-ab12.rasha.workers.dev',
  );
  await expect(page.locator('[data-testid="deploy-controls"] .deploy-link')).toContainText('Share link');
  await page.locator('[data-testid="deploy-controls"] button', { hasText: 'Remove' }).click();
  await expect(page.locator('[data-testid="deploy-controls"] button', { hasText: 'Share' })).toBeVisible();
});

test('system blocks are the single source of truth for target, strategy and config', async ({ page }) => {
  await resetStudio(page);
  await page.evaluate(() => {
    const snap = JSON.parse(localStorage.getItem('taraskit:project:v1') || '{}');
    snap.customBlocks = [
      {
        id: 'frontend',
        kind: 'interface',
        label: 'Frontend',
        role: 'Web app',
        audience: 'human',
        channel: 'ui',
        runtime: 'React',
        hosting: 'Cloudflare Pages',
        owns: ['UI'],
        rules: [],
        ports: [],
      },
      {
        id: 'backend',
        kind: 'processor',
        label: 'Backend',
        role: 'API',
        runtime: 'Node.js',
        hosting: 'Cloudflare Workers',
        owns: ['logic'],
        rules: [],
        ports: [],
      },
      {
        id: 'database',
        kind: 'store',
        label: 'Database',
        role: 'Data',
        runtime: 'SQLite',
        hosting: 'Cloudflare D1',
        owns: ['data'],
        rules: [],
        ports: [],
      },
    ];
    snap.config = [
      ...(snap.config || []),
      {
        id: 'config-database',
        key: 'DATABASE_URL',
        provider: 'Neon Postgres',
        env: 'production',
        note: 'stale generated key',
        origin: 'generated',
        edited: false,
      },
    ];
    localStorage.setItem('taraskit:project:v1', JSON.stringify(snap));
  });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(500);

  await openProject(page, 'Open in editor');
  await expect(page.locator('.code-row', { hasText: '// target' }).first()).toContainText('workers · d1');
  await closeProject(page);

  await openProject(page, 'Config');
  await expect(page.locator('.config-item', { hasText: 'D1_DATABASE_ID' })).toHaveCount(1);
  await expect(page.locator('.config-item', { hasText: 'DATABASE_URL' })).toHaveCount(0);
  await closeProject(page);

  await openProject(page, 'Production plan');
  await expect(page.locator('.project-modal')).toContainText('Single D1 database');
  await expect(page.locator('.project-modal')).not.toContainText('Time-partitioned + read replica');
  await closeProject(page);
});

test('Studio guide icon opens ADHD-friendly docs and closes with Esc', async ({ page }) => {
  await resetStudio(page);
  await page.locator('[aria-label="Open Studio guide"]').click();
  await expect(page.locator('[data-testid="studio-guide"]')).toBeVisible();
  await expect(page.locator('.guide-main-head h3')).toHaveText('Start here');
  await expect(page.locator('.guide-progress')).toHaveText('1 / 8');
  await expect(page.locator('.guide-steps li').first()).toContainText('New project');

  await page.locator('.guide-nav-btn', { hasText: 'Behind the scenes' }).click();
  await expect(page.locator('.guide-main-head h3')).toHaveText('Behind the scenes');
  await expect(page.locator('.guide-cards')).toContainText('Brief seed');

  await page.locator('.guide-next').click();
  await expect(page.locator('.guide-main-head h3')).toHaveText('Live app & tests');
  await expect(page.locator('.guide-code')).toContainText('wrangler');

  await page.keyboard.press('Escape');
  await expect(page.locator('[data-testid="studio-guide"]')).toHaveCount(0);

  // G shortcut reopens the guide.
  await page.keyboard.press('g');
  await expect(page.locator('[data-testid="studio-guide"]')).toBeVisible();
  await page.locator('.guide-close').click();
  await expect(page.locator('[data-testid="studio-guide"]')).toHaveCount(0);
});

test('Studio 3001 shell: deck rail tools, command palette and shortcuts', async ({ page }) => {
  await resetStudio(page);

  // Deck rail opens existing tools inside the right deck pane (same content/controls).
  await page.locator('.deck-rail-btn[aria-label="Tests"]').click();
  await expect(page.locator('.project-modal-head h3')).toHaveText('Tests');
  await expect(page.locator('.test-case')).toHaveCount(6);
  await closeProject(page);

  await page.locator('.deck-rail-btn[aria-label="Project Brief"]').click();
  await expect(page.locator('.project-modal-head h3')).toHaveText('Project Brief');
  await expect(page.locator('.brief-page')).toBeVisible();
  await closeProject(page);

  // Blocks live in the left rail flyout; it can be pinned in-flow so it never covers the graph.
  await page.locator('[aria-label="Toggle blocks palette"]').click();
  await expect(page.locator('.block-flyout .palette')).toBeVisible();
  await page.locator('[aria-label="Pin blocks menu"]').click();
  await expect(page.locator('.studio')).toHaveClass(/is-palette-pinned/);
  const pinnedFlyout = await page.locator('.block-flyout').boundingBox();
  const pinnedCanvas = await page.locator('.canvas-col').boundingBox();
  expect(pinnedFlyout && pinnedCanvas && pinnedFlyout.x + pinnedFlyout.width <= pinnedCanvas.x + 1).toBeTruthy();
  // Pinned left side does not stop the right deck from collapsing to its rail.
  await page.locator('.deck-rail-btn[aria-label="Preview"]').click();
  await expect(page.locator('.deck')).toHaveClass(/is-collapsed/);
  const collapsedDeck = await page.locator('.deck').boundingBox();
  expect(collapsedDeck && collapsedDeck.width <= 60).toBeTruthy();
  await page.locator('.deck-rail-btn[aria-label="Preview"]').click();
  await expect(page.locator('.deck')).not.toHaveClass(/is-collapsed/);
  await page.locator('[aria-label="Unpin blocks menu"]').click();
  await expect(page.locator('.studio')).not.toHaveClass(/is-palette-pinned/);
  await page.locator('[aria-label="Toggle blocks palette"]').click();
  await expect(page.locator('.block-flyout')).toHaveCount(0);

  // Command palette (Ctrl/Cmd+K) runs existing tools.
  await page.keyboard.press('Control+k');
  await expect(page.locator('[data-testid="command-palette"]')).toBeVisible();
  await page.locator('#cmd-input').fill('Tests');
  await page.locator('#cmd-input').press('Enter');
  await expect(page.locator('.project-modal-head h3')).toHaveText('Tests');
  await closeProject(page);

  // Shortcut sheet.
  await page.keyboard.press('?');
  await expect(page.locator('[data-testid="shortcut-sheet"]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-testid="shortcut-sheet"]')).toHaveCount(0);

  // Rail icons toggle the deck for every tool, including Preview and Designs.
  await page.locator('.deck-rail-btn[aria-label="Designs"]').click();
  await expect(page.locator('.stage-tab.is-active')).toContainText('Designs');
  await page.locator('.deck-rail-btn[aria-label="Designs"]').click();
  await expect(page.locator('.deck')).toHaveClass(/is-collapsed/);
  await page.locator('.deck-rail-btn[aria-label="Designs"]').click();
  await expect(page.locator('.deck')).not.toHaveClass(/is-collapsed/);
  await page.locator('.deck-rail-btn[aria-label="Preview"]').click();
  await page.locator('.deck-rail-btn[aria-label="Preview"]').click();
  await expect(page.locator('.deck')).toHaveClass(/is-collapsed/);
  await page.locator('.deck-rail-btn[aria-label="Preview"]').click();
  await expect(page.locator('.deck')).not.toHaveClass(/is-collapsed/);

  // Keyboard shortcuts actually work.
  await page.keyboard.press('t');
  await expect(page.locator('.project-modal-head h3')).toHaveText('Tests');
  await page.keyboard.press('Escape');
  await expect(page.locator('.project-modal')).toHaveCount(0);
  await page.keyboard.press('d');
  await expect(page.locator('.stage-tab.is-active')).toContainText('Designs');
  await page.keyboard.press('p');
  await expect(page.locator('.stage-tab.is-active')).toContainText('Preview');
  await page.keyboard.press('b');
  await expect(page.locator('.project-modal-head h3')).toHaveText('Project Brief');
  await page.keyboard.press('Escape');
  await expect(page.locator('.project-modal')).toHaveCount(0);
  await page.keyboard.press('a');
  await expect(page.locator('.block-flyout')).toBeVisible();
  await page.keyboard.press('a');
  await expect(page.locator('.block-flyout')).toHaveCount(0);

  // Tuning pill opens the same full 8-bar bench.
  await page.locator('[data-testid="tune-pill"]').click();
  await expect(page.locator('[data-testid="tuning-panel"] .slider-row')).toHaveCount(8);
  await page.locator('[aria-label="Close tuning bench"]').click();
  await expect(page.locator('[data-testid="tune-pill"]')).toBeVisible();
});


test('code not aligned shows what changed and which blocks are impacted', async ({ page }) => {
  const projectId = 'proj-misalign-test';
  await page.route('http://127.0.0.1:4317/**', async (route) => {
    const url = new URL(route.request().url());
    const method = route.request().method();
    if (url.pathname === '/health') return route.fulfill({ json: { ok: true, mode: 'opencode', agent: 'taraskit-coop' } });
    if (url.pathname === '/api/projects') return route.fulfill({ json: { projects: [] } });
    if (url.pathname.endsWith('/code') && method === 'GET') {
      return route.fulfill({
        json: {
          manifest: {
            status: 'ready',
            generatedAt: Date.now(),
            contractHash: 'old-hash',
            agent: 'taraskit-builder',
            files: [
              { path: 'processing.js', size: 18 },
              { path: 'storage.js', size: 18 },
            ],
            blockMap: {
              processing: [{ file: 'processing.js', start: 1, end: 2, symbol: 'handler' }],
              storage: [{ file: 'storage.js', start: 1, end: 2, symbol: 'store' }],
            },
          },
          contractHash: 'current-hash',
          files: [
            { path: 'processing.js', size: 18, content: '// processing\nexport const ok = true;' },
            { path: 'storage.js', size: 18, content: '// storage\nexport const rows = [];' },
          ],
          changes: {
            changed: true,
            lines: ['block processing changed: role', 'block storage changed: runtime'],
            areas: ['blocks.processing', 'blocks.storage'],
          },
        },
      });
    }
    if (url.pathname.endsWith('/models') && method === 'GET') return route.fulfill({ json: { models: [], current: null } });
    if (url.pathname.endsWith('/run') && method === 'GET') return route.fulfill({ json: { run: { status: 'stopped', logs: [] } } });
    if (url.pathname.endsWith('/run/tests') && method === 'GET') return route.fulfill({ json: { run: null } });
    if (url.pathname.endsWith('/tests') && method === 'GET') return route.fulfill({ json: { tests: null } });
    if (url.pathname.endsWith('/history') && method === 'GET') return route.fulfill({ json: { entries: [] } });
    if (url.pathname.endsWith('/session') && method === 'GET') {
      return route.fulfill({ json: { projectId, busy: false, events: [], metrics: null } });
    }
    if (url.pathname.endsWith('/contract') && method === 'GET') return route.fulfill({ status: 404, json: { error: 'no contract' } });
    return route.fulfill({ status: 200, json: { ok: true } });
  });

  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(900);

  await expect(page.locator('[data-testid="code-status-btn"]')).toContainText('Code not aligned');
  await page.locator('[data-testid="code-status-btn"]').click();
  await expect(page.locator('.project-modal-head h3')).toHaveText('Project editor');
  await expect(page.locator('[data-testid="misalignment"]')).toBeVisible();
  await expect(page.locator('[data-testid="misalignment"]')).toContainText('What changed since the last aligned code');
  await expect(page.locator('[data-testid="misalignment"]')).toContainText('block processing changed: role');
  await expect(page.locator('[data-testid="misalignment"]')).toContainText('blocks.storage');
  await expect(page.locator('[data-impacted-block="processing"]')).toBeVisible();
  await expect(page.locator('[data-impacted-block="storage"]')).toBeVisible();

  await page.locator('[data-impacted-block="processing"]').click();
  await expect(page.locator('[data-testid="app-code-view"]')).toBeVisible();
  await expect(page.locator('.code-filename')).toContainText('processing.js');
});
