/* AI Co-op: prompt bar, transcript, slash-command suggestions, scripted replies. */
(function () {
  const T = (window.T3001 = window.T3001 || {});
  const esc = T.esc;

  const COMMANDS = [
    { cmd: '/code', desc: 'Scaffold the app from the blueprint', usage: '/code [note]' },
    { cmd: '/tests', desc: 'Run the project tests', usage: '/tests' },
    { cmd: '/add', desc: 'Add a block (e.g. /add cache)', usage: '/add <block>' },
    { cmd: '/commit', desc: 'Commit a snapshot', usage: '/commit' },
    { cmd: '/status', desc: 'Summarize blocks, tests and code', usage: '/status' },
    { cmd: '/help', desc: 'List commands', usage: '/help' },
    { cmd: '/clear', desc: 'Clear this transcript', usage: '/clear' },
  ];
  T.coopCommands = COMMANDS;

  const transcripts = {};

  T.coopLines = function (project) {
    if (!transcripts[project.id]) {
      transcripts[project.id] = (project.coopLines || []).map((line) => Object.assign({}, line));
    }
    return transcripts[project.id];
  };

  T.renderCoopTranscript = function () {
    const root = document.getElementById('coop-transcript');
    if (!root) return;
    const project = T.state.project();
    const lines = T.coopLines(project);
    root.innerHTML = lines.length
      ? lines.map((line) =>
          '<div class="coop-line is-' + line.who + '"><span class="coop-who">' + (line.who === 'user' ? 'you' : 'ai') + '</span><span class="coop-text">' + esc(line.text) + '</span></div>'
        ).join('')
      : '<div class="coop-line is-ai"><span class="coop-who">ai</span><span class="coop-text">Ask in plain language or type / for commands. Try <code>/code</code>, <code>/tests</code> or <code>/add cache</code>.</span></div>';
    root.scrollTop = root.scrollHeight;
  };

  T.renderCoopMetrics = function () {
    const root = document.getElementById('coop-metrics');
    if (!root) return;
    const project = T.state.project();
    const sum = T.testSummary(project);
    root.innerHTML =
      '<span>model <b>deepseek-v4.1-flash</b></span>' +
      '<span>agent <b>tessera-coop</b></span>' +
      '<span>context <b>12.4k</b></span>' +
      '<span>steps <b>' + (T.ui.coopSteps || 3) + '</b></span>' +
      '<span>tests <b>' + sum.pass + '/' + sum.total + '</b></span>';
  };

  T.coopSuggestions = function (value) {
    const text = (value || '').trim();
    if (!text.startsWith('/')) return [];
    const first = text.split(/\s+/)[0].toLowerCase();
    if (text.includes(' ')) return [];
    return COMMANDS.filter((item) => item.cmd.startsWith(first));
  };

  T.renderCoopSuggest = function (value) {
    const root = document.getElementById('coop-suggest');
    if (!root) return;
    const items = T.coopSuggestions(value);
    if (!items.length) {
      root.hidden = true;
      root.innerHTML = '';
      return;
    }
    root.hidden = false;
    root.innerHTML = items
      .map((item) =>
        '<button type="button" data-action="coop-suggest" data-cmd="' + item.cmd + '"><span>' + esc(item.cmd) + '</span><span class="suggest-desc">' + esc(item.desc) + '</span></button>'
      )
      .join('');
  };

  function push(line) {
    const project = T.state.project();
    T.coopLines(project).push(line);
    T.ui.coopSteps = (T.ui.coopSteps || 3) + 1;
    T.renderCoopTranscript();
    T.renderCoopMetrics();
  }

  T.coop = {
    ai(text) { push({ who: 'ai', text }); },
    user(text) { push({ who: 'user', text }); },
    expand() {
      if (!T.state.get().coopOpen) T.state.set({ coopOpen: true, coopExpanded: true });
      else if (!T.state.get().coopExpanded) T.state.set({ coopExpanded: true });
    },
  };

  T.submitCoop = function (raw) {
    const text = (raw || '').trim();
    if (!text) return;
    const project = T.state.project();
    T.coop.user(text);
    T.coop.expand();

    if (text.startsWith('/')) {
      const [head, ...rest] = text.split(/\s+/);
      const cmd = head.toLowerCase();
      const arg = rest.join(' ');
      if (cmd === '/help') {
        T.coop.ai(COMMANDS.map((c) => c.usage + ' — ' + c.desc).join('\n'));
      } else if (cmd === '/clear') {
        transcripts[project.id] = [];
        T.renderCoopTranscript();
      } else if (cmd === '/status') {
        const sum = T.testSummary(project);
        T.coop.ai(
          project.title + ' · rev ' + project.rev + '\n' +
          project.blocks.length + ' blocks, ' + project.tests.length + ' tests (' + sum.pass + ' passing, ' + sum.fail + ' failing)\n' +
          'Code: ' + T.codeLabel(project).toLowerCase() + (project.files.length ? ' · ' + project.files.length + ' files' : '')
        );
      } else if (cmd === '/tests') {
        T.coop.ai('Running the project tests…');
        T.app.runTests();
      } else if (cmd === '/commit') {
        T.app.commitSnapshot();
      } else if (cmd === '/code') {
        T.app.runCode(arg);
      } else if (cmd === '/add') {
        const key = arg.trim().toLowerCase();
        const item = T.catalog.find((c) => c.key === key || c.label.toLowerCase() === key);
        if (!item) {
          T.coop.ai('I can add: ' + T.catalog.map((c) => c.key).join(', ') + '. Try /add cache.');
        } else {
          T.app.addBlock(item.key, true);
        }
      } else {
        T.coop.ai('Unknown command ' + head + '. Type /help to see what I can run.');
      }
      return;
    }

    const lower = text.toLowerCase();
    if (/(add|include|need).*(cache)/.test(lower)) {
      T.app.addBlock('cache', true);
      return;
    }
    if (/(faster|performance|speed up)/.test(lower)) {
      project.sliders.performance = Math.min(100, project.sliders.performance + 10);
      project.sliders.speed = Math.min(100, project.sliders.speed + 6);
      T.app.markRetuned('Raised Performance and Speed');
      T.coop.ai('Raised Performance to ' + project.sliders.performance + ' and Speed to ' + project.sliders.speed + '. Code needs re-aligning — run /code.');
      return;
    }
    if (/test/.test(lower)) {
      T.coop.ai('Running the project tests now.');
      T.app.runTests();
      return;
    }
    if (/(scaffold|code|build the app)/.test(lower)) {
      T.app.runCode('');
      return;
    }
    if (/design/.test(lower)) {
      T.state.set({ tool: 'designs', deckCollapsed: false });
      T.coop.ai('Opening Designs — ' + project.designs.length + ' directions for ' + project.title + '.');
      return;
    }
    if (/add block|new block/.test(lower)) {
      T.state.set({ flyoutOpen: true });
      T.coop.ai('Block palette is open. Pick a block or say /add <name>.');
      return;
    }
    const sum = T.testSummary(project);
    T.coop.ai(
      'Noted. In this prototype I would turn that into a blueprint change on ' + project.title +
      ' (' + project.blocks.length + ' blocks, ' + project.tests.length + ' tests, ' + sum.fail + ' failing). ' +
      'Try /code to align the app, /tests to verify, or /add cache.'
    );
  };
})();
