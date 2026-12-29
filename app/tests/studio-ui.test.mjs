// Studio 3001 UI contract tests (studio-ui block): shell deck rail, command palette,
// shortcuts, Studio guide, and the one-shot Project Brief commit + lock.
// Covers contract cases t-shell-deck and t-brief-lock.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const appRoot = dirname(here);
const read = (rel) => readFileSync(join(appRoot, rel), 'utf8');

const app = read('src/App.tsx');
const palette = read('src/components/CommandPalette.tsx');
const shortcuts = read('src/components/ShortcutSheet.tsx');
const guide = read('src/components/StudioGuide.tsx');
const brief = read('src/components/ProjectBrief.tsx');
const dataConfig = read('src/data/config.ts');
const styles = read('src/styles.css');
const e2e = read('tests/e2e.spec.ts');

test('t-shell-deck: Studio 3001 shell opens tools from deck rail and command palette', () => {
  // Deck rail: every Studio tool is a docked deck entry with its keyboard shortcut.
  const deckBlock = app.slice(app.indexOf('const deckTools'), app.indexOf('const openTool'));
  for (const id of ['preview', 'designs', 'tests', 'code', 'docs', 'history', 'plan', 'brief', 'config']) {
    assert.ok(deckBlock.includes(`id: '${id}'`), `deck rail includes ${id}`);
  }
  assert.match(app, /deck-rail-btn/);
  assert.match(app, /<CommandPalette/);
  assert.match(app, /<ShortcutSheet/);
  assert.match(app, /<StudioGuide/);

  // Command palette: tools, actions, blocks and Ask AI groups.
  assert.match(palette, /group: 'Tools'/);
  assert.match(palette, /group: 'Actions'/);
  assert.match(palette, /group: 'Add block'/);
  assert.match(palette, /group: 'AI Co-op'/);
  assert.match(palette, /aria-label="Command palette"/);

  // Keyboard model: ⌘K palette, ? shortcuts, G guide, Esc dismiss.
  assert.match(app, /event\.key\.toLowerCase\(\) === 'k'/);
  assert.match(app, /event\.key === '\?'/);
  assert.match(app, /key === 'g'/);
  assert.match(app, /event\.key === 'Escape'/);
  assert.match(shortcuts, /\['⌘K \/ Ctrl K', 'Command palette'\]/);
  assert.match(shortcuts, /\['\?', 'Keyboard shortcuts'\]/);
  assert.match(shortcuts, /\['G', 'Studio guide'\]/);
  assert.match(guide, /title: 'Start here'/);
  assert.match(guide, /title: 'How it works'/);
  assert.match(guide, /title: 'Your screen'/);

  // Selected direction tokens: dark ink shell, orange accent, sage stage, soft radius, compact.
  for (const hex of ['#0b1211', '#15201e', '#1a2724', '#f3efe5', '#7d948d', '#ff6b3d', '#d64b3c']) {
    assert.ok(styles.toLowerCase().includes(hex), `styles.css defines ${hex}`);
  }
  assert.match(styles, /--stage: #e3ede8/);
  const study = read('designs/studio-3001/css/tokens.css');
  assert.match(study, /--ink-950: #0b1211/);
  assert.match(study, /--orange: #ff6b3d/);

  // The Playwright e2e suite covers the same shell behaviour.
  assert.match(e2e, /test\('Studio 3001 shell: deck rail tools, command palette and shortcuts'/);
});

test('t-brief-lock: Brief commits once and locks after first commit', () => {
  // Project brief form fields match the AppSpec (name, idea, problem, audience, direction_count).
  assert.match(brief, /data-testid="brief-app-name"/);
  assert.match(brief, /data-testid="project-brief"/);
  assert.match(brief, /data-direction-count/);
  assert.match(brief, /min=\{DIRECTION_MIN\}/);
  assert.match(brief, /max=\{DIRECTION_MAX\}/);
  assert.match(dataConfig, /export const DIRECTION_MIN = 0;/);
  assert.match(dataConfig, /export const DIRECTION_MAX = 5;/);

  // Commit brief + lock after first commit: read-only fields, disabled controls, locked note.
  assert.match(brief, /Commit brief/);
  assert.match(brief, /Brief locked after commit/);
  assert.match(brief, /readOnly=\{locked\}/);
  assert.match(brief, /disabled=\{locked\}/);
  assert.ok(brief.includes("className={`brief-page${locked ? ' is-locked' : ''}`}"), 'brief page toggles is-locked');
  assert.match(app, /locked: briefCommitted/);
  assert.match(app, /setBriefCommitted\(true\)/);
  assert.match(app, /useState\(initial\.briefCommitted\)/);

  // 0 directions compiles straight from the brief.
  assert.match(brief, /Compiles straight from the brief/);

  // e2e coverage for the brief lock and the 0–5 direction slider.
  assert.match(e2e, /brief-locked-note/);
  assert.match(e2e, /direction count is a 0–5 slider and 0 compiles straight from the brief/);
});
