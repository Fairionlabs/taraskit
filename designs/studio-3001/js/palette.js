/* Command palette (⌘K), block flyout and shortcut sheet. */
(function () {
  const T = (window.T3001 = window.T3001 || {});
  const esc = T.esc;
  const S = () => T.state.get();

  function fuzzy(needle, haystack) {
    let index = 0;
    for (const char of needle) {
      index = haystack.indexOf(char, index);
      if (index === -1) return false;
      index += 1;
    }
    return true;
  }

  T.buildPaletteItems = function (query) {
    const state = S();
    const project = T.state.project();
    const q = (query || '').trim().toLowerCase();
    const items = [];

    T.tools.forEach((tool) => {
      items.push({
        group: 'Tools', label: tool.label, hint: tool.shortcut || '', icon: tool.icon,
        run: () => T.state.set({ tool: tool.id, deckCollapsed: false, deckMaximized: false, paletteOpen: false }),
      });
    });

    const actions = [
      { label: 'Focus canvas', hint: 'F', icon: 'maximize', run: () => T.app.toggleFocus() },
      { label: 'Run tests', hint: '', icon: 'target', run: () => T.app.runTests() },
      { label: 'Commit snapshot', hint: '', icon: 'history', run: () => T.app.commitSnapshot() },
      { label: 'Toggle AI Co-op', hint: '/', icon: 'terminal', run: () => T.app.toggleCoop() },
      { label: 'Layout: Build', hint: '1', icon: 'grid', run: () => T.app.applyLayout('build') },
      { label: 'Layout: Review', hint: '2', icon: 'target', run: () => T.app.applyLayout('review') },
      { label: 'Layout: Ship', hint: '3', icon: 'code', run: () => T.app.applyLayout('ship') },
      { label: 'New project', hint: '', icon: 'plus', run: () => T.app.newProject() },
      { label: 'Keyboard shortcuts', hint: '?', icon: 'keyboard', run: () => T.state.set({ paletteOpen: false, shortcutsOpen: true }) },
    ];
    actions.forEach((action) => {
      items.push({ group: 'Actions', label: action.label, hint: action.hint, icon: action.icon, run: action.run });
    });

    if (!project.draft) {
      T.catalog.forEach((item) => {
        if (project.blocks.some((block) => block.id === item.key)) return;
        items.push({
          group: 'Add block', label: 'Add ' + item.label, hint: item.kind, icon: 'plus',
          run: () => T.app.addBlock(item.key),
        });
      });
    }

    if (q) {
      items.push({
        group: 'AI Co-op', label: 'Ask AI: “' + query.trim() + '”', hint: 'Enter', icon: 'terminal',
        run: () => {
          T.state.set({ paletteOpen: false });
          T.app.openCoopWith(query.trim());
        },
      });
    }

    if (!q) return items;
    const filtered = items.filter((item) => fuzzy(q, (item.group + ' ' + item.label).toLowerCase()));
    filtered.sort((a, b) => {
      const aStart = a.label.toLowerCase().startsWith(q) ? 0 : 1;
      const bStart = b.label.toLowerCase().startsWith(q) ? 0 : 1;
      return aStart - bStart;
    });
    return filtered;
  };

  T.renderPaletteList = function (items, activeIndex) {
    if (!items.length) return '<div class="cmd-empty">No matches.</div>';
    let html = '';
    let lastGroup = '';
    items.forEach((item, index) => {
      if (item.group !== lastGroup) {
        html += '<div class="cmd-group">' + esc(item.group) + '</div>';
        lastGroup = item.group;
      }
      html +=
        '<button type="button" class="cmd-item' + (index === activeIndex ? ' is-active' : '') + '" data-action="palette-run" data-index="' + index + '">' +
          '<span class="cmd-item-icon">' + T.icon(item.icon, 14) + '</span>' +
          '<span class="cmd-item-label">' + esc(item.label) + '</span>' +
          (item.hint ? '<span class="cmd-item-hint">' + esc(item.hint) + '</span>' : '') +
        '</button>';
    });
    return html;
  };

  T.renderPalette = function () {
    const state = S();
    if (!state.paletteOpen) return '';
    const items = T.buildPaletteItems(state.paletteQuery);
    const active = Math.min(state.paletteIndex, Math.max(items.length - 1, 0));
    return (
      '<div class="overlay" data-action="close-palette-backdrop">' +
        '<div class="cmd" role="dialog" aria-modal="true" aria-label="Command palette">' +
          '<div class="cmd-input-row">' +
            '<span class="cmd-icon">' + T.icon('search', 16) + '</span>' +
            '<input id="cmd-input" class="cmd-input" type="text" placeholder="Jump to a tool, run an action, add a block…" value="' + esc(state.paletteQuery) + '" autocomplete="off" spellcheck="false" />' +
            '<kbd>esc</kbd>' +
          '</div>' +
          '<div class="cmd-list" id="cmd-list">' + T.renderPaletteList(items, active) + '</div>' +
          '<div class="cmd-foot"><span><kbd>↑</kbd><kbd>↓</kbd> navigate</span><span><kbd>↵</kbd> run</span><span><kbd>esc</kbd> close</span></div>' +
        '</div>' +
      '</div>'
    );
  };

  T.renderFlyout = function () {
    const state = S();
    if (!state.flyoutOpen) return '';
    const project = T.state.project();
    const present = new Set(project.blocks.map((b) => b.id));
    const groups = [
      { id: 'interface', title: 'Interfaces', note: 'who the app talks to' },
      { id: 'core', title: 'Core loop', note: 'minimum to run' },
      { id: 'modifier', title: 'Modifiers', note: 'auto from bars' },
    ];
    return (
      '<div class="flyout-head"><h3>Blocks</h3><button type="button" class="icon-btn" data-action="close-flyout" aria-label="Close blocks">' + T.icon('x', 14) + '</button></div>' +
      '<div class="flyout-body">' +
        (project.draft ? '<div class="muted" style="padding:8px;font-size:12px">Commit the brief before adding blocks.</div>' : '') +
        groups.map((group) => {
          const items = T.catalog.filter((item) => item.group === group.id);
          return (
            '<div class="flyout-group">' +
              '<div class="flyout-group-title"><span>' + group.title + '</span><span>' + group.note + '</span></div>' +
              items.map((item) => {
                const has = present.has(item.key);
                return (
                  '<button type="button" class="flyout-item' + (has ? ' is-present' : '') + '" draggable="' + (!has && !project.draft) + '" data-catalog="' + esc(item.key) + '" data-action="flyout-block" data-block="' + esc(item.key) + '">' +
                    '<span class="flyout-icon tone-' + item.tone + '">' + T.icon(item.group === 'interface' ? 'radio' : item.group === 'core' ? 'box' : 'layers', 14) + '</span>' +
                    '<span class="flyout-text"><span class="flyout-name">' + esc(item.label) + '</span><span class="flyout-sub">' + esc(item.kind) + ' · ' + esc(item.ports.map((p) => (p.dir === 'in' ? 'in ' : 'out ') + p.name).join(' / ')) + '</span></span>' +
                    '<span class="flyout-state">' + (has ? T.icon('check', 13) : T.icon('plus', 13)) + '</span>' +
                  '</button>'
                );
              }).join('') +
            '</div>'
          );
        }).join('') +
      '</div>'
    );
  };

  T.renderShortcuts = function () {
    const state = S();
    if (!state.shortcutsOpen) return '';
    const rows = [
      ['⌘K', 'Command palette'],
      ['/', 'Focus AI Co-op'],
      ['P', 'Preview'],
      ['D', 'Designs'],
      ['T', 'Tests'],
      ['C', 'Code'],
      ['H', 'History'],
      ['B', 'Project Brief'],
      ['A', 'Block palette'],
      ['F', 'Focus canvas'],
      ['1 2 3', 'Build / Review / Ship'],
      ['Esc', 'Dismiss the top layer'],
    ];
    return (
      '<div class="overlay overlay--center" data-action="close-shortcuts-backdrop">' +
        '<div class="sheet" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts">' +
          '<div class="sheet-head"><h3>Keyboard shortcuts</h3><button type="button" class="icon-btn" data-action="close-shortcuts" aria-label="Close shortcuts">' + T.icon('x', 14) + '</button></div>' +
          '<div class="sheet-body">' +
            rows.map((row) =>
              '<div class="sheet-row"><span class="keys">' + row[0].split(' ').map((k) => '<kbd>' + esc(k) + '</kbd>').join('') + '</span><span>' + esc(row[1]) + '</span></div>'
            ).join('') +
            '<div class="sheet-note">Single keys are ignored while typing in an input, textarea or the Co-op bar.</div>' +
          '</div>' +
        '</div>' +
      '</div>'
    );
  };
})();
