/* Shell, wiring, actions, keyboard shortcuts. */
(function () {
  const T = (window.T3001 = window.T3001 || {});
  const esc = T.esc;
  const S = () => T.state.get();
  const P = () => T.state.project();
  const app = (T.app = {});

  let paletteItems = [];
  let toastTimer = 0;

  const nowTime = () => {
    const d = new Date();
    return [d.getHours(), d.getMinutes(), d.getSeconds()].map((n) => String(n).padStart(2, '0')).join(':');
  };
  const nowHM = () => nowTime().slice(0, 5);
  const randHash = () => Math.floor(Math.random() * 0xfffffff).toString(16).padStart(7, '0').slice(0, 7);
  const slugify = (text) => String(text).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 28) || 'app';

  /* ---------------- Toast ---------------- */
  app.toast = function (message) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = message;
    el.classList.add('is-visible');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => el.classList.remove('is-visible'), 2200);
  };

  /* ---------------- Shell ---------------- */
  function shellHtml() {
    return (
      '<header class="topbar" id="topbar">' +
        '<div class="brand">' + T.logoMark(26) + '<span class="brand-word">tessera</span><span class="brand-tag">studio</span></div>' +
        '<div class="topbar-sep"></div>' +
        '<div class="project-switch" id="project-switch"></div>' +
        '<div class="topbar-spacer"></div>' +
        '<div class="topbar-chips" id="topbar-chips"></div>' +
      '</header>' +
      '<div class="shell">' +
        '<nav class="block-rail" id="block-rail" aria-label="Blocks">' +
          '<button type="button" class="rail-btn" data-action="open-flyout" title="Blocks (A)" aria-label="Open blocks">' + T.icon('grid', 16) + '</button>' +
          '<div class="rail-spacer"></div>' +
          '<button type="button" class="rail-btn" data-action="shortcuts-open" title="Keyboard shortcuts (?)" aria-label="Keyboard shortcuts">' + T.icon('keyboard', 16) + '</button>' +
        '</nav>' +
        '<div class="flyout" id="block-flyout" hidden></div>' +
        '<div class="canvas-col">' +
          '<div class="canvas" id="canvas">' +
            '<div id="canvas-view"></div>' +
            '<div id="tuning"></div>' +
            '<div class="inspector" id="inspector" hidden></div>' +
          '</div>' +
          '<section class="coop" id="coop" aria-label="AI Co-op">' +
            '<div class="coop-drawer">' +
              '<div class="coop-transcript" id="coop-transcript"></div>' +
              '<div class="coop-metrics" id="coop-metrics"></div>' +
            '</div>' +
            '<div class="coop-bar">' +
              '<span class="coop-prompt-icon">' + T.icon('terminal', 15) + '</span>' +
              '<input class="coop-input" id="coop-input" type="text" placeholder="Ask or /command…" autocomplete="off" spellcheck="false" aria-label="Ask AI Co-op" />' +
              '<span class="coop-meta"><span class="dot"></span>scripted</span>' +
              '<button type="button" class="coop-expand" data-action="coop-expand" aria-label="Expand Co-op" title="Expand Co-op">' + T.icon('chevron-down', 15) + '</button>' +
            '</div>' +
            '<div class="coop-suggest" id="coop-suggest" hidden></div>' +
          '</section>' +
        '</div>' +
        '<aside class="deck" id="deck" aria-label="Tools">' +
          '<div class="deck-resizer" id="deck-resizer"></div>' +
          '<div class="deck-pane" id="deck-pane">' +
            '<header class="pane-head" id="pane-head"></header>' +
            '<div class="pane-body" id="pane-body"></div>' +
          '</div>' +
          '<nav class="deck-rail" id="deck-rail" aria-label="Tools"></nav>' +
        '</aside>' +
      '</div>' +
      '<div id="palette-layer"></div>' +
      '<div id="toast" class="toast" role="status" aria-live="polite"></div>'
    );
  }

  /* ---------------- Top bar ---------------- */
  function renderProjectSwitch() {
    const el = document.getElementById('project-switch');
    if (!el) return;
    const state = S();
    const project = P();
    let html =
      '<button type="button" class="project-switch-btn" data-action="project-switch" aria-expanded="' + state.projectPopover + '" title="Switch project">' +
        '<span class="project-switch-label">Program</span>' +
        '<span class="project-switch-name">' + esc(project.title) + '</span>' +
        '<span class="project-switch-rev">rev ' + project.rev + '</span>' +
        '<span class="project-switch-branch">' + T.icon('branch', 12) + esc(project.branch) + '</span>' +
        T.icon('chevron-down', 14) +
      '</button>';
    if (state.projectPopover) {
      html +=
        '<div class="project-popover" role="dialog" aria-label="Switch project">' +
          '<div class="project-popover-search"><input id="project-search" class="input" placeholder="Search projects" autocomplete="off" /></div>' +
          '<div id="project-list"></div>' +
          '<div class="project-popover-divider"></div>' +
          '<button type="button" class="project-popover-item project-popover-new" data-action="new-project">' + T.icon('plus', 14) + '<span class="item-title">New project</span><span class="item-meta">brief first</span></button>' +
        '</div>';
    }
    el.innerHTML = html;
    if (state.projectPopover) {
      renderProjectList('');
      const search = document.getElementById('project-search');
      if (search) search.focus();
    }
  }

  function renderProjectList(query) {
    const root = document.getElementById('project-list');
    if (!root) return;
    const q = (query || '').trim().toLowerCase();
    const active = S().projectId;
    const ids = T.projectOrder.filter((id) => {
      const p = T.projects[id];
      return !q || p.title.toLowerCase().includes(q) || id.includes(q);
    });
    root.innerHTML = ids.length
      ? ids.map((id) => {
          const p = T.projects[id];
          return (
            '<button type="button" class="project-popover-item' + (id === active ? ' is-active' : '') + '" data-action="switch-project" data-project="' + id + '">' +
              '<span class="dot' + (id === active ? ' dot--stale' : '') + '"></span>' +
              '<span class="item-title">' + esc(p.title) + '</span>' +
              '<span class="item-meta">rev ' + p.rev + '</span>' +
            '</button>'
          );
        }).join('')
      : '<div class="cmd-empty">No projects match.</div>';
  }

  function renderTopbarChips() {
    const el = document.getElementById('topbar-chips');
    if (!el) return;
    const state = S();
    const project = P();
    const sum = T.testSummary(project);
    const code = project.codeStatus;
    const codeDot = code === 'ready' ? 'ready' : code === 'stale' ? 'stale' : code === 'generating' ? 'working' : 'none';
    el.innerHTML =
      '<button type="button" class="chip chip--tests is-' + sum.signal + '" data-action="open-tool" data-tool="tests" title="Open tests">' +
        '<span class="dot dot--' + (sum.signal === 'none' ? 'none' : sum.signal) + '"></span>' +
        '<span class="chip-text">Tests</span><b>' + sum.pass + '/' + sum.total + '</b>' +
      '</button>' +
      '<button type="button" class="chip chip--code is-' + code + '" data-action="open-tool" data-tool="code" title="Open code">' +
        '<span class="dot dot--' + codeDot + '"></span>' +
        '<span class="chip-text">Code</span><b>' + esc(T.codeLabel(project)) + '</b>' +
      '</button>' +
      '<button type="button" class="chip chip--ai' + (state.coopOpen ? ' is-active' : '') + '" data-action="toggle-coop" title="Toggle AI Co-op">' +
        T.icon('terminal', 13) + '<span>AI Co-op</span>' +
      '</button>' +
      '<button type="button" class="chip chip--kbd" data-action="palette-open" title="Command palette (⌘K)" aria-label="Open command palette"><kbd>⌘</kbd><kbd>K</kbd></button>';
  }

  /* ---------------- Canvas ---------------- */
  function renderCanvas() {
    const view = document.getElementById('canvas-view');
    if (!view) return;
    view.innerHTML = T.renderCanvas();
    const railBtn = document.querySelector('.block-rail [data-action="open-flyout"]');
    if (railBtn) railBtn.classList.toggle('is-active', !!S().flyoutOpen);
  }

  function renderInspector() {
    const el = document.getElementById('inspector');
    if (!el) return;
    const html = T.renderInspector();
    el.hidden = !html;
    el.innerHTML = html;
  }

  function renderTuning() {
    const el = document.getElementById('tuning');
    if (!el) return;
    el.innerHTML = T.renderTuning();
  }

  /* ---------------- Deck ---------------- */
  function renderDeck() {
    const deck = document.getElementById('deck');
    if (!deck) return;
    const state = S();
    const project = P();
    const tool = T.toolById[state.tool] || T.toolById.preview;

    deck.style.setProperty('--deck-w', (state.deckWidth || 560) + 'px');
    deck.classList.toggle('is-collapsed', !!state.deckCollapsed);
    deck.classList.toggle('is-maximized', !!state.deckMaximized);

    const rail = document.getElementById('deck-rail');
    rail.innerHTML =
      T.tools.map((item) => {
        const badge = item.badge ? item.badge(project) : null;
        return (
          '<button type="button" class="deck-rail-btn' + (item.id === tool.id && !state.deckCollapsed ? ' is-active' : '') + '" data-action="open-tool" data-tool="' + item.id + '" title="' + esc(item.label) + (item.shortcut ? ' (' + item.shortcut + ')' : '') + '" aria-label="' + esc(item.label) + '">' +
            T.icon(item.icon, 16) +
            (badge ? '<span class="rail-badge ' + badge + '"></span>' : '') +
            (item.shortcut ? '<span class="rail-key">' + item.shortcut + '</span>' : '') +
          '</button>'
        );
      }).join('');

    const head = document.getElementById('pane-head');
    head.innerHTML =
      '<span class="pane-title">' + T.icon(tool.icon, 15) + ' ' + esc(tool.label) + '</span>' +
      '<div class="pane-head-actions">' +
        (tool.headActions ? tool.headActions(project, state) : '') +
        '<button type="button" class="icon-btn" data-action="max-deck" aria-label="' + (state.deckMaximized ? 'Restore pane' : 'Maximize pane') + '" title="' + (state.deckMaximized ? 'Restore pane (Esc)' : 'Maximize pane') + '">' + T.icon(state.deckMaximized ? 'minimize' : 'maximize', 14) + '</button>' +
        '<button type="button" class="icon-btn" data-action="close-deck" aria-label="Collapse deck" title="Collapse deck to rail">' + T.icon('x', 14) + '</button>' +
      '</div>';

    const body = document.getElementById('pane-body');
    body.className = 'pane-body' + (tool.id === 'preview' || tool.id === 'code' ? ' pane-body--flush pane-body--fill' : '');
    body.innerHTML = tool.render(project, state);
    if (tool.mount) tool.mount(body, app);

    if (tool.id === 'tests' && state.focusTest) {
      const row = body.querySelector('[data-test-row="' + state.focusTest + '"]');
      if (row) row.scrollIntoView({ block: 'nearest' });
    }
    if (tool.id === 'code' && state.highlightBlock) {
      const hot = body.querySelector('.code-line.is-highlight');
      if (hot) hot.scrollIntoView({ block: 'center' });
    }
  }

  /* ---------------- Co-op ---------------- */
  function renderCoop() {
    const coop = document.getElementById('coop');
    if (!coop) return;
    const state = S();
    coop.hidden = !state.coopOpen;
    coop.classList.toggle('is-expanded', !!state.coopExpanded);
    T.renderCoopTranscript();
    T.renderCoopMetrics();
  }

  /* ---------------- Flyout + overlays ---------------- */
  function renderFlyout() {
    const el = document.getElementById('block-flyout');
    if (!el) return;
    const open = S().flyoutOpen;
    el.hidden = !open;
    el.innerHTML = open ? T.renderFlyout() : '';
    const railBtn = document.querySelector('.block-rail [data-action="open-flyout"]');
    if (railBtn) railBtn.classList.toggle('is-active', open);
  }

  function renderOverlays() {
    const layer = document.getElementById('palette-layer');
    if (!layer) return;
    layer.innerHTML = T.renderPalette() + T.renderShortcuts();
    if (S().paletteOpen) {
      paletteItems = T.buildPaletteItems(S().paletteQuery);
      const input = document.getElementById('cmd-input');
      if (input) {
        input.focus();
        const end = input.value.length;
        input.setSelectionRange(end, end);
      }
    }
  }

  app.renderAll = function () {
    renderProjectSwitch();
    renderTopbarChips();
    renderCanvas();
    renderInspector();
    renderTuning();
    renderDeck();
    renderCoop();
    renderFlyout();
    renderOverlays();
  };

  /* ---------------- Project actions ---------------- */
  app.switchProject = function (id) {
    const project = T.projects[id];
    if (!project) return;
    T.ui.runningTests = false;
    T.ui.openTests = {};
    T.ui.mockFilter = 'all';
    T.ui.mockSelected = project.preview && project.preview.deliveries ? project.preview.deliveries[0].id : null;
    T.ui.mockSession = 0;
    T.state.set({
      projectId: id,
      selectedBlock: null,
      tuningOpen: false,
      deckMaximized: false,
      projectPopover: false,
      focusTest: null,
      highlightBlock: null,
      codeTab: 'app',
      codeFile: project.files[0] ? project.files[0].path : '',
      tool: id === 'draft' ? 'brief' : S().tool === 'preview' ? 'preview' : S().tool,
      deckCollapsed: false,
    });
  };

  app.newProject = function () {
    app.switchProject('draft');
    T.state.set({ tool: 'brief', projectPopover: false });
  };

  app.applyLayout = function (name) {
    if (name === 'build') {
      T.state.set({ layout: 'build', deckCollapsed: false, deckMaximized: false, tool: 'preview', coopOpen: true });
    } else if (name === 'review') {
      T.state.set({ layout: 'review', deckCollapsed: false, deckMaximized: false, tool: 'tests', deckWidth: 600 });
    } else {
      T.state.set({ layout: 'ship', deckCollapsed: false, deckMaximized: false, tool: 'code', deckWidth: 620 });
    }
    app.toast('Layout: ' + name.charAt(0).toUpperCase() + name.slice(1));
  };

  app.toggleFocus = function () {
    const state = S();
    T.state.set({ deckCollapsed: !state.deckCollapsed, deckMaximized: false });
  };

  app.toggleCoop = function () {
    const state = S();
    if (!state.coopOpen) T.state.set({ coopOpen: true, coopExpanded: true });
    else if (!state.coopExpanded) T.state.set({ coopExpanded: true });
    else T.state.set({ coopOpen: false, coopExpanded: false });
  };

  app.openCoopWith = function (text) {
    T.state.set({ coopOpen: true, coopExpanded: true });
    T.submitCoop(text);
  };

  /* ---------------- Blocks ---------------- */
  app.addBlock = function (key, fromCoop) {
    const project = P();
    if (project.draft) {
      app.toast('Commit the brief first');
      return;
    }
    const existing = project.blocks.find((b) => b.id === key);
    if (existing) {
      T.state.set({ selectedBlock: key, flyoutOpen: false });
      app.toast(existing.name + ' is already in the blueprint');
      if (fromCoop) T.coop.ai(existing.name + ' is already in the blueprint — selected it for you.');
      return;
    }
    const block = T.blockFromCatalog(key);
    if (!block) return;
    project.blocks.push(block);
    project.rev += 1;
    project.compiled = nowTime();
    if (project.codeStatus === 'ready') project.codeStatus = 'stale';
    project.tests.forEach((test) => {
      test.status = 'stale';
      test.detail = 'Not run since blueprint rev ' + project.rev + '.';
    });
    T.state.set({ flyoutOpen: false, selectedBlock: key, freshBlock: key });
    renderDeck();
    if (fromCoop) T.coop.ai('Added ' + block.kind + ' “' + block.name + '” to the blueprint. Code needs re-aligning — run /code.');
    app.toast('Added ' + block.kind + ' block · rev ' + project.rev);
    window.setTimeout(() => {
      if (S().freshBlock === key) T.state.set({ freshBlock: null });
    }, 600);
  };

  app.removeBlock = function (key) {
    const project = P();
    const block = project.blocks.find((b) => b.id === key);
    if (!block) return;
    project.blocks = project.blocks.filter((b) => b.id !== key);
    project.rev += 1;
    project.compiled = nowTime();
    if (project.codeStatus === 'ready') project.codeStatus = 'stale';
    project.tests.forEach((test) => { test.status = 'stale'; });
    T.state.set({ selectedBlock: null });
    renderDeck();
    app.toast('Removed ' + block.kind + ' block · rev ' + project.rev);
  };

  /* ---------------- Tuning ---------------- */
  app.markRetuned = function (message) {
    const project = P();
    project.rev += 1;
    project.compiled = nowTime();
    if (project.codeStatus === 'ready') project.codeStatus = 'stale';
    if (project.tests.length) {
      project.tests.forEach((test) => {
        test.status = 'stale';
        test.detail = 'Not run since blueprint rev ' + project.rev + '.';
      });
    }
    app.renderAll();
    app.toast((message || 'Retuned') + ' · rev ' + project.rev);
  };

  /* ---------------- Tests ---------------- */
  app.runTests = function () {
    const project = P();
    if (project.draft || !project.tests.length) {
      app.toast('No tests to run yet');
      return;
    }
    if (T.ui.runningTests) return;
    T.ui.runningTests = true;
    T.ui.openTests = {};
    project.tests.forEach((test) => {
      test.status = 'stale';
      test.detail = 'Waiting to run…';
    });
    T.state.set({ tool: 'tests', deckCollapsed: false, deckMaximized: false, focusTest: null });
    app.renderAll();

    let index = 0;
    const finish = () => {
      T.ui.runningTests = false;
      const sum = T.testSummary(project);
      app.toast(sum.fail ? sum.fail + ' test' + (sum.fail > 1 ? 's' : '') + ' failing' : 'All ' + sum.total + ' tests passed');
      app.renderAll();
    };
    const step = () => {
      if (index >= project.tests.length) {
        finish();
        return;
      }
      const test = project.tests[index];
      test.status = 'running';
      app.renderAll();
      window.setTimeout(() => {
        if (test.check) {
          const ok = test.check(project);
          test.status = ok ? 'pass' : 'fail';
          test.detail = ok ? 'Passed.' : 'Attempt 2 waited 400 ms; expected ≥ 800 ms.';
        } else {
          test.status = 'pass';
          test.detail = 'Passed.';
        }
        app.renderAll();
        index += 1;
        window.setTimeout(step, 90);
      }, 200);
    };
    step();
  };

  /* ---------------- Code ---------------- */
  function scaffoldFiles(project) {
    const title = project.title;
    const list = project.blocks.map((b) => b.kind + ' ' + b.name).join('\n// ');
    return [
      {
        path: 'worker.js', lang: 'js', touched: true,
        lines: ('// ' + title + ' — generated from the blueprint\n// ' + list + '\n\nexport default {\n  async fetch(request, env) {\n    const url = new URL(request.url);\n    if (url.pathname.startsWith(\'/api/\')) {\n      return Response.json({ ok: true, app: \'' + title + '\' });\n    }\n    return env.ASSETS.fetch(request);\n  },\n};').split('\n'),
      },
      {
        path: 'app.js', lang: 'js', touched: true,
        lines: ('// ' + title + ' — client\nconst root = document.getElementById(\'app\');\n\nasync function load() {\n  const response = await fetch(\'/api/status\');\n  const data = await response.json();\n  root.textContent = data.ok ? \'' + title + ' is running\' : \'Offline\';\n}\n\nload();').split('\n'),
      },
      {
        path: 'index.html', lang: 'html',
        lines: ('<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="utf-8" />\n    <title>' + title + '</title>\n    <link rel="stylesheet" href="/styles.css" />\n  </head>\n  <body>\n    <main id="app">Loading…</main>\n    <script type="module" src="/app.js"></script>\n  </body>\n</html>').split('\n'),
      },
      {
        path: 'styles.css', lang: 'css',
        lines: 'body { margin: 0; font-family: system-ui, sans-serif; background: #0c1211; color: #eef4f0; }\nmain { padding: 24px; }'.split('\n'),
      },
      {
        path: 'tests/contract.test.mjs', lang: 'js', tests: true,
        lines: ('import test from \'node:test\';\nimport assert from \'node:assert/strict\';\n\ntest(\'worker responds with ok\', () => {\n  assert.equal(true, true);\n});').split('\n'),
      },
    ];
  }

  app.runCode = function (note) {
    const project = P();
    if (project.draft) {
      app.toast('Commit the brief first');
      return;
    }
    if (project.codeStatus === 'generating') return;
    project.codeStatus = 'generating';
    app.renderAll();
    T.coop.ai('Scaffolding from the blueprint' + (note ? ' — ' + note : '') + '…');
    window.setTimeout(() => {
      if (!project.files.length) project.files = scaffoldFiles(project);
      project.codeStatus = 'ready';
      project.compiled = nowTime();
      app.renderAll();
      T.coop.ai('Updated ' + project.files.length + ' files in place. Code is aligned with rev ' + project.rev + '.');
      app.toast('App code aligned with rev ' + project.rev);
    }, 1300);
  };

  /* ---------------- History + config + brief ---------------- */
  app.commitSnapshot = function () {
    const project = P();
    if (project.draft) {
      app.toast('Commit the brief first');
      return;
    }
    project.commits.forEach((commit) => { commit.head = false; });
    const hash = randHash();
    project.commits.unshift({
      hash,
      msg: 'Manual snapshot — rev ' + project.rev,
      time: nowHM(),
      branch: project.branch,
      head: true,
    });
    app.renderAll();
    T.coop.ai('Committed snapshot ' + hash + ' on ' + project.branch + '.');
    app.toast('Committed ' + hash);
  };

  function buildGenericProject(title, idea, problem, audience) {
    const slug = slugify(title);
    const blocks = [
      Object.assign(T.blockFromCatalog('ui'), { name: 'Main screen', desc: 'The primary view for ' + audience.toLowerCase() + '.' }),
      Object.assign(T.blockFromCatalog('api'), { name: 'HTTP API', desc: 'Endpoints the interface calls to read and write data.' }),
      Object.assign(T.blockFromCatalog('logic'), { name: 'Core flow', desc: 'Handles the main action of the app.' }),
      Object.assign(T.blockFromCatalog('store'), { name: 'Data store', desc: 'Persists records for the core flow.' }),
      Object.assign(T.blockFromCatalog('cache'), { name: 'Response cache', desc: 'Keeps hot reads fast.' }),
    ];
    const tests = [
      { id: 'g1', label: 'Main screen renders the primary view', target: 'ui', status: 'stale', detail: 'Not run since the brief was committed.' },
      { id: 'g2', label: 'API returns the expected response', target: 'api', status: 'stale', detail: 'Not run since the brief was committed.' },
      { id: 'g3', label: 'Core flow handles the main action', target: 'logic', status: 'stale', detail: 'Not run since the brief was committed.' },
      { id: 'g4', label: 'Records persist to the store', target: 'store', status: 'stale', detail: 'Not run since the brief was committed.' },
    ];
    const designs = JSON.parse(JSON.stringify(T.projects.hookline.designs));
    return {
      id: 'untitled', title, rev: 1, branch: 'main', updatedAt: 10, codeStatus: 'none', designId: 'signal', draft: false,
      brief: { idea, problem, audience, directions: 4, references: [] },
      blocks, tests, files: [],
      blueprint: '// ' + slug + '.tsr — blueprint source\napp "' + title + '" {\n  audience human, program\n\n  interface UI "Main screen" { in view  out action }\n  interface API "HTTP API" { in request  out response }\n  core Logic "Core flow" { in input  out result }\n  core Store "Data store" { in write  out read }\n  modifier Cache "Response cache" { auto from bars.speed }\n\n  flow view -> api -> logic -> store\n  tests 4 from brief + model\n}',
      commits: [{ hash: randHash(), msg: 'Commit brief — 5 blocks, 4 tests', time: nowHM(), branch: 'main', head: true }],
      docs: [
        { kind: 'Research', title: 'What the brief says', summary: idea, sections: [{ h: 'Problem', p: problem }] },
        { kind: 'Strategy', title: 'First shape', summary: 'One screen, one API, one core flow and one store; caching added from the speed bar.', sections: [{ h: 'Runtime', p: 'Cloudflare Workers with D1 for persistence.' }] },
      ],
      designs,
      sliders: Object.assign({}, T.defaultSliders),
      config: [
        { key: 'API_BASE_URL', value: '/api', source: 'brief' },
        { key: 'D1_DATABASE', value: slug + '-db', source: 'model' },
      ],
      plan: [
        { label: 'Runtime', value: 'Cloudflare Workers', detail: ['One Worker serves the interface and the API.'] },
        { label: 'Data', value: 'D1 (SQLite)', detail: ['The data store owns the tables for the core flow.'] },
        { label: 'Telemetry', value: 'Worker logs', detail: ['Request errors log route and status.'] },
        { label: 'SLO', value: '99.5% uptime · p95 < 200 ms', detail: ['Reads are cached for hot paths.'] },
      ],
      preview: { kind: 'generic', url: slug + '.tessera.app' },
      coopLines: [{ who: 'ai', text: 'Brief committed — 5 blocks, 4 tests, 4 design directions. Run /code when the blueprint looks right.' }],
    };
  }

  function commitBriefForm(form) {
    const data = new FormData(form);
    const idea = String(data.get('idea') || '').trim();
    const problem = String(data.get('problem') || '').trim();
    const audience = String(data.get('audience') || '').trim();
    if (!idea) {
      app.toast('Write a one-line idea first');
      return;
    }
    const title = idea.split(/[.\n]/)[0].split(/\s+/).slice(0, 4).join(' ').replace(/^./, (c) => c.toUpperCase()).slice(0, 28) || 'New project';
    const project = buildGenericProject(title, idea, problem || 'Not stated yet.', audience || 'General users');
    T.projects.untitled = project;
    if (!T.projectOrder.includes('untitled')) T.projectOrder.push('untitled');
    T.state.set({ projectId: 'untitled', tool: 'preview', selectedBlock: null, deckCollapsed: false, deckMaximized: false, codeTab: 'app', codeFile: '', testsRan: false });
    T.coop.ai('Brief committed for ' + title + ' — 5 blocks, 4 tests, 4 design directions.');
    app.toast('Brief committed — blueprint drafted');
  }

  function regenDesigns() {
    const project = P();
    if (!project.designs.length) return;
    app.toast('Regenerating design directions…');
    window.setTimeout(() => {
      app.renderAll();
      app.toast('Design directions refreshed');
      T.coop.ai('Regenerated ' + project.designs.length + ' design directions for ' + project.title + '.');
    }, 900);
  }

  /* ---------------- Palette ---------------- */
  function openPalette() {
    T.state.set({ paletteOpen: true, paletteQuery: '', paletteIndex: 0 });
  }

  function updatePalette() {
    const state = S();
    paletteItems = T.buildPaletteItems(state.paletteQuery);
    if (state.paletteIndex >= paletteItems.length) state.paletteIndex = Math.max(paletteItems.length - 1, 0);
    const list = document.getElementById('cmd-list');
    if (list) {
      list.innerHTML = T.renderPaletteList(paletteItems, state.paletteIndex);
      const active = list.querySelector('.cmd-item.is-active');
      if (active) active.scrollIntoView({ block: 'nearest' });
    }
  }

  function runPaletteItem(index) {
    const item = paletteItems[index];
    if (!item) return;
    T.state.set({ paletteOpen: false });
    item.run();
  }

  function movePalette(delta) {
    if (!paletteItems.length) return;
    const state = S();
    state.paletteIndex = (state.paletteIndex + delta + paletteItems.length) % paletteItems.length;
    const list = document.getElementById('cmd-list');
    if (list) {
      list.innerHTML = T.renderPaletteList(paletteItems, state.paletteIndex);
      const active = list.querySelector('.cmd-item.is-active');
      if (active) active.scrollIntoView({ block: 'nearest' });
    }
  }

  /* ---------------- Escape ---------------- */
  function escapeLayer() {
    const s = S();
    if (s.paletteOpen) return T.state.set({ paletteOpen: false });
    if (s.shortcutsOpen) return T.state.set({ shortcutsOpen: false });
    if (s.flyoutOpen) return T.state.set({ flyoutOpen: false });
    if (s.projectPopover) return T.state.set({ projectPopover: false });
    if (s.selectedBlock) return T.state.set({ selectedBlock: null });
    if (s.tuningOpen) return T.state.set({ tuningOpen: false });
    if (s.deckMaximized) return T.state.set({ deckMaximized: false });
    if (s.coopExpanded) return T.state.set({ coopExpanded: false });
  }

  /* ---------------- Deck resize ---------------- */
  function bindResizer() {
    const resizer = document.getElementById('deck-resizer');
    const deck = document.getElementById('deck');
    if (!resizer || !deck) return;
    resizer.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      const startX = event.clientX;
      const startWidth = S().deckWidth || 560;
      resizer.classList.add('is-dragging');
      resizer.setPointerCapture(event.pointerId);
      const onMove = (move) => {
        const width = Math.max(360, Math.min(920, startWidth + (startX - move.clientX)));
        deck.style.setProperty('--deck-w', width + 'px');
        S().deckWidth = width;
      };
      const onUp = () => {
        resizer.classList.remove('is-dragging');
        resizer.removeEventListener('pointermove', onMove);
        resizer.removeEventListener('pointerup', onUp);
        T.state.set({ deckWidth: S().deckWidth });
      };
      resizer.addEventListener('pointermove', onMove);
      resizer.addEventListener('pointerup', onUp);
    });
  }

  /* ---------------- Event wiring ---------------- */
  function handleAction(target, event) {
    const action = target.dataset.action;
    const state = S();
    const project = P();
    switch (action) {
      case 'open-tool': {
        const tool = target.dataset.tool;
        if (!tool) return;
        const force = target.dataset.force === '1' || !target.classList.contains('deck-rail-btn');
        if (!force && tool === state.tool && !state.deckCollapsed && !state.deckMaximized) {
          T.state.set({ deckCollapsed: true });
        } else {
          T.state.set({ tool, deckCollapsed: false, deckMaximized: false });
        }
        break;
      }
      case 'select-block':
        T.state.set({ selectedBlock: target.dataset.block, flyoutOpen: false });
        break;
      case 'close-inspector':
        T.state.set({ selectedBlock: null });
        break;
      case 'view-code': {
        const block = project.blocks.find((b) => b.id === target.dataset.block);
        if (!block || !block.code) return;
        T.state.set({
          tool: 'code', deckCollapsed: false, deckMaximized: false, codeTab: 'app',
          codeFile: block.code.file, highlightBlock: block.id, selectedBlock: null,
        });
        break;
      }
      case 'remove-block':
        app.removeBlock(target.dataset.block);
        break;
      case 'open-test':
        T.state.set({ tool: 'tests', deckCollapsed: false, deckMaximized: false, focusTest: target.dataset.test, selectedBlock: null });
        break;
      case 'toggle-test': {
        const id = target.dataset.test;
        T.ui.openTests[id] = !T.ui.openTests[id];
        renderDeck();
        break;
      }
      case 'run-tests':
        app.runTests();
        break;
      case 'run-code':
        app.runCode('');
        T.coop.expand();
        break;
      case 'code-tab':
        T.state.set({ codeTab: target.dataset.tab, highlightBlock: null });
        break;
      case 'code-file':
        T.state.set({ codeFile: target.dataset.file, highlightBlock: null });
        break;
      case 'select-design': {
        const designId = target.dataset.design;
        const next = Object.assign({}, state.designByProject);
        next[project.id] = designId;
        T.state.set({ designByProject: next });
        const design = project.designs.find((d) => d.id === designId);
        app.toast('Design applied — ' + (design ? design.name : designId));
        break;
      }
      case 'regen-designs':
        regenDesigns();
        break;
      case 'commit-snapshot':
        app.commitSnapshot();
        break;
      case 'restore-commit':
        app.toast('Restored ' + target.dataset.hash + ' (prototype — files unchanged)');
        break;
      case 'config-remove':
        project.config.splice(Number(target.dataset.index), 1);
        renderDeck();
        app.toast('Removed config key');
        break;
      case 'toggle-tuning':
        T.state.set({ tuningOpen: !state.tuningOpen });
        break;
      case 'tuning-reset':
        project.sliders = Object.assign({}, T.defaultSliders);
        app.markRetuned('Reset tuning bars');
        break;
      case 'focus-canvas':
        app.toggleFocus();
        break;
      case 'open-flyout':
        T.state.set({ flyoutOpen: !state.flyoutOpen, projectPopover: false });
        break;
      case 'close-flyout':
        T.state.set({ flyoutOpen: false });
        break;
      case 'flyout-block': {
        const key = target.dataset.block;
        if (project.blocks.some((b) => b.id === key)) {
          T.state.set({ selectedBlock: key, flyoutOpen: false });
        } else {
          app.addBlock(key);
        }
        break;
      }
      case 'palette-open':
        openPalette();
        break;
      case 'palette-run':
        runPaletteItem(Number(target.dataset.index));
        break;
      case 'close-palette-backdrop':
        if (event.target === target) T.state.set({ paletteOpen: false });
        break;
      case 'shortcuts-open':
        T.state.set({ shortcutsOpen: true, flyoutOpen: false });
        break;
      case 'close-shortcuts':
        T.state.set({ shortcutsOpen: false });
        break;
      case 'close-shortcuts-backdrop':
        if (event.target === target) T.state.set({ shortcutsOpen: false });
        break;
      case 'project-switch':
        T.state.set({ projectPopover: !state.projectPopover, flyoutOpen: false });
        break;
      case 'switch-project':
        app.switchProject(target.dataset.project);
        break;
      case 'new-project':
        app.newProject();
        break;
      case 'preview-mode':
        T.state.set({ previewMode: target.dataset.mode });
        break;
      case 'preview-device':
        T.state.set({ previewDevice: target.dataset.device });
        break;
      case 'mock-filter':
        T.ui.mockFilter = target.dataset.filter;
        renderDeck();
        break;
      case 'mock-row':
        T.ui.mockSelected = target.dataset.id;
        renderDeck();
        break;
      case 'mock-card':
        T.ui.mockSession = Number(target.dataset.index);
        renderDeck();
        break;
      case 'coop-expand':
        T.state.set({ coopExpanded: !state.coopExpanded });
        break;
      case 'toggle-coop':
        app.toggleCoop();
        break;
      case 'coop-suggest': {
        const input = document.getElementById('coop-input');
        const cmd = target.dataset.cmd;
        if (input) {
          input.value = cmd === '/add' || cmd === '/code' ? cmd + ' ' : cmd;
          input.focus();
          T.renderCoopSuggest(input.value);
        }
        break;
      }
      case 'max-deck':
        T.state.set({ deckMaximized: !state.deckMaximized });
        break;
      case 'close-deck':
        T.state.set({ deckCollapsed: true, deckMaximized: false });
        break;
      case 'toast':
        app.toast(target.dataset.message || '');
        break;
      default:
        break;
    }
  }

  function bindEvents() {
    document.addEventListener('click', (event) => {
      const target = event.target.closest('[data-action]');

      // Outside clicks close transient layers.
      const state = S();
      if (state.projectPopover && !event.target.closest('#project-switch')) {
        T.state.set({ projectPopover: false });
      }
      if (state.flyoutOpen && !event.target.closest('#block-flyout') && !event.target.closest('[data-action="open-flyout"]')) {
        T.state.set({ flyoutOpen: false });
      }

      if (target) {
        handleAction(target, event);
        return;
      }

      // Clicking empty canvas closes the inspector.
      if (event.target.closest('.canvas-body') && !event.target.closest('.block-card, .test-pill, .drop-zone')) {
        if (S().selectedBlock) T.state.set({ selectedBlock: null });
      }
    });

    document.addEventListener('submit', (event) => {
      if (event.target.id === 'brief-form') {
        event.preventDefault();
        commitBriefForm(event.target);
      } else if (event.target.id === 'config-form') {
        event.preventDefault();
        const data = new FormData(event.target);
        const key = String(data.get('key') || '').trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_');
        const value = String(data.get('value') || '').trim();
        if (!key) {
          app.toast('Key name is required');
          return;
        }
        P().config.push({ key, value: value || '—', source: 'manual' });
        renderDeck();
        app.toast('Added config key ' + key);
      }
    });

    document.addEventListener('input', (event) => {
      const target = event.target;
      if (target.id === 'cmd-input') {
        S().paletteQuery = target.value;
        S().paletteIndex = 0;
        updatePalette();
      } else if (target.id === 'project-search') {
        renderProjectList(target.value);
      } else if (target.id === 'coop-input') {
        T.renderCoopSuggest(target.value);
      } else if (target.dataset && target.dataset.tuning) {
        const project = P();
        const key = target.dataset.tuning;
        const value = Number(target.value);
        project.sliders[key] = value;
        const label = document.querySelector('[data-tuning-val="' + key + '"]');
        if (label) label.textContent = value + ' · ' + T.sliderLevel(value);
      }
    });

    document.addEventListener('change', (event) => {
      const target = event.target;
      if (target.dataset && target.dataset.tuning) {
        app.markRetuned('Retuned ' + target.dataset.tuning);
      } else if (target.dataset && target.dataset.change === 'run-mode') {
        T.ui.runMode = target.value;
        app.toast('Tests run ' + (target.value === 'deploy' ? 'on every deploy' : 'on demand'));
      }
    });

    document.addEventListener('keydown', (event) => {
      const target = event.target;
      const isTyping = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        openPalette();
        return;
      }

      if (target && target.id === 'cmd-input') {
        if (event.key === 'ArrowDown') {
          event.preventDefault();
          movePalette(1);
        } else if (event.key === 'ArrowUp') {
          event.preventDefault();
          movePalette(-1);
        } else if (event.key === 'Enter') {
          event.preventDefault();
          runPaletteItem(S().paletteIndex);
        } else if (event.key === 'Escape') {
          event.preventDefault();
          T.state.set({ paletteOpen: false });
        }
        return;
      }

      if (target && target.id === 'coop-input') {
        if (event.key === 'Enter') {
          event.preventDefault();
          const value = target.value;
          target.value = '';
          T.renderCoopSuggest('');
          T.submitCoop(value);
        } else if (event.key === 'Tab') {
          const items = T.coopSuggestions(target.value);
          if (items.length) {
            event.preventDefault();
            target.value = items[0].cmd + (items[0].cmd === '/add' || items[0].cmd === '/code' ? ' ' : '');
            T.renderCoopSuggest(target.value);
          }
        } else if (event.key === 'Escape') {
          event.preventDefault();
          target.blur();
          T.state.set({ coopExpanded: false });
        }
        return;
      }

      if (event.key === 'Escape') {
        escapeLayer();
        return;
      }

      if (isTyping) return;

      if (event.key === '?' || (event.shiftKey && event.key === '/')) {
        event.preventDefault();
        T.state.set({ shortcutsOpen: true });
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      const key = event.key.toLowerCase();
      if (key === '/') {
        event.preventDefault();
        T.state.set({ coopOpen: true, coopExpanded: true });
        const input = document.getElementById('coop-input');
        if (input) input.focus();
      } else if (key === 'p') {
        T.state.set({ tool: 'preview', deckCollapsed: false, deckMaximized: false });
      } else if (key === 'd') {
        T.state.set({ tool: 'designs', deckCollapsed: false, deckMaximized: false });
      } else if (key === 't') {
        T.state.set({ tool: 'tests', deckCollapsed: false, deckMaximized: false });
      } else if (key === 'c') {
        T.state.set({ tool: 'code', deckCollapsed: false, deckMaximized: false });
      } else if (key === 'h') {
        T.state.set({ tool: 'history', deckCollapsed: false, deckMaximized: false });
      } else if (key === 'b') {
        T.state.set({ tool: 'brief', deckCollapsed: false, deckMaximized: false });
      } else if (key === 'a') {
        T.state.set({ flyoutOpen: !S().flyoutOpen });
      } else if (key === 'f') {
        app.toggleFocus();
      } else if (key === '1') {
        app.applyLayout('build');
      } else if (key === '2') {
        app.applyLayout('review');
      } else if (key === '3') {
        app.applyLayout('ship');
      }
    });

    // Drag a block from the flyout onto the canvas.
    document.addEventListener('dragstart', (event) => {
      const item = event.target.closest('[data-catalog]');
      if (!item) return;
      event.dataTransfer.setData('application/x-tessera-block', item.dataset.catalog);
      event.dataTransfer.setData('text/plain', item.dataset.catalog);
      event.dataTransfer.effectAllowed = 'copy';
    });
    document.addEventListener('dragover', (event) => {
      const zone = event.target.closest('#canvas');
      if (!zone) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
      const drop = zone.querySelector('.drop-zone');
      if (drop) drop.classList.add('is-over');
    });
    document.addEventListener('dragleave', (event) => {
      if (event.target.closest && event.target.closest('.drop-zone')) event.target.closest('.drop-zone').classList.remove('is-over');
    });
    document.addEventListener('drop', (event) => {
      const zone = event.target.closest('#canvas');
      if (!zone) return;
      event.preventDefault();
      const drop = zone.querySelector('.drop-zone');
      if (drop) drop.classList.remove('is-over');
      const key = event.dataTransfer.getData('application/x-tessera-block') || event.dataTransfer.getData('text/plain');
      if (key) app.addBlock(key);
    });

    // Enter/Space on block cards (role=button).
    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      const card = event.target.closest && event.target.closest('.block-card');
      if (card) {
        event.preventDefault();
        card.click();
      }
    });
  }

  /* ---------------- State subscription ---------------- */
  T.state.subscribe((keys) => {
    const set = new Set(keys);
    if (set.has('projectId')) {
      app.renderAll();
      return;
    }
    if (
      ['tool', 'deckCollapsed', 'deckMaximized', 'deckWidth', 'previewMode', 'previewDevice', 'codeTab', 'codeFile', 'highlightBlock', 'focusTest', 'designByProject'].some((k) => set.has(k))
    ) {
      renderDeck();
    }
    if (['selectedBlock', 'tuningOpen', 'freshBlock'].some((k) => set.has(k))) {
      renderCanvas();
      renderInspector();
      renderTuning();
    }
    if (['coopOpen', 'coopExpanded'].some((k) => set.has(k))) {
      renderCoop();
    }
    if (['paletteOpen', 'shortcutsOpen'].some((k) => set.has(k))) {
      renderOverlays();
    }
    if (set.has('flyoutOpen')) {
      renderFlyout();
    }
    if (set.has('projectPopover')) {
      renderProjectSwitch();
    }
    renderTopbarChips();
  });

  /* ---------------- Boot ---------------- */
  function boot() {
    if (!T.projects[S().projectId]) T.state.set({ projectId: 'hookline' });
    document.getElementById('app').innerHTML = shellHtml();
    bindResizer();
    bindEvents();
    app.renderAll();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
