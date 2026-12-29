/* Tool registry + pane renderers. Adding a section = add one entry to T.tools. */
(function () {
  const T = (window.T3001 = window.T3001 || {});

  T.ui = T.ui || {
    mockFilter: 'all',
    mockSelected: 'dlv_8f1a',
    mockSession: 0,
    kilnReserved: false,
    openTests: {},
    runMode: 'on-demand',
  };

  const esc = (value) =>
    String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  T.esc = esc;

  const S = () => T.state.get();
  const P = () => T.state.project();

  function blockName(project, id) {
    const block = project.blocks.find((b) => b.id === id);
    return block ? block.kind : id;
  }

  T.testSummary = function (project) {
    const tests = project.tests || [];
    const pass = tests.filter((t) => t.status === 'pass').length;
    const fail = tests.filter((t) => t.status === 'fail').length;
    const stale = tests.filter((t) => t.status === 'stale').length;
    const running = tests.filter((t) => t.status === 'running').length;
    let signal = 'none';
    if (tests.length) signal = fail ? 'fail' : stale || running ? 'stale' : 'pass';
    return { total: tests.length, pass, fail, stale, running, signal };
  };

  T.codeLabel = function (project) {
    switch (project.codeStatus) {
      case 'ready': return 'Aligned';
      case 'stale': return 'Not aligned';
      case 'generating': return 'Scaffolding…';
      case 'error': return 'Failed';
      default: return 'Not generated';
    }
  };

  /* ---------------- Preview mock apps ---------------- */

  function accentInk(hex) {
    const value = String(hex || '#6fc7be').replace('#', '');
    const full = value.length === 3 ? value.split('').map((c) => c + c).join('') : value;
    const r = parseInt(full.slice(0, 2), 16);
    const g = parseInt(full.slice(2, 4), 16);
    const b = parseInt(full.slice(4, 6), 16);
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return lum > 0.62 ? '#0b1211' : '#fffaf4';
  }

  function mockVars(design) {
    if (!design) return '';
    const t = design.tokens;
    return [
      '--m-bg:' + t.bg,
      '--m-surface:' + t.surface,
      '--m-surface-2:color-mix(in srgb, ' + t.surface + ' 86%, ' + t.ink + ')',
      '--m-ink:' + t.ink,
      '--m-muted:color-mix(in srgb, ' + t.ink + ' 58%, ' + t.surface + ')',
      '--m-border:color-mix(in srgb, ' + t.ink + ' 14%, transparent)',
      '--m-accent:' + t.accent,
      '--m-accent-ink:' + accentInk(t.accent),
      '--m-display:' + t.display,
    ].join(';');
  }

  function consoleMock(project, design) {
    const rows = project.preview.deliveries || [];
    const filter = T.ui.mockFilter;
    const visible = filter === 'failed' ? rows.filter((r) => r.status !== 'ok') : rows;
    const selected = rows.find((r) => r.id === T.ui.mockSelected) || visible[0] || rows[0];
    const statusClass = { ok: 'ok', err: 'err', retry: 'retry' };
    const statusText = { ok: '200', err: '500', retry: '429' };
    return (
      '<div class="mock-app" style="' + mockVars(design) + '">' +
        '<div class="mock-top">' +
          '<span class="mock-logo"><i></i>Hookline</span>' +
          '<span class="mock-endpoint">POST <b>/hooks/github</b></span>' +
          '<span class="mock-spacer"></span><span class="mock-avatar"></span>' +
        '</div>' +
        '<div class="mock-content">' +
          '<div class="mock-stats">' +
            '<div class="mock-stat"><div class="k">Deliveries · 24h</div><div class="v">1,284</div></div>' +
            '<div class="mock-stat"><div class="k">Success rate</div><div class="v">98.2<small>%</small></div></div>' +
            '<div class="mock-stat"><div class="k">Retrying now</div><div class="v">3</div></div>' +
          '</div>' +
          '<div class="mock-panel">' +
            '<div class="mock-panel-head"><h4>Deliveries</h4><span class="mock-spacer"></span>' +
              '<div class="mock-filter">' +
                '<button type="button" data-action="mock-filter" data-filter="all" class="' + (filter === 'all' ? 'is-active' : '') + '">All</button>' +
                '<button type="button" data-action="mock-filter" data-filter="failed" class="' + (filter === 'failed' ? 'is-active' : '') + '">Failed</button>' +
              '</div>' +
            '</div>' +
            '<table class="mock-table"><thead><tr><th>ID</th><th>Event</th><th>Endpoint</th><th>Status</th><th>Time</th></tr></thead><tbody>' +
              visible.map((row) =>
                '<tr data-action="mock-row" data-id="' + esc(row.id) + '" class="' + (selected && selected.id === row.id ? 'is-selected' : '') + '">' +
                  '<td class="mock-id">' + esc(row.id) + '</td>' +
                  '<td class="mock-event">' + esc(row.event) + '</td>' +
                  '<td class="mock-event">' + esc(row.endpoint) + '</td>' +
                  '<td><span class="mock-status ' + statusClass[row.status] + '">' + esc(row.code || statusText[row.status]) + '</span></td>' +
                  '<td class="mock-id">' + esc(row.time) + '</td>' +
                '</tr>'
              ).join('') +
            '</tbody></table>' +
            (selected
              ? '<div class="mock-detail">' +
                  '<div><div class="k">Payload · ' + esc(selected.id) + '</div><pre class="mock-payload">' + esc(selected.payload) + '</pre></div>' +
                  '<div><div class="k">Attempt</div><div class="mock-kv"><span>' + esc(selected.headers) + '</span><span>duration <b>' + esc(selected.duration) + '</b></span><span>status <b>' + esc(selected.code) + '</b></span></div></div>' +
                '</div>'
              : '') +
          '</div>' +
        '</div>' +
      '</div>'
    );
  }

  function bookingMock(project, design) {
    const sessions = project.preview.sessions || [];
    const selected = T.ui.mockSession || 0;
    return (
      '<div class="mock-app is-light" style="' + mockVars(design) + '">' +
        '<div class="mock-top">' +
          '<span class="mock-logo"><i></i>Kiln &amp; Co.</span>' +
          '<span class="mock-spacer"></span>' +
          '<span class="mock-endpoint">WINTER SESSIONS · 12 SEATS OPEN</span>' +
        '</div>' +
        '<div class="mock-hero">' +
          '<span class="eyebrow">Booking · Local</span>' +
          '<h3>Throw something you’ll keep.</h3>' +
          '<p>Small-group pottery classes in the old fire station. Clay, tools and tea are on us.</p>' +
          '<span class="mock-btn">Reserve a seat →</span>' +
        '</div>' +
        '<div class="mock-cards">' +
          sessions.map((session, index) =>
            '<button type="button" class="mock-card' + (index === selected ? ' is-selected' : '') + '" data-action="mock-card" data-index="' + index + '">' +
              '<h5>' + esc(session.title) + '</h5>' +
              '<span class="meta">' + esc(session.meta) + '</span>' +
              '<span class="price">' + esc(session.price) + ' · ' + esc(session.note) + '</span>' +
            '</button>'
          ).join('') +
        '</div>' +
      '</div>'
    );
  }

  function statusMock(project, design) {
    const services = project.preview.services || [];
    return (
      '<div class="mock-app is-light" style="' + mockVars(design) + '">' +
        '<div class="mock-top">' +
          '<span class="mock-logo"><i></i>Pulse</span>' +
          '<span class="mock-spacer"></span>' +
          '<span class="mock-endpoint">Updated 12s ago</span>' +
        '</div>' +
        '<div class="mock-hero">' +
          '<span class="eyebrow">System status</span>' +
          '<h3>All systems look steady.</h3>' +
          '<p>Checks run every minute from three regions. Degraded services appear here first.</p>' +
        '</div>' +
        '<div class="mock-status-grid">' +
          services.map((service) =>
            '<div class="mock-service">' +
              '<span class="mock-status ' + (service.state === 'Operational' ? 'ok' : 'retry') + '">' + (service.state === 'Operational' ? '●' : '!') + '</span>' +
              '<span>' + esc(service.name) + '</span>' +
              '<span class="mock-spacer" style="flex:1"></span>' +
              '<span class="mock-id">' + esc(service.state) + '</span>' +
              '<span class="bars">' + service.bars.map((bar) => '<i class="' + (bar === 'bad' ? 'bad' : '') + '"></i>').join('') + '</span>' +
            '</div>'
          ).join('') +
        '</div>' +
      '</div>'
    );
  }

  function genericMock(project, design) {
    const blocks = project.blocks || [];
    return (
      '<div class="mock-app" style="' + mockVars(design) + '">' +
        '<div class="mock-top">' +
          '<span class="mock-logo"><i></i>' + esc(project.title) + '</span>' +
          '<span class="mock-spacer"></span><span class="mock-avatar"></span>' +
        '</div>' +
        '<div class="mock-content">' +
          '<div>' +
            '<div class="k" style="font-family:var(--font-mono);font-size:8.5px;letter-spacing:.08em;text-transform:uppercase;color:var(--m-muted)">Blueprint preview</div>' +
            '<div style="font-family:var(--m-display);font-size:19px;font-weight:600;line-height:1.2;margin-top:4px">' + esc(project.brief.idea || project.title) + '</div>' +
            '<div style="color:var(--m-muted);font-size:11.5px;line-height:1.5;margin-top:6px;max-width:46ch">' + esc(project.brief.problem || '') + '</div>' +
          '</div>' +
          '<div class="mock-stats">' +
            '<div class="mock-stat"><div class="k">Blocks</div><div class="v">' + blocks.length + '</div></div>' +
            '<div class="mock-stat"><div class="k">Tests</div><div class="v">' + project.tests.length + '</div></div>' +
            '<div class="mock-stat"><div class="k">Revision</div><div class="v">' + project.rev + '</div></div>' +
          '</div>' +
          '<div class="mock-panel">' +
            '<div class="mock-panel-head"><h4>What this app is made of</h4></div>' +
            '<div class="mock-detail" style="grid-template-columns:1fr;gap:6px">' +
              blocks.map((block) =>
                '<div style="display:flex;align-items:center;gap:8px"><span class="mock-id" style="width:74px">' + esc(block.kind) + '</span><span style="font-size:11px">' + esc(block.name) + '</span></div>'
              ).join('') +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>'
    );
  }

  function previewApp(project, design) {
    const kind = project.preview.kind;
    if (kind === 'console') return consoleMock(project, design);
    if (kind === 'booking') return bookingMock(project, design);
    if (kind === 'status') return statusMock(project, design);
    if (kind === 'generic') return genericMock(project, design);
    return '<div class="mock-app"><div class="mock-content"><div class="mock-panel" style="padding:20px">Preview will appear once the brief is committed.</div></div></div>';
  }

  function previewNote(project) {
    const status = project.codeStatus;
    const text =
      status === 'ready'
        ? 'Blueprint preview — app code is generated and aligned. Open Code (C) to inspect it.'
        : status === 'stale'
          ? 'Blueprint preview — code not aligned. Run /code in AI Co-op to scaffold the latest blueprint.'
          : status === 'generating'
            ? 'Blueprint preview — app code is being scaffolded.'
            : 'Blueprint preview — code not generated. Run /code in AI Co-op to scaffold the whole app.';
    return '<div class="preview-note is-' + status + '">' + T.icon('info', 13) + '<span>' + text + '</span></div>';
  }

  function renderPreview(project, state) {
    if (project.draft || project.preview.kind === 'empty') {
      return '<div class="pane-empty">' + T.icon('play', 22) + '<strong>No preview yet</strong><span>Commit the brief and the studio will draft the interface for this project.</span><button type="button" class="btn btn--primary" data-action="open-tool" data-tool="brief">Open Project Brief</button></div>';
    }
    const mode = state.previewMode;
    const device = state.previewDevice;
    const design = T.state.design();
    const live = mode === 'live';
    return (
      '<div class="preview-toolbar">' +
        '<div class="seg" role="group" aria-label="Preview mode">' +
          '<button type="button" data-action="preview-mode" data-mode="blueprint" class="' + (!live ? 'is-active' : '') + '">Blueprint preview</button>' +
          '<button type="button" data-action="preview-mode" data-mode="live" class="' + (live ? 'is-active' : '') + '">Live app</button>' +
        '</div>' +
        '<span class="spacer"></span>' +
        '<span class="mono muted" style="font-size:10px">rev ' + project.rev + '</span>' +
      '</div>' +
      '<div class="preview-stage">' +
        (live
          ? '<div class="runner-strip">' +
              '<span class="dot dot--ready"></span><span>Running</span><span class="runner-url">http://127.0.0.1:8787</span>' +
              '<span class="spacer"></span>' +
              '<button type="button" class="btn" data-action="toast" data-message="App restarted (prototype)">Restart</button>' +
              '<button type="button" class="btn" data-action="toast" data-message="App stopped (prototype)">Stop</button>' +
            '</div>'
          : previewNote(project)) +
        '<div class="browser-frame' + (device === 'mobile' ? ' is-mobile' : '') + '">' +
          '<div class="browser-bar">' +
            '<div class="browser-dots"><span></span><span></span><span></span></div>' +
            '<div class="browser-url">' + T.icon('lock', 10) + '<span>' + esc(project.preview.url) + '</span></div>' +
            '<div class="browser-tools">' +
              '<div class="device-toggle" role="group" aria-label="Preview size">' +
                '<button type="button" data-action="preview-device" data-device="desktop" class="' + (device === 'desktop' ? 'is-active' : '') + '" aria-label="Desktop preview">' + T.icon('desktop', 13) + '</button>' +
                '<button type="button" data-action="preview-device" data-device="mobile" class="' + (device === 'mobile' ? 'is-active' : '') + '" aria-label="Mobile preview">' + T.icon('phone', 13) + '</button>' +
              '</div>' +
            '</div>' +
          '</div>' +
          '<div class="browser-body">' + previewApp(project, design) + '</div>' +
        '</div>' +
      '</div>'
    );
  }

  /* ---------------- Designs ---------------- */

  function designMini(design) {
    const t = design.tokens;
    const style = '--d-bg:' + t.bg + ';--d-surface:' + t.surface + ';--d-ink:' + t.ink + ';--d-accent:' + t.accent + ';--d-font:' + t.display + ';';
    const bar =
      '<div class="dm-bar"><span class="dm-logo"></span><span class="dm-dot"></span><span class="dm-dot"></span></div>';
    if (design.mini === 'sheet' || design.mini === 'table') {
      return (
        '<div class="design-mini" style="' + style + '">' + bar +
          '<div class="dm-title">Deliveries</div>' +
          '<div class="dm-line" style="width:70%"></div>' +
          '<div class="dm-line" style="width:52%"></div>' +
          '<div class="dm-line" style="width:60%"></div>' +
          '<div class="dm-pill" style="width:38px;height:8px"></div>' +
        '</div>'
      );
    }
    if (design.mini === 'split') {
      return (
        '<div class="design-mini" style="' + style + '">' + bar +
          '<div class="dm-row"><div class="dm-block"></div><div class="dm-block accent"></div></div>' +
          '<div class="dm-line" style="width:64%"></div>' +
        '</div>'
      );
    }
    if (design.mini === 'booking') {
      return (
        '<div class="design-mini" style="' + style + '">' + bar +
          '<div class="dm-title">Throw something<br/>you’ll keep.</div>' +
          '<div class="dm-row"><div class="dm-block"></div><div class="dm-block"></div><div class="dm-block accent"></div></div>' +
        '</div>'
      );
    }
    if (design.mini === 'status') {
      return (
        '<div class="design-mini" style="' + style + '">' + bar +
          '<div class="dm-line" style="width:46%"></div>' +
          '<div class="dm-line" style="width:74%"></div>' +
          '<div class="dm-row"><div class="dm-block accent"></div><div class="dm-block"></div></div>' +
        '</div>'
      );
    }
    return (
      '<div class="design-mini" style="' + style + '">' + bar +
        '<div class="dm-title">Deliveries</div>' +
        '<div class="dm-line" style="width:58%"></div>' +
        '<div class="dm-row"><div class="dm-block"></div><div class="dm-block"></div><div class="dm-block accent"></div></div>' +
      '</div>'
    );
  }

  function renderDesigns(project, state) {
    if (!project.designs.length) {
      return '<div class="pane-empty">' + T.icon('palette', 22) + '<strong>No design directions yet</strong><span>Commit the brief — the designer drafts distinct directions for this project.</span><button type="button" class="btn btn--primary" data-action="open-tool" data-tool="brief">Open Project Brief</button></div>';
    }
    const selected = T.state.design();
    return (
      '<div class="design-grid">' +
        project.designs.map((design) =>
          '<button type="button" class="design-card' + (selected && selected.id === design.id ? ' is-selected' : '') + '" data-action="select-design" data-design="' + esc(design.id) + '">' +
            designMini(design) +
            '<div class="design-meta">' +
              '<div class="design-name">' + esc(design.name) + (selected && selected.id === design.id ? '<span class="selected-tag">Selected</span>' : '') + '</div>' +
              '<div class="design-concept">' + esc(design.concept) + '</div>' +
              '<div class="design-swatches">' + design.swatches.map((c) => '<i style="background:' + c + '"></i>').join('') +
                '<span class="design-use">' + (selected && selected.id === design.id ? 'In use' : 'Use this design') + '</span>' +
              '</div>' +
            '</div>' +
          '</button>'
        ).join('') +
      '</div>'
    );
  }

  /* ---------------- Tests ---------------- */

  function renderTests(project, state) {
    if (!project.tests.length) {
      return '<div class="pane-empty">' + T.icon('target', 22) + '<strong>No tests yet</strong><span>Tests are written from the brief and model — one case per behaviour the app must keep.</span></div>';
    }
    const sum = T.testSummary(project);
    const open = T.ui.openTests;
    return (
      '<div class="tests-summary">' +
        '<div class="counts">' +
          '<span class="count pass"><b>' + sum.pass + '</b>passed</span>' +
          '<span class="count fail"><b>' + sum.fail + '</b>failed</span>' +
          '<span class="count stale"><b>' + sum.stale + '</b>stale</span>' +
        '</div>' +
        '<span class="spacer"></span>' +
        '<select class="select" style="width:auto;height:28px;padding:0 8px" data-change="run-mode" aria-label="When tests run">' +
          '<option value="on-demand"' + (T.ui.runMode === 'on-demand' ? ' selected' : '') + '>On demand</option>' +
          '<option value="deploy"' + (T.ui.runMode === 'deploy' ? ' selected' : '') + '>Every deploy</option>' +
        '</select>' +
        '<button type="button" class="btn btn--primary btn--sm" data-action="run-tests">' + T.icon('play', 12) + ' Run tests</button>' +
      '</div>' +
      '<div class="tests-list">' +
        project.tests.map((test) => {
          const focused = state.focusTest === test.id;
          const expanded = focused || test.status === 'fail' || open[test.id];
          const statusLabel = test.status === 'running' ? 'running' : test.status;
          const detail = test.detail || (test.status === 'pass' ? 'Passed. Target block is present and the expectation holds.' : 'Not run since the last blueprint change.');
          return (
            '<div class="test-row status-' + test.status + (focused ? ' is-focus' : '') + '" data-test-row="' + esc(test.id) + '">' +
              '<button type="button" class="test-row-head" data-action="toggle-test" data-test="' + esc(test.id) + '">' +
                '<span class="dot"></span>' +
                '<span class="test-label">' + esc(test.label) + '</span>' +
                '<span class="target-chip">' + esc(blockName(project, test.target)) + '</span>' +
                '<span class="test-status-label">' + esc(statusLabel) + '</span>' +
              '</button>' +
              (expanded
                ? '<div class="test-detail">' +
                    '<span class="test-detail-strong">' + esc(detail) + '</span>' +
                    (test.hint ? '<div class="test-hint">' + esc(test.hint) + '</div>' : '') +
                  '</div>'
                : '') +
            '</div>'
          );
        }).join('') +
      '</div>'
    );
  }

  /* ---------------- Code ---------------- */

  function highlightLine(line) {
    const trimmed = line.trim();
    if (trimmed.startsWith('//') || trimmed.startsWith('--') || trimmed.startsWith('#')) {
      return '<span class="tok-com">' + esc(line) + '</span>';
    }
    return esc(line);
  }

  function renderCode(project, state) {
    if (project.draft) {
      return '<div class="pane-empty">' + T.icon('code', 22) + '<strong>Nothing to scaffold yet</strong><span>Commit the brief, then run <code>/code</code> in AI Co-op to scaffold the whole app.</span></div>';
    }
    const status = project.codeStatus;
    const bannerText =
      status === 'ready'
        ? 'App code generated and aligned with rev ' + project.rev + ' · ' + project.files.length + ' files.'
        : status === 'stale'
          ? 'Blueprint changed since the last scaffold — run /code to update in place.'
          : status === 'generating'
            ? 'Scaffolding app code from the blueprint…'
            : 'No app code yet — run /code to scaffold the whole project.';
    const bannerAction =
      status === 'generating'
        ? '<span style="width:14px;height:14px;border:2px solid var(--ink-700);border-top-color:var(--teal);border-radius:50%;animation:pulse .9s infinite"></span>'
        : '<button type="button" class="btn btn--sm' + (status === 'stale' || status === 'none' ? ' btn--primary' : '') + '" data-action="run-code">' + T.icon('terminal', 12) + ' ' + (status === 'ready' ? 'Scaffold again' : 'Run /code') + '</button>';

    let body = '';
    if (state.codeTab === 'blueprint') {
      body =
        '<div class="blueprint-code">' +
          project.blueprint.split('\n').map((line) => '<div class="code-line"><span class="ln"></span><span class="lc">' + highlightLine(line) + '</span></div>').join('') +
        '</div>';
    } else if (!project.files.length) {
      body = '<div class="code-empty">' + T.icon('code', 22) + '<strong>No app files yet</strong><span>Run <code>/code</code> in AI Co-op to scaffold the app from the blueprint.</span></div>';
    } else {
      const active = project.files.find((f) => f.path === state.codeFile) || project.files[0];
      const block = state.highlightBlock ? project.blocks.find((b) => b.id === state.highlightBlock) : null;
      const range = block && block.code && block.code.file === active.path ? block.code : null;
      body =
        '<div class="code-split">' +
          '<div class="code-files">' +
            project.files.map((file) =>
              '<button type="button" class="code-file' + (file.path === active.path ? ' is-active' : '') + '" data-action="code-file" data-file="' + esc(file.path) + '">' +
                '<span class="file-mark' + (file.tests ? ' tests' : file.touched ? ' touched' : '') + '"></span>' + esc(file.path) +
              '</button>'
            ).join('') +
          '</div>' +
          '<div class="code-view" id="code-view">' +
            active.lines.map((line, index) => {
              const n = index + 1;
              const hot = range && n >= range.start && n <= range.end;
              return '<div class="code-line' + (hot ? ' is-highlight' : '') + '"><span class="ln">' + n + '</span><span class="lc">' + highlightLine(line) + '</span></div>';
            }).join('') +
          '</div>' +
        '</div>';
    }

    return (
      '<div class="code-banner is-' + status + '">' +
        '<span class="dot dot--' + (status === 'ready' ? 'ready' : status === 'stale' ? 'stale' : status === 'generating' ? 'working' : 'none') + '"></span>' +
        '<span>' + esc(bannerText) + '</span><span class="spacer"></span>' + bannerAction +
      '</div>' +
      '<div class="code-tabs" role="tablist">' +
        '<button type="button" class="code-tab' + (state.codeTab === 'blueprint' ? ' is-active' : '') + '" data-action="code-tab" data-tab="blueprint">' + T.icon('file', 13) + ' Blueprint · tessera.tsr</button>' +
        '<button type="button" class="code-tab' + (state.codeTab === 'app' ? ' is-active' : '') + '" data-action="code-tab" data-tab="app">' + T.icon('code', 13) + ' App code' + (project.files.length ? ' <span class="muted mono" style="font-size:9.5px">' + project.files.length + '</span>' : '') + '</button>' +
      '</div>' +
      body
    );
  }

  /* ---------------- Docs ---------------- */

  function renderDocs(project) {
    if (!project.docs.length) {
      return '<div class="pane-empty">' + T.icon('book', 22) + '<strong>No docs yet</strong><span>Research, decisions, strategy and test notes appear here as the project takes shape.</span></div>';
    }
    return (
      project.docs.map((doc) =>
        '<details class="doc-card">' +
          '<summary>' +
            '<span class="doc-title"><span class="doc-kind">' + esc(doc.kind) + '</span>' + esc(doc.title) + '<span class="chev">' + T.icon('chevron-down', 14) + '</span></span>' +
            '<span class="doc-summary">' + esc(doc.summary) + '</span>' +
          '</summary>' +
          '<div class="doc-sections">' +
            doc.sections.map((section) => '<div class="doc-section"><h4>' + esc(section.h) + '</h4><p>' + esc(section.p) + '</p></div>').join('') +
          '</div>' +
        '</details>'
      ).join('')
    );
  }

  /* ---------------- History ---------------- */

  function renderHistory(project) {
    if (!project.commits.length) {
      return '<div class="pane-empty">' + T.icon('history', 22) + '<strong>No commits yet</strong><span>Committing the brief creates the first snapshot.</span></div>';
    }
    return (
      '<div class="history-head"><span class="branch">' + T.icon('branch', 12) + esc(project.branch) + '</span><span>' + project.commits.length + ' commits</span></div>' +
      '<div class="history-list">' +
        project.commits.map((commit) =>
          '<div class="history-row' + (commit.head ? ' is-head' : '') + (commit.offshoot ? ' is-branch' : '') + '">' +
            '<span class="history-graph"><span class="history-dot"></span></span>' +
            '<span class="h-hash">' + esc(commit.hash) + '</span>' +
            '<span class="h-msg">' + esc(commit.msg) + '</span>' +
            (commit.head ? '<span class="h-tag">HEAD</span>' : '') +
            '<span class="h-time">' + esc(commit.time) + '</span>' +
            '<button type="button" class="btn btn--ghost btn--sm h-restore" data-action="restore-commit" data-hash="' + esc(commit.hash) + '">Restore</button>' +
          '</div>'
        ).join('') +
      '</div>'
    );
  }

  /* ---------------- Plan ---------------- */

  function renderPlan(project) {
    if (!project.plan.length) {
      return '<div class="pane-empty">' + T.icon('layers', 22) + '<strong>No production plan yet</strong><span>Runtime, data and rollout are derived from the blueprint and tuning bars.</span></div>';
    }
    return (
      '<div class="plan-list">' +
        project.plan.map((row, index) =>
          '<details class="plan-row"' + (index === 0 ? ' open' : '') + '>' +
            '<summary><span class="plan-label">' + esc(row.label) + '</span><span class="plan-value">' + esc(row.value) + '</span><span class="chev">' + T.icon('chevron-down', 14) + '</span></summary>' +
            '<div class="plan-detail"><ul>' + row.detail.map((line) => '<li>' + esc(line) + '</li>').join('') + '</ul></div>' +
          '</details>'
        ).join('') +
      '</div>'
    );
  }

  /* ---------------- Brief ---------------- */

  function renderBrief(project) {
    if (project.draft) {
      const b = project.brief;
      return (
        '<form class="brief-form" id="brief-form">' +
          '<label>Idea<textarea class="textarea" name="idea" placeholder="What is the app?">' + esc(b.idea) + '</textarea></label>' +
          '<label>Problem<textarea class="textarea" name="problem" placeholder="What is painful today?">' + esc(b.problem) + '</textarea></label>' +
          '<label>Audience<input class="input" name="audience" placeholder="Who is it for?" value="' + esc(b.audience) + '" /></label>' +
          '<div><button type="submit" class="btn btn--primary">' + T.icon('check', 13) + ' Commit brief</button></div>' +
        '</form>'
      );
    }
    const b = project.brief;
    return (
      '<div style="display:flex;align-items:center;gap:8px"><span class="brief-status">' + T.icon('lock', 11) + ' Locked after commit</span><span class="muted" style="font-size:11px">Changes go through AI Co-op.</span></div>' +
      '<div class="brief-field"><span class="brief-label">Idea</span><span class="brief-value">' + esc(b.idea) + '</span></div>' +
      '<div class="brief-field"><span class="brief-label">Problem</span><span class="brief-value">' + esc(b.problem) + '</span></div>' +
      '<div class="brief-field"><span class="brief-label">Audience</span><span class="brief-value">' + esc(b.audience) + '</span></div>' +
      '<div class="brief-field"><span class="brief-label">Directions requested</span><span class="brief-value">' + esc(b.directions) + ' design directions</span></div>' +
      (b.references && b.references.length
        ? '<div class="brief-field"><span class="brief-label">References</span><div class="brief-refs">' +
            b.references.map((ref) => '<span class="brief-ref">' + T.icon(ref.kind === 'image' ? 'file' : 'external', 11) + esc(ref.label) + '</span>').join('') +
          '</div></div>'
        : '')
    );
  }

  /* ---------------- Config ---------------- */

  function renderConfig(project) {
    return (
      '<div class="config-list">' +
        (project.config.length
          ? project.config.map((item, index) =>
              '<div class="config-row">' +
                '<span class="config-key">' + esc(item.key) + '</span>' +
                '<span class="config-value">' + esc(item.value) + '</span>' +
                '<span class="config-source">' + esc(item.source) + '</span>' +
                '<button type="button" class="icon-btn" data-action="config-remove" data-index="' + index + '" aria-label="Remove ' + esc(item.key) + '">' + T.icon('x', 13) + '</button>' +
              '</div>'
            ).join('')
          : '<div class="config-row"><span class="muted">No config keys yet.</span></div>') +
      '</div>' +
      '<form class="config-add" id="config-form">' +
        '<input class="input mono" name="key" placeholder="KEY_NAME" aria-label="Config key" />' +
        '<input class="input mono" name="value" placeholder="value" aria-label="Config value" />' +
        '<button type="submit" class="btn">' + T.icon('plus', 12) + ' Add</button>' +
      '</form>'
    );
  }

  /* ---------------- Registry ---------------- */

  T.tools = [
    {
      id: 'preview', label: 'Preview', icon: 'play', shortcut: 'P', stage: true,
      headActions: () => '<button type="button" class="icon-btn" data-action="toast" data-message="Preview refreshed">' + T.icon('refresh', 14) + '</button>',
      render: renderPreview,
    },
    {
      id: 'designs', label: 'Designs', icon: 'palette', shortcut: 'D',
      headActions: (project) => project.designs.length
        ? '<button type="button" class="btn btn--sm" data-action="regen-designs">' + T.icon('refresh', 12) + ' Regenerate</button>'
        : '',
      render: renderDesigns,
    },
    { id: 'tests', label: 'Tests', icon: 'target', shortcut: 'T', badge: (project) => T.testSummary(project).signal, render: renderTests },
    {
      id: 'code', label: 'Code', icon: 'code', shortcut: 'C',
      badge: (project) => (project.codeStatus === 'generating' ? 'working' : project.codeStatus === 'ready' ? 'ready' : project.codeStatus === 'stale' ? 'stale' : 'none'),
      render: renderCode,
    },
    { id: 'docs', label: 'Docs', icon: 'book', shortcut: '', render: renderDocs },
    {
      id: 'history', label: 'History', icon: 'history', shortcut: 'H',
      headActions: () => '<button type="button" class="btn btn--sm" data-action="commit-snapshot">' + T.icon('plus', 12) + ' Commit snapshot</button>',
      render: renderHistory,
    },
    { id: 'plan', label: 'Production plan', icon: 'layers', shortcut: '', render: renderPlan },
    { id: 'brief', label: 'Project Brief', icon: 'compass', shortcut: 'B', render: renderBrief },
    { id: 'config', label: 'Config', icon: 'sliders', shortcut: '', render: renderConfig },
  ];

  T.toolById = Object.fromEntries(T.tools.map((tool) => [tool.id, tool]));
})();
