/* Tiny observable store. Persists only layout choices, never project data. */
(function () {
  const T = (window.T3001 = window.T3001 || {});
  const KEY = 'tessera:studio-3001:v1';

  const DEFAULTS = {
    projectId: 'hookline',
    tool: 'preview',
    deckCollapsed: false,
    deckMaximized: false,
    deckWidth: 560,
    coopOpen: true,
    coopExpanded: false,
    tuningOpen: false,
    selectedBlock: null,
    designByProject: {},
    layout: 'build',
    previewMode: 'blueprint',
    previewDevice: 'desktop',
    codeTab: 'app',
    codeFile: 'worker.js',
    highlightBlock: null,
    testsRan: true,
    focusTest: null,
    paletteOpen: false,
    paletteQuery: '',
    paletteIndex: 0,
    flyoutOpen: false,
    shortcutsOpen: false,
    projectPopover: false,
    projectSearch: '',
    codeViewReset: 0,
  };

  const PERSIST = [
    'projectId', 'tool', 'deckCollapsed', 'deckWidth', 'coopOpen', 'layout', 'designByProject', 'previewMode',
  ];

  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(KEY) || '{}');
  } catch (error) {
    saved = {};
  }

  const state = Object.assign({}, DEFAULTS, saved);
  const listeners = [];

  function persist() {
    try {
      const out = {};
      PERSIST.forEach((key) => { out[key] = state[key]; });
      localStorage.setItem(KEY, JSON.stringify(out));
    } catch (error) {
      /* localStorage unavailable: fail soft */
    }
  }

  T.state = {
    get() {
      return state;
    },
    project() {
      return T.projects[state.projectId] || T.projects.hookline;
    },
    design() {
      const project = T.state.project();
      const id = state.designByProject[project.id] || project.designId;
      if (!id || !project.designs.length) return null;
      return project.designs.find((d) => d.id === id) || project.designs[0];
    },
    set(patch) {
      Object.assign(state, patch);
      persist();
      const keys = Object.keys(patch);
      listeners.forEach((fn) => fn(keys));
    },
    subscribe(fn) {
      listeners.push(fn);
    },
  };
})();
