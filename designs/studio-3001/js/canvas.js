/* Canvas: program graph, test pills, floating inspector, tuning panel. */
(function () {
  const T = (window.T3001 = window.T3001 || {});
  const esc = T.esc;
  const S = () => T.state.get();
  const P = () => T.state.project();

  const LANES = [
    { group: 'interface', title: 'Interfaces', note: 'who the app talks to' },
    { group: 'core', title: 'Core loop', note: 'minimum to run' },
    { group: 'modifier', title: 'Modifiers', note: 'auto from bars' },
  ];

  function blockCard(block, selected, fresh) {
    const isMod = block.group === 'modifier';
    return (
      '<div role="button" tabindex="0" class="block-card tone-' + block.tone + (isMod ? ' block-card--mod' : '') +
        (selected ? ' is-selected' : '') + (fresh ? ' is-fresh' : '') + '" data-action="select-block" data-block="' + esc(block.id) + '">' +
        '<div class="block-top"><span>' + esc(block.kind) + '</span><span class="block-aud">' + esc(block.audience === 'auto' ? 'auto' : block.audience) + '</span></div>' +
        '<div class="block-name">' + esc(block.name) + '</div>' +
        '<div class="block-desc">' + esc(block.desc) + '</div>' +
        (isMod
          ? ''
          : '<div class="block-ports">' +
              block.ports.map((port) => '<span class="port-chip ' + (port.dir === 'in' ? 'is-in' : 'is-out') + '">' + (port.dir === 'in' ? '← ' : '') + esc(port.name) + (port.dir === 'out' ? ' →' : '') + '</span>').join('') +
            '</div>') +
        (isMod
          ? ''
          : '<div class="block-tags">' + (block.tags || []).map((tag) => '<span class="tag">' + esc(tag) + '</span>').join('') + '</div>') +
      '</div>'
    );
  }

  T.renderCanvas = function () {
    const state = S();
    const project = P();

    if (project.draft) {
      return (
        '<div class="canvas-head">' +
          '<span class="canvas-title">Program graph <span class="badge">draft</span></span>' +
          '<span class="canvas-meta">no blocks yet</span>' +
        '</div>' +
        '<div class="canvas-empty">' +
          '<div class="canvas-empty-card">' +
            '<span class="eyebrow">Empty blueprint</span>' +
            '<h2>Start with the brief</h2>' +
            '<p>The studio reads the idea, problem and audience, then proposes blocks, tests and design directions for you to shape.</p>' +
            '<button type="button" class="btn btn--primary" data-action="open-tool" data-tool="brief">Open Project Brief</button>' +
          '</div>' +
        '</div>'
      );
    }

    const fresh = state.freshBlock;
    const lanes = LANES.map((lane) => {
      const blocks = project.blocks.filter((block) => block.group === lane.group);
      if (!blocks.length) return '';
      const gridClass = lane.group === 'modifier' ? 'block-grid block-grid--mods' : 'block-grid';
      return (
        '<section class="lane" data-lane="' + lane.group + '">' +
          '<div class="lane-title"><span>' + lane.title + '</span><span class="lane-note">' + lane.note + '</span></div>' +
          '<div class="' + gridClass + '">' +
            blocks.map((block) => blockCard(block, state.selectedBlock === block.id, fresh === block.id)).join('') +
          '</div>' +
        '</section>'
      );
    }).join('');

    const tests = project.tests.length
      ? '<section class="lane" data-lane="tests">' +
          '<div class="lane-title"><span>Tests</span><span class="lane-note">' + project.tests.length + ' from brief + model</span></div>' +
          '<div class="test-pills">' +
            project.tests.map((test) =>
              '<button type="button" class="test-pill status-' + test.status + '" data-action="open-test" data-test="' + esc(test.id) + '">' +
                '<span class="dot"></span><span class="pill-label">' + esc(test.label) + '</span>' +
              '</button>'
            ).join('') +
          '</div>' +
        '</section>'
      : '';

    return (
      '<div class="canvas-head">' +
        '<span class="canvas-title">Program graph <span class="badge">rev ' + project.rev + '</span></span>' +
        '<span class="canvas-meta">' + project.blocks.length + ' blocks · compiled ' + esc(project.compiled || '09:21:33') + '</span>' +
        '<div class="canvas-head-actions">' +
          '<button type="button" class="btn btn--ghost btn--sm" data-action="focus-canvas" title="Collapse the deck and focus the graph">' + T.icon('maximize', 13) + ' Focus</button>' +
        '</div>' +
      '</div>' +
      '<div class="canvas-body">' +
        lanes + tests +
        '<div class="drop-zone" data-dropzone="1" data-action="open-flyout">' + T.icon('plus', 14) + ' Drop a block here or press A to add one</div>' +
      '</div>'
    );
  };

  T.renderInspector = function () {
    const state = S();
    const project = P();
    if (!state.selectedBlock || project.draft) return '';
    const block = project.blocks.find((b) => b.id === state.selectedBlock);
    if (!block) return '';
    const code = block.code;
    return (
      '<div class="inspector-head">' +
        '<span class="inspector-kind tone-' + block.tone + '"><span class="dot" style="background:var(--tone)"></span>' + esc(block.kind) + '</span>' +
        '<button type="button" class="icon-btn" data-action="close-inspector" aria-label="Close inspector">' + T.icon('x', 14) + '</button>' +
      '</div>' +
      '<div class="inspector-body">' +
        '<div class="inspector-name">' + esc(block.name) + '</div>' +
        '<div class="inspector-desc">' + esc(block.desc) + '</div>' +
        '<div>' +
          '<div class="inspector-section-title">Ports</div>' +
          '<div class="port-list">' +
            block.ports.map((port) =>
              '<div class="port-row ' + (port.dir === 'in' ? 'is-in' : 'is-out') + '">' +
                '<span class="port-dir">' + (port.dir === 'in' ? 'in' : 'out') + '</span>' +
                '<span class="port-name">' + esc(port.name) + '</span>' +
                (port.note ? '<span class="port-note">' + esc(port.note) + '</span>' : '') +
              '</div>'
            ).join('') +
          '</div>' +
        '</div>' +
        '<div>' +
          '<div class="inspector-section-title">Blueprint</div>' +
          '<div class="block-tags">' + (block.tags || []).map((tag) => '<span class="tag">' + esc(tag) + '</span>').join('') + '</div>' +
        '</div>' +
        '<div>' +
          '<div class="inspector-section-title">Code lives in</div>' +
          '<div class="inspector-code">' +
            (code
              ? '<span>' + esc(code.file) + ' ' + code.start + '–' + code.end + '</span>' +
                '<button type="button" class="btn btn--sm" data-action="view-code" data-block="' + esc(block.id) + '">' + T.icon('code', 12) + ' View code</button>'
              : '<span class="muted">Not mapped yet</span>') +
          '</div>' +
        '</div>' +
        '<div class="inspector-actions">' +
          '<button type="button" class="btn btn--danger btn--sm" data-action="remove-block" data-block="' + esc(block.id) + '">' + T.icon('trash', 12) + ' Remove block</button>' +
        '</div>' +
      '</div>'
    );
  };

  T.renderTuning = function () {
    const state = S();
    const project = P();
    if (project.draft) return '';
    if (!state.tuningOpen) {
      return '<button type="button" class="tune-pill" data-action="toggle-tuning">' + T.icon('sliders', 14) + ' Tune <span class="tune-count">8 bars</span></button>';
    }
    const defs = T.sliderDefs;
    return (
      '<div class="tuning-panel">' +
        '<div class="tuning-head">' +
          '<h3>Tuning bench</h3>' +
          '<span class="tuning-note">Retunes blocks, code, plan and tests</span>' +
          '<div class="tuning-head-actions">' +
            '<button type="button" class="btn btn--ghost btn--sm" data-action="tuning-reset">Reset</button>' +
            '<button type="button" class="icon-btn" data-action="toggle-tuning" aria-label="Close tuning bench">' + T.icon('x', 14) + '</button>' +
          '</div>' +
        '</div>' +
        '<div class="tuning-grid">' +
          defs.map((def) => {
            const value = project.sliders[def.key];
            return (
              '<div class="tuning-row">' +
                '<label for="tune-' + def.key + '">' + esc(def.label) + '</label>' +
                '<input id="tune-' + def.key + '" type="range" min="0" max="100" value="' + value + '" data-tuning="' + def.key + '" />' +
                '<span class="tuning-val" data-tuning-val="' + def.key + '">' + value + ' · ' + T.sliderLevel(value) + '</span>' +
              '</div>'
            );
          }).join('') +
        '</div>' +
      '</div>'
    );
  };
})();
