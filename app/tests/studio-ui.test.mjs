// Studio 3001 UI contract tests (studio-ui block): shell deck rail, command palette,
// shortcuts, Studio guide, the one-shot Project Brief commit + lock, Co-op build/plan mode,
// Co-op /config + /tune terminal commands, and on-demand per-file pseudocode.
// Covers contract cases t-shell-deck, t-brief-lock, t-coop-mode, t-coop-config-tune and t-pseudocode.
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

test('t-coop-mode: AI Co-op switches between build and plan mode', () => {
  const coop = read('src/lib/coop.ts');
  const terminal = read('src/components/CoopTerminal.tsx');
  const client = read('src/lib/orchestrator.ts');
  const orch = read('orchestrator/src/index.ts');

  // Parser + command palette expose build/plan mode and mark mutating verbs.
  assert.match(coop, /export type CoopMode = 'build' \| 'plan'/);
  assert.match(coop, /command: '\/plan'/);
  assert.match(coop, /command: '\/build'/);
  assert.match(coop, /export const MUTATING_VERBS/);
  assert.match(coop, /export function isMutatingVerb/);

  // Terminal: mode pill toggle, plan placeholder + Tab shortcut, is-plan styling.
  assert.match(terminal, /data-testid="coop-mode-toggle"/);
  assert.match(terminal, /onCommand\(mode === 'plan' \? '\/build' : '\/plan'\)/);
  assert.match(terminal, /event\.key === 'Tab'/);
  assert.match(terminal, /mode === 'plan' \? ' is-plan' : ''/);

  // Studio: mode state persisted per project, passed to the terminal, plan blocks mutations + codegen.
  assert.match(app, /const \[coopMode, setCoopMode\] = useState<CoopMode>/);
  assert.match(app, /taraskit:coop-mode:v1:/);
  assert.match(app, /mode=\{coopMode\}/);
  assert.match(app, /isMutatingVerb\(verb\) && coopMode === 'plan'/);
  assert.match(app, /Plan mode is read-only/);
  assert.match(app, /setProjectMode\(projectId, nextMode\)/);
  assert.match(app, /sendCoopCommand\([\s\S]*?coopMode,/);

  // Orchestrator client + server: mode in session/coop payload, /mode endpoint, plan agent + guard.
  assert.match(client, /export async function setProjectMode/);
  assert.match(client, /\/mode`/);
  assert.match(orch, /COOP_PLAN_AGENT = .*'taraskit-coop-plan'/);
  assert.match(orch, /mode: session\.mode/);
  assert.match(orch, /action === 'mode'/);
  assert.match(orch, /session\.mode === 'plan'/);
  assert.match(orch, /Plan mode is read-only — switch to build mode/);
  assert.match(orch, /Plan ready — \/build to apply/);

  // e2e covers the mode pill, read-only guard and persistence.
  assert.match(e2e, /coop-mode-toggle/);
});

test('t-coop-config-tune: Co-op /config and /tune edit config keys and tuning bars', () => {
  const coop = read('src/lib/coop.ts');
  const terminal = read('src/components/CoopTerminal.tsx');
  const config = read('src/lib/config.ts');

  // Command palette + parser expose /config (list/add/set/remove) and /tune.
  assert.match(coop, /command: '\/config'/);
  assert.match(coop, /command: '\/tune'/);
  assert.match(coop, /type: 'config'; action: 'list'/);
  assert.match(coop, /action: 'add';/);
  assert.match(coop, /action: 'set';/);
  assert.match(coop, /action: 'remove';/);
  assert.match(coop, /type: 'tune'; bar: SliderKey; value: number/);
  assert.match(coop, /'tune',/);

  // Studio executes both locally (never routed to the orchestrator), commits config + docs, retunes bars.
  assert.match(app, /'constraint', 'config', 'tune'/);
  assert.match(app, /case 'config':/);
  assert.match(app, /case 'tune':/);
  assert.match(app, /addConfigItem\(\{/);
  assert.match(app, /updateConfigItem\(entry\.id, \{ \.\.\.command\.patch, edited: true \}\)/);
  assert.match(app, /removeConfigItem\(entry\.id\)/);
  assert.match(app, /handleSliderChange\(command\.bar, command\.value\)/);
  assert.match(app, /\/config \$\{command\.action\} is blocked/);

  // Terminal polish: inline mode prompt, always-on statusline, Ctrl+L / Ctrl+C keys.
  assert.match(terminal, /coop-prompt coop-prompt--\$\{mode\}/);
  assert.match(terminal, /\{mode\} ❯/);
  assert.match(terminal, /data-testid="coop-status"/);
  assert.match(terminal, /event\.key\.toLowerCase\(\) === 'l'/);
  assert.match(terminal, /event\.key\.toLowerCase\(\) === 'c'/);
  assert.match(terminal, /coop-status-mode coop-status-mode--\$\{mode\}/);

  // Config keys stay generated from blocks/tuning/runtime; config values are never stored.
  assert.match(config, /export function buildGeneratedConfig/);
  assert.match(config, /export function mergeGeneratedConfig/);

  // e2e covers the terminal commands.
  assert.match(e2e, /\/config add/);
  assert.match(e2e, /\/tune security/);
});

test('t-pseudocode: View code generates per-file pseudocode on request', () => {
  const codeView = read('src/components/CodeView.tsx');
  const pseudocode = read('src/lib/pseudocode.ts');
  const client = read('src/lib/orchestrator.ts');
  const orch = read('orchestrator/src/index.ts');
  const stage = read('src/components/Stage.tsx');

  // Offline deterministic translator + content hash (no AI, no network).
  assert.match(pseudocode, /export function pseudocodeFromCode/);
  assert.match(pseudocode, /export function hashSource/);
  assert.match(pseudocode, /export interface PseudocodeEntry/);

  // Studio: per-file toggle in the code header; cached entry opens instantly; code changes
  // only mark it outdated (badge + Regenerate button), never regenerate automatically.
  assert.match(codeView, /data-testid="pseudocode-toggle"/);
  assert.match(codeView, /data-testid="pseudocode-view"/);
  assert.match(codeView, /data-testid="pseudocode-stale"/);
  assert.match(codeView, /Outdated — code changed/);
  assert.match(codeView, /data-testid="pseudocode-regenerate"/);
  assert.match(codeView, /data-testid="pseudocode-loading"/);
  assert.match(codeView, /Generating pseudocode for/);
  assert.match(codeView, /data-testid="pseudocode-error"/);
  assert.match(codeView, /Could not generate pseudocode/);
  assert.match(codeView, /pseudocodeStale = Boolean\(pseudocodeEntry && pseudocodeEntry\.sourceHash !== activeHash\)/);
  assert.match(codeView, /hashSource, type PseudocodeEntry, type PseudocodeMap/);
  assert.match(app, /handleGeneratePseudocode/);
  assert.match(app, /fetchPseudocode\(projectId\)/);
  assert.match(app, /pseudocodeFromCode\(file, content\)/);
  assert.match(stage, /pseudocode=\{pseudocode\}/);

  // Orchestrator client + server: per-file cache in .taraskit/pseudocode.json, one-shot AI
  // agent, scripted fallback.
  assert.match(client, /export async function fetchPseudocode/);
  assert.match(client, /export async function generatePseudocode/);
  assert.match(orch, /function pseudocodePath/);
  assert.match(orch, /'pseudocode\.json'/);
  assert.match(orch, /action === 'pseudocode'/);
  assert.match(orch, /pseudocodeFromAi/);
  assert.match(orch, /taraskit-pseudocoder/);

  // e2e covers generation on demand, stale marking and manual regenerate.
  assert.match(e2e, /pseudocode-toggle/);
  assert.match(e2e, /pseudocode-stale/);
  assert.match(e2e, /pseudocode-regenerate/);
});
