import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { CoopTerminal } from './components/CoopTerminal';
import { DesignFullPage } from './components/DesignFullPage';
import { GraphFullscreen } from './components/GraphFullscreen';
import { Header } from './components/Header';
import { Palette } from './components/Palette';
import { ProgramCanvas } from './components/ProgramCanvas';
import { ResizeHandle } from './components/ResizeHandle';
import { Stage } from './components/Stage';
import { TuningBench } from './components/TuningBench';
import {
  DEFAULT_AUDIENCE,
  DEFAULT_OPTION_COUNT,
  DEFAULT_PROBLEM,
  DEFAULT_SLIDERS,
  PALETTE_BY_KEY,
  SLIDERS,
  isOptionalKey,
} from './data/config';
import { DEFAULT_IDEA, IDEA_PRESETS } from './data/templates';
import { autoOptional, compileProgram, reconcileOptional, withManualBoosters } from './lib/compile';
import { assistantReply } from './lib/assistant';
import { attachmentSummary, fileToAttachment, normalizeAttachments } from './lib/attachments';
import { buildGeneratedConfig, mergeGeneratedConfig, normalizeConfig } from './lib/config';
import {
  COOP_HELP,
  blockIdFromLabel,
  describeBlocks,
  findBlock,
  parseCommand,
  validateProject,
  type CoopLine,
} from './lib/coop';
import { buildDesigns, designById, EMPTY_HINTS } from './lib/designs';
import {
  createBlockDoc,
  createCoopDoc,
  createDecisionDoc,
  createDesignDoc,
  createResetDoc,
  createResearchDoc,
  createStrategyDoc,
  createTestCaseDoc,
  createTestPipelineDoc,
  createConfigDoc,
  normalizeDocs,
  withDoc,
} from './lib/docs';
import { describeChanges, loadHistory, makeCommitId, persistHistory } from './lib/history';
import {
  fetchOrchestratorHealth,
  fetchProjectSession,
  pushContract,
  sendCoopCommand,
  subscribeProjectEvents,
  type CoopMetrics,
  type OrchestratorEvent,
  type OrchestratorHealth,
} from './lib/orchestrator';
import { loadProjects, newProjectId, saveProjects, upsertProject, type StoredProject } from './lib/projects';
import { runResearch } from './lib/research';
import { DEFAULT_TEST_CASES, normalizeTestCases } from './lib/tests';
import type {
  AppDoc,
  AppSpec,
  Attachment,
  BlockKey,
  BlockOverride,
  BlockPort,
  ChatTarget,
  CommitEntry,
  ConfigItem,
  CustomBlock,
  DesignHints,
  DesignId,
  OptionalMap,
  ProjectModal,
  ProjectSnapshot,
  ResearchResult,
  SliderKey,
  Sliders,
  StudioTab,
  TestCase,
  TestRunMode,
  TestSignal,
} from './types';

const STORAGE_KEY = 'tessera:project:v1';
const LAYOUT_KEY = 'tessera:layout:v1';

interface InitialState {
  projectId: string;
  idea: string;
  problem: string;
  audience: string;
  optionCount: number;
  research: ResearchResult;
  selectedOptionId: string | null;
  compiledIdea: string;
  spec: AppSpec;
  designId: DesignId;
  hints: DesignHints;
  config: ConfigItem[];
  briefCommitted: boolean;
  tests: TestCase[];
  testRunMode: TestRunMode;
  docs: AppDoc[];
  attachments: Attachment[];
  sliders: Sliders;
  optional: OptionalMap;
  dismissed: BlockKey[];
  removedCore: BlockKey[];
  customBlocks: CustomBlock[];
  blockOverrides: Record<string, BlockOverride>;
  links: string[];
  revision: number;
  compiledAt: number;
}

interface LayoutState {
  split: number | null;
  promptH: number | null;
  benchH: number | null;
  paletteW: number | null;
  promptCollapsed: boolean;
  paletteCollapsed: boolean;
  graphCollapsed: boolean;
  benchCollapsed: boolean;
  stageCollapsed: boolean;
}

interface MeasuredLayout {
  split: number;
  promptH: number;
  benchH: number;
  paletteW: number;
  workbenchH: number;
  bodyW: number;
  studioW: number;
}

const EMPTY_LAYOUT: LayoutState = {
  split: null,
  promptH: null,
  benchH: null,
  paletteW: null,
  promptCollapsed: false,
  paletteCollapsed: false,
  graphCollapsed: false,
  benchCollapsed: false,
  stageCollapsed: false,
};
const DESIGN_IDS: DesignId[] = ['signature', 'swiss', 'midnight', 'gallery'];

function clampValue(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function defaultState(): InitialState {
  const research = runResearch(DEFAULT_IDEA, DEFAULT_PROBLEM, DEFAULT_AUDIENCE, DEFAULT_OPTION_COUNT);
  const first = research.options[0];
  const sliders: Sliders = { ...DEFAULT_SLIDERS };
  const optional = withManualBoosters(autoOptional(first.spec, sliders), first.boosters);
  const program = compileProgram(first.spec, research.idea, sliders, optional, [], 1, Date.now());
  const config = buildGeneratedConfig({ spec: first.spec, program, sliders });
  const docs: AppDoc[] = [
    createDecisionDoc(first),
    createResearchDoc(research),
  ];
  return {
    projectId: newProjectId(),
    idea: DEFAULT_IDEA,
    problem: DEFAULT_PROBLEM,
    audience: DEFAULT_AUDIENCE,
    optionCount: DEFAULT_OPTION_COUNT,
    research,
    selectedOptionId: first.id,
    compiledIdea: research.idea,
    spec: first.spec,
    designId: 'signature',
    hints: { ...EMPTY_HINTS, inspiration: [] },
    config,
    briefCommitted: true,
    tests: DEFAULT_TEST_CASES.map((entry) => ({ ...entry })),
    testRunMode: 'demand',
    docs,
    attachments: [],
    sliders,
    optional,
    dismissed: [],
    removedCore: [],
    customBlocks: [],
    blockOverrides: {},
    links: [],
    revision: 1,
    compiledAt: Date.now(),
  };
}

/** A fresh project: empty brief, nothing chosen yet — opens on the Project Brief. */
function blankState(): InitialState {
  const research = runResearch('', '', '', DEFAULT_OPTION_COUNT);
  const first = research.options[0];
  const spec: AppSpec = { ...first.spec, title: 'Untitled project' };
  const sliders: Sliders = { ...DEFAULT_SLIDERS };
  const optional = withManualBoosters(autoOptional(spec, sliders), []);
  const program = compileProgram(spec, research.idea, sliders, optional, [], 1, Date.now());
  const config = buildGeneratedConfig({ spec, program, sliders });
  return {
    projectId: newProjectId(),
    idea: '',
    problem: '',
    audience: '',
    optionCount: DEFAULT_OPTION_COUNT,
    research,
    selectedOptionId: null,
    compiledIdea: research.idea,
    spec,
    designId: 'signature',
    hints: { ...EMPTY_HINTS, inspiration: [] },
    config,
    briefCommitted: false,
    tests: DEFAULT_TEST_CASES.map((entry) => ({ ...entry })),
    testRunMode: 'demand',
    docs: [],
    attachments: [],
    sliders,
    optional,
    dismissed: [],
    removedCore: [],
    customBlocks: [],
    blockOverrides: {},
    links: [],
    revision: 1,
    compiledAt: Date.now(),
  };
}

function isUsableSpec(value: unknown): value is AppSpec {
  const spec = value as AppSpec | null;
  return Boolean(
    spec &&
      typeof spec.title === 'string' &&
      typeof spec.headline === 'string' &&
      Array.isArray(spec.items) &&
      spec.items.length > 0 &&
      Array.isArray(spec.fields) &&
      spec.fields.length > 0 &&
      spec.storage &&
      spec.processing &&
      spec.io &&
      spec.output,
  );
}

function clampSlider(value: unknown, fallback: number): number {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  return clampValue(Math.round(numeric), 0, 100);
}

function normalizeHints(value: unknown): DesignHints {
  const raw = (value ?? {}) as Partial<DesignHints>;
  const color = (input: unknown): string | null =>
    typeof input === 'string' && /^#[0-9a-f]{6}$/i.test(input) ? input.toLowerCase() : null;
  return {
    accent: color(raw.accent),
    background: color(raw.background),
    text: color(raw.text),
    surface: color(raw.surface),
    inspiration: Array.isArray(raw.inspiration)
      ? raw.inspiration.filter((entry): entry is string => typeof entry === 'string').slice(0, 5)
      : [],
  };
}

function loadInitial(): InitialState {
  if (typeof window === 'undefined') return defaultState();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultState();
    const snapshot = JSON.parse(raw) as Partial<ProjectSnapshot>;
    if (
      !snapshot ||
      snapshot.v !== 1 ||
      typeof snapshot.idea !== 'string' ||
      typeof snapshot.problem !== 'string' ||
      typeof snapshot.audience !== 'string' ||
      !isUsableSpec(snapshot.spec)
    ) {
      return defaultState();
    }
    const rawCount = Number(snapshot.optionCount);
    const optionCount = Number.isInteger(rawCount) && rawCount >= 0 && rawCount <= 5 ? rawCount : DEFAULT_OPTION_COUNT;
    const research = runResearch(snapshot.idea, snapshot.problem, snapshot.audience, optionCount);
    const storedOptionId =
      typeof snapshot.selectedOptionId === 'string' && snapshot.selectedOptionId.length > 0
        ? snapshot.selectedOptionId
        : null;
    const storedBriefCommitted =
      typeof snapshot.briefCommitted === 'boolean' ? snapshot.briefCommitted : storedOptionId !== null;
    // Committed projects always have a resolved program (agent-built or scripted) — never stale.
    const selectedOptionId = storedOptionId ?? (storedBriefCommitted ? 'coop' : null);
    const savedSliders = (snapshot.sliders ?? {}) as Partial<Sliders>;
    const sliders = Object.fromEntries(
      SLIDERS.map((def) => [def.key, clampSlider(savedSliders[def.key], DEFAULT_SLIDERS[def.key])]),
    ) as Sliders;
    const optional: OptionalMap =
      snapshot.optional && typeof snapshot.optional === 'object' ? (snapshot.optional as OptionalMap) : {};
    return {
      projectId: typeof snapshot.projectId === 'string' ? snapshot.projectId : newProjectId(),
      idea: snapshot.idea,
      problem: snapshot.problem,
      audience: snapshot.audience,
      optionCount,
      research,
      selectedOptionId,
      compiledIdea: typeof snapshot.compiledIdea === 'string' ? snapshot.compiledIdea : research.idea,
      spec: snapshot.spec,
      designId: DESIGN_IDS.includes(snapshot.designId as DesignId) ? (snapshot.designId as DesignId) : 'signature',
      hints: normalizeHints(snapshot.hints),
      config: normalizeConfig(snapshot.config),
      briefCommitted:
        typeof snapshot.briefCommitted === 'boolean'
          ? snapshot.briefCommitted
          : snapshot.selectedOptionId !== null,
      tests: normalizeTestCases(snapshot.tests),
      testRunMode:
        snapshot.testRunMode === 'deploy' || snapshot.testRunMode === 'both' ? snapshot.testRunMode : 'demand',
      docs: (() => {
        const stored = normalizeDocs(snapshot.docs);
        if (stored.length) return stored;
        const chosen = selectedOptionId
          ? research.options.find((option) => option.id === selectedOptionId)
          : undefined;
        return chosen ? [createDecisionDoc(chosen), createResearchDoc(research)] : [createResearchDoc(research)];
      })(),
      attachments: normalizeAttachments(snapshot.attachments),
      sliders,
      optional,
      dismissed: Array.isArray(snapshot.dismissed) ? snapshot.dismissed : [],
      removedCore: Array.isArray(snapshot.removedCore) ? snapshot.removedCore : [],
      customBlocks: Array.isArray(snapshot.customBlocks) ? snapshot.customBlocks : [],
      blockOverrides:
        snapshot.blockOverrides && typeof snapshot.blockOverrides === 'object' ? snapshot.blockOverrides : {},
      links: Array.isArray(snapshot.links)
        ? snapshot.links.filter((entry): entry is string => typeof entry === 'string')
        : [],
      revision: typeof snapshot.revision === 'number' ? snapshot.revision : 1,
      compiledAt: Date.now(),
    };
  } catch {
    return defaultState();
  }
}

function loadLayout(): LayoutState {
  if (typeof window === 'undefined') return EMPTY_LAYOUT;
  try {
    const raw = window.localStorage.getItem(LAYOUT_KEY);
    if (!raw) return EMPTY_LAYOUT;
    const parsed = JSON.parse(raw) as Partial<LayoutState>;
    const num = (value: unknown, min: number, max: number): number | null => {
      const numeric = Number(value);
      return Number.isFinite(numeric) ? clampValue(numeric, min, max) : null;
    };
    const bool = (value: unknown): boolean => Boolean(value);
    return {
      split: num(parsed.split, 40, 68),
      promptH: num(parsed.promptH, 132, 380),
      benchH: num(parsed.benchH, 120, 380),
      paletteW: num(parsed.paletteW, 132, 300),
      promptCollapsed: bool(parsed.promptCollapsed),
      paletteCollapsed: bool(parsed.paletteCollapsed),
      graphCollapsed: bool(parsed.graphCollapsed),
      benchCollapsed: bool(parsed.benchCollapsed),
      stageCollapsed: bool(parsed.stageCollapsed),
    };
  } catch {
    return EMPTY_LAYOUT;
  }
}

function measureLayout(): MeasuredLayout {
  const studio = document.querySelector<HTMLElement>('.studio');
  const workbench = document.querySelector<HTMLElement>('.workbench');
  const prompt = document.querySelector<HTMLElement>('.prompt-panel');
  const bench = document.querySelector<HTMLElement>('.tuning-bench');
  const palette = document.querySelector<HTMLElement>('.palette');
  const body = document.querySelector<HTMLElement>('.workbench-body');
  const studioW = studio?.getBoundingClientRect().width || 1440;
  const wbW = workbench?.getBoundingClientRect().width || studioW * 0.55;
  return {
    split: (wbW / studioW) * 100,
    promptH: prompt?.getBoundingClientRect().height || 200,
    benchH: bench?.getBoundingClientRect().height || 172,
    paletteW: palette?.getBoundingClientRect().width || 166,
    workbenchH: workbench?.getBoundingClientRect().height || 840,
    bodyW: body?.getBoundingClientRect().width || 780,
    studioW,
  };
}

export default function App() {
  const [initial] = useState<InitialState>(loadInitial);

  const [idea, setIdea] = useState(initial.idea);
  const [problem, setProblem] = useState(initial.problem);
  const [audience, setAudience] = useState(initial.audience);
  const [optionCount, setOptionCount] = useState(initial.optionCount);
  const [, setResearch] = useState<ResearchResult>(initial.research);
  const [projectId, setProjectId] = useState(initial.projectId);
  const [projects, setProjects] = useState<StoredProject[]>(() => loadProjects());
  const [selectedOptionId, setSelectedOptionId] = useState<string | null>(initial.selectedOptionId);
  const [compiledIdea, setCompiledIdea] = useState(initial.compiledIdea);
  const [spec, setSpec] = useState<AppSpec>(initial.spec);
  const [designId, setDesignId] = useState<DesignId>(initial.designId);
  const [hints, setHints] = useState<DesignHints>(initial.hints);
  const [config, setConfig] = useState<ConfigItem[]>(initial.config);
  const [briefCommitted, setBriefCommitted] = useState(initial.briefCommitted);
  const [tests, setTests] = useState<TestCase[]>(initial.tests);
  const [testRunMode, setTestRunMode] = useState<TestRunMode>(initial.testRunMode);
  const [focusTestCaseId, setFocusTestCaseId] = useState<string | null>(null);
  const [docs, setDocs] = useState<AppDoc[]>(initial.docs);
  const [attachments, setAttachments] = useState<Attachment[]>(initial.attachments);
  const [sliders, setSliders] = useState<Sliders>(initial.sliders);
  const [committedSliders, setCommittedSliders] = useState<Sliders>(initial.sliders);
  const [optional, setOptional] = useState<OptionalMap>(initial.optional);
  const [dismissed, setDismissed] = useState<Set<BlockKey>>(() => new Set(initial.dismissed));
  const [removedCore, setRemovedCore] = useState<BlockKey[]>(initial.removedCore);
  const [customBlocks, setCustomBlocks] = useState<CustomBlock[]>(initial.customBlocks);
  const [blockOverrides, setBlockOverrides] = useState<Record<string, BlockOverride>>(initial.blockOverrides);
  const [links, setLinks] = useState<string[]>(initial.links);
  const [revision, setRevision] = useState(initial.revision);
  const [compiledAt, setCompiledAt] = useState(initial.compiledAt);
  const [coopOpen, setCoopOpen] = useState(false);
  const [coopExpanded, setCoopExpanded] = useState(false);
  const [coopHeight, setCoopHeight] = useState(300);
  const [coopBusy, setCoopBusy] = useState(false);
  const [coopLines, setCoopLines] = useState<CoopLine[]>([
    { id: 'coop-welcome', kind: 'info', text: 'AI Co-op — type /help for commands, or describe a change.' },
  ]);
  const [orchestrator, setOrchestrator] = useState<OrchestratorHealth | null>(null);
  const [coopMetrics, setCoopMetrics] = useState<CoopMetrics | null>(null);
  const coopSeq = useRef(0);
  const coopBusyRef = useRef(false);
  const coopLastCommandRef = useRef('');
  const coopEventRef = useRef<(event: OrchestratorEvent) => void>(() => undefined);
  const coopSkipPersistRef = useRef(false);

  const [tab, setTab] = useState<StudioTab>('preview');
  const [selectedBlock, setSelectedBlock] = useState<BlockKey | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isTuning, setIsTuning] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [graphFullscreen, setGraphFullscreen] = useState(false);
  const [projectModal, setProjectModal] = useState<ProjectModal | null>(null);
  const [testStatus, setTestSignal] = useState<{ suite: TestSignal; map: Record<string, TestSignal> }>({
    suite: 'stale',
    map: {},
  });
  const [fullPage, setFullPage] = useState<{ device: 'desktop' | 'mobile' } | null>(null);
  const [layout, setLayout] = useState<LayoutState>(loadLayout);
  const [history, setHistory] = useState<CommitEntry[]>(() => loadHistory());
  const [commitBranch, setCommitBranch] = useState<string>(() => (loadHistory()[0]?.branch ?? 'main'));
  const branchRef = useRef<string>(commitBranch);
  const changeCommitBranch = useCallback((name: string) => {
    branchRef.current = name;
    setCommitBranch(name);
  }, []);
  const hintsPrevRef = useRef<DesignHints>(initial.hints);
  const hintsTimerRef = useRef<number | null>(null);

  const focusActive = layout.paletteCollapsed && layout.benchCollapsed && !layout.graphCollapsed;

  const generateTimer = useRef<number | null>(null);
  const dragStartRef = useRef<MeasuredLayout | null>(null);

  const program = useMemo(
    () =>
      compileProgram(
        spec,
        compiledIdea,
        committedSliders,
        optional,
        removedCore,
        revision,
        compiledAt,
        customBlocks,
        blockOverrides,
      ),
    [spec, compiledIdea, committedSliders, optional, removedCore, revision, compiledAt, customBlocks, blockOverrides],
  );
  const present = useMemo(() => new Set(program.blocks.map((block) => block.id)), [program]);
  const designs = useMemo(() => buildDesigns(spec, hints), [spec, hints]);
  const activeDesign = useMemo(() => designById(designs, designId), [designs, designId]);
  const lastCommittedProgram = useMemo(() => {
    const snapshot = history[0]?.snapshot;
    if (!snapshot) return null;
    try {
      return compileProgram(
        snapshot.spec,
        snapshot.compiledIdea,
        snapshot.sliders,
        snapshot.optional,
        snapshot.removedCore,
        snapshot.revision,
        program.compiledAt,
        snapshot.customBlocks ?? [],
        snapshot.blockOverrides ?? {},
      );
    } catch {
      return null;
    }
  }, [history, program.compiledAt]);
  const isStale = selectedOptionId === null;
  const slidersDirty = SLIDERS.some((def) => sliders[def.key] !== committedSliders[def.key]);

  const showToast = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(null), 2800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const buildSnapshot = useCallback(
    (overrides: Partial<ProjectSnapshot> = {}): ProjectSnapshot => ({
      v: 1,
      projectId,
      idea,
      problem,
      audience,
      optionCount,
      selectedOptionId,
      compiledIdea,
      spec,
      designId,
      hints,
      config,
      briefCommitted,
      tests,
      testRunMode,
      docs,
      attachments,
      sliders: committedSliders,
      optional,
      dismissed: [...dismissed],
      removedCore,
      customBlocks,
      blockOverrides,
      links,
      revision,
      ...overrides,
    }),
    [
      projectId,
      idea,
      problem,
      audience,
      optionCount,
      selectedOptionId,
      compiledIdea,
      spec,
      designId,
      hints,
      config,
      briefCommitted,
      tests,
      testRunMode,
      docs,
      attachments,
      committedSliders,
      optional,
      dismissed,
      removedCore,
      customBlocks,
      blockOverrides,
      links,
      revision,
    ],
  );

  const commit = useCallback((message: string, snapshot: ProjectSnapshot, previous: ProjectSnapshot | null = null) => {
    const base = {
      id: makeCommitId(message, Date.now()),
      message,
      time: Date.now(),
      author: 'Tessera AI',
      changes: describeChanges(previous, snapshot),
      snapshot,
    };
    setHistory((previousEntries) => {
      const entry: CommitEntry = {
        ...base,
        parent: previousEntries[0]?.id ?? null,
        branch: branchRef.current,
      };
      return [entry, ...previousEntries].slice(0, 40);
    });
  }, []);

  useEffect(() => {
    persistHistory(history);
  }, [history]);

  // Every project starts with an initial commit — including brand-new projects.
  useEffect(() => {
    if (history.length > 0) return;
    const snapshot = buildSnapshot();
    const entry: CommitEntry = {
      id: makeCommitId(`Initial commit: ${spec.title}`, Date.now()),
      parent: null,
      branch: branchRef.current,
      message: `Initial commit: ${spec.title}`,
      time: Date.now(),
      author: 'Tessera AI',
      changes: ['initial program'],
      snapshot,
    };
    setHistory([entry]);
  }, [history, buildSnapshot, spec.title]);

  const clearGenerateTimer = useCallback(() => {
    if (generateTimer.current !== null) {
      window.clearTimeout(generateTimer.current);
      generateTimer.current = null;
    }
  }, []);

  useEffect(() => () => clearGenerateTimer(), [clearGenerateTimer]);

  // Persist the working program + the project registry so a refresh or project
  // switch never loses the builder's place.
  useEffect(() => {
    const snapshot: ProjectSnapshot = {
      v: 1,
      projectId,
      idea,
      problem,
      audience,
      optionCount,
      selectedOptionId,
      compiledIdea,
      spec,
      designId,
      hints,
      config,
      briefCommitted,
      tests,
      testRunMode,
      docs,
      attachments,
      sliders: committedSliders,
      optional,
      dismissed: [...dismissed],
      removedCore,
      customBlocks,
      blockOverrides,
      links,
      revision,
    };
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
    } catch {
      // Private browsing or a full quota should never break the studio.
    }
    setProjects((previous) => {
      const next = upsertProject(previous, {
        id: projectId,
        title: spec.title || 'Untitled project',
        updatedAt: Date.now(),
        snapshot,
        history,
      });
      saveProjects(next);
      return next;
    });
  }, [
    projectId,
    idea,
    problem,
    audience,
    optionCount,
    selectedOptionId,
    compiledIdea,
    spec,
    designId,
    hints,
    config,
    briefCommitted,
    tests,
    testRunMode,
    docs,
    attachments,
    committedSliders,
    optional,
    dismissed,
    removedCore,
    customBlocks,
    blockOverrides,
    links,
    revision,
    history,
  ]);

  // Persist panel sizes separately from the project so "Reset" can clear both.
  useEffect(() => {
    try {
      window.localStorage.setItem(LAYOUT_KEY, JSON.stringify(layout));
    } catch {
      // Layout persistence is a convenience, never a requirement.
    }
  }, [layout]);

  // Debounced retune: the bars change the program only after the builder pauses dragging.
  useEffect(() => {
    if (!slidersDirty) {
      setIsTuning(false);
      return undefined;
    }
    if (isGenerating || isStale) return undefined;
    setIsTuning(true);
    const timer = window.setTimeout(() => {
      const previous = buildSnapshot();
      const nextOptional = reconcileOptional(spec, sliders, optional, dismissed);
      const added = (Object.keys(nextOptional) as BlockKey[]).filter((key) => !optional[key]);
      const removed = (Object.keys(optional) as BlockKey[]).filter((key) => !nextOptional[key]);
      setCommittedSliders({ ...sliders });
      setOptional(nextOptional);
      setRevision((value) => value + 1);
      setCompiledAt(Date.now());
      setSelectedBlock(null);
      setIsTuning(false);
      const changes: string[] = [];
      if (added.length) changes.push(`+${added.map((key) => PALETTE_BY_KEY[key]?.label ?? key).join(', ')}`);
      if (removed.length) changes.push(`−${removed.map((key) => PALETTE_BY_KEY[key]?.label ?? key).join(', ')}`);
      const changedSliders = SLIDERS.filter((def) => sliders[def.key] !== committedSliders[def.key])
        .map((def) => `${def.label.toLowerCase()} ${sliders[def.key]}`)
        .join(', ');
      const nextProgram = compileProgram(
        spec,
        compiledIdea,
        sliders,
        nextOptional,
        removedCore,
        revision + 1,
        Date.now(),
        customBlocks,
        blockOverrides,
      );
      const strategyDoc = createStrategyDoc(nextProgram);
      const nextDocs = withDoc(docs, strategyDoc);
      setDocs(nextDocs);
      commit(
        `Retune: ${changedSliders || 'program'}${changes.length ? ` · ${changes.join(' ')}` : ''}`,
        buildSnapshot({ sliders, optional: nextOptional, docs: nextDocs, revision: revision + 1 }),
        previous,
      );
      showToast(`Retuned code, architecture + data plan${changes.length ? ` · ${changes.join(' ')}` : ''}`);
    }, 650);
    return () => window.clearTimeout(timer);
  }, [
    sliders,
    committedSliders,
    slidersDirty,
    isGenerating,
    isStale,
    spec,
    optional,
    dismissed,
    revision,
    docs,
    buildSnapshot,
    commit,
    showToast,
  ]);

  // The AI-proposed config list follows the program; developer edits and custom items survive.
  useEffect(() => {
    setConfig((previous) => mergeGeneratedConfig(previous, buildGeneratedConfig({ spec, program, sliders: committedSliders })));
  }, [program.revision, spec, committedSliders]);

  const updateConfigItem = useCallback(
    (id: string, next: Partial<ConfigItem>) => {
      const previousSnapshot = buildSnapshot();
      const nextConfig = config.map((item) => (item.id === id ? { ...item, ...next } : item));
      const updated = nextConfig.find((item) => item.id === id);
      const nextDocs = updated ? withDoc(docs, createConfigDoc('update', updated)) : docs;
      setConfig(nextConfig);
      setDocs(nextDocs);
      commit(
        `Config: update ${updated?.key ?? 'item'}`,
        buildSnapshot({ config: nextConfig, docs: nextDocs }),
        previousSnapshot,
      );
    },
    [buildSnapshot, commit, config, docs],
  );

  const removeConfigItem = useCallback(
    (id: string) => {
      const previousSnapshot = buildSnapshot();
      const target = config.find((item) => item.id === id);
      const nextConfig = config.filter((item) => item.id !== id);
      const nextDocs = target ? withDoc(docs, createConfigDoc('remove', target)) : docs;
      setConfig(nextConfig);
      setDocs(nextDocs);
      commit(
        `Config: remove ${target?.key ?? 'item'}`,
        buildSnapshot({ config: nextConfig, docs: nextDocs }),
        previousSnapshot,
      );
    },
    [buildSnapshot, commit, config, docs],
  );

  const addConfigItem = useCallback(
    (item: Omit<ConfigItem, 'id' | 'origin' | 'edited'>) => {
      const previousSnapshot = buildSnapshot();
      const created: ConfigItem = { ...item, id: `custom-${Date.now()}`, origin: 'custom', edited: false };
      const nextConfig: ConfigItem[] = [...config, created];
      const nextDocs = withDoc(docs, createConfigDoc('add', created));
      setConfig(nextConfig);
      setDocs(nextDocs);
      commit(`Config: add ${item.key}`, buildSnapshot({ config: nextConfig, docs: nextDocs }), previousSnapshot);
    },
    [buildSnapshot, commit, config, docs],
  );

  const addAttachments = useCallback(async (files: FileList, role?: 'design') => {
    const next: Attachment[] = [];
    for (const file of Array.from(files)) {
      // eslint-disable-next-line no-await-in-loop
      next.push(await fileToAttachment(file, role));
    }
    setAttachments((previous) => [...previous, ...next].slice(0, 12));
    showToast(
      role === 'design'
        ? `${next.length} reference image${next.length === 1 ? '' : 's'} added to the UI design`
        : `${next.length} file${next.length === 1 ? '' : 's'} added as AI context`,
    );
  }, [showToast]);

  const removeAttachment = useCallback((id: string) => {
    setAttachments((previous) => previous.filter((entry) => entry.id !== id));
  }, []);

  const updateTestCase = useCallback(
    (id: string, next: Partial<TestCase>) => {
      const previousSnapshot = buildSnapshot();
      const nextTests = tests.map((entry) => (entry.id === id ? { ...entry, ...next } : entry));
      const updated = nextTests.find((entry) => entry.id === id);
      const nextDocs = updated ? withDoc(docs, createTestCaseDoc('update', updated)) : docs;
      setTests(nextTests);
      setDocs(nextDocs);
      commit(
        `Tests: update ${updated?.label ?? 'case'}`,
        buildSnapshot({ tests: nextTests, docs: nextDocs }),
        previousSnapshot,
      );
    },
    [buildSnapshot, commit, tests, docs],
  );

  const removeTestCase = useCallback(
    (id: string) => {
      const previousSnapshot = buildSnapshot();
      const target = tests.find((entry) => entry.id === id);
      const nextTests = tests.filter((entry) => entry.id !== id);
      const nextDocs = target ? withDoc(docs, createTestCaseDoc('remove', target)) : docs;
      setTests(nextTests);
      setDocs(nextDocs);
      commit(`Tests: remove ${target?.label ?? 'case'}`, buildSnapshot({ tests: nextTests, docs: nextDocs }), previousSnapshot);
    },
    [buildSnapshot, commit, tests, docs],
  );

  const addTestCase = useCallback(
    (item: Omit<TestCase, 'id' | 'origin'>) => {
      const previousSnapshot = buildSnapshot();
      const created: TestCase = { ...item, id: `case-${Date.now()}`, origin: 'custom' };
      const nextTests: TestCase[] = [...tests, created];
      const nextDocs = withDoc(docs, createTestCaseDoc('add', created));
      setTests(nextTests);
      setDocs(nextDocs);
      commit(`Tests: add ${item.label}`, buildSnapshot({ tests: nextTests, docs: nextDocs }), previousSnapshot);
    },
    [buildSnapshot, commit, tests, docs],
  );

  const changeTestRunMode = useCallback(
    (mode: TestRunMode) => {
      const previousSnapshot = buildSnapshot();
      const nextDocs = withDoc(docs, createTestPipelineDoc(mode, tests));
      setTestRunMode(mode);
      setDocs(nextDocs);
      commit(
        `Tests: pipeline ${mode === 'demand' ? 'on demand' : mode === 'deploy' ? 'every deploy' : 'on demand + every deploy'}`,
        buildSnapshot({ testRunMode: mode, docs: nextDocs }),
        previousSnapshot,
      );
    },
    [buildSnapshot, commit, docs, tests],
  );

  const openTestFromGraph = useCallback((test: TestCase) => {
    setProjectModal('tests');
    setFocusTestCaseId(test.id);
  }, []);

  const addBlock = useCallback(
    (key: BlockKey) => {
      if (isGenerating || isStale) return;
      if (present.has(key)) {
        setSelectedBlock(key);
        return;
      }
      const previous = buildSnapshot();
      const optionalKey = isOptionalKey(key);
      const nextRemovedCore = optionalKey ? removedCore : removedCore.filter((entry) => entry !== key);
      const nextOptional = optionalKey ? { ...optional, [key]: { source: 'manual' as const } } : optional;
      const nextDismissed = new Set(dismissed);
      nextDismissed.delete(key);
      if (optionalKey) {
        setOptional(nextOptional);
        setDismissed(nextDismissed);
      } else {
        setRemovedCore(nextRemovedCore);
      }
      setRevision((value) => value + 1);
      setCompiledAt(Date.now());
      setSelectedBlock(key);
      commit(
        `Add block: ${PALETTE_BY_KEY[key]?.label ?? key}`,
        buildSnapshot({
          removedCore: nextRemovedCore,
          optional: nextOptional,
          dismissed: [...nextDismissed],
          revision: revision + 1,
        }),
        previous,
      );
      showToast(`Generated ${PALETTE_BY_KEY[key]?.label ?? key} block for this brief`);
    },
    [isGenerating, isStale, present, removedCore, optional, dismissed, revision, buildSnapshot, commit, showToast],
  );

  const removeBlock = useCallback(
    (key: BlockKey) => {
      const previous = buildSnapshot();
      const custom = customBlocks.find((entry) => entry.id === key);
      if (custom) {
        const nextCustom = customBlocks.filter((entry) => entry.id !== key);
        setCustomBlocks(nextCustom);
        setSelectedBlock(null);
        setRevision((value) => value + 1);
        setCompiledAt(Date.now());
        commit(
          `Remove block: ${custom.label}`,
          buildSnapshot({ customBlocks: nextCustom, revision: revision + 1 }),
          previous,
        );
        showToast(`Removed ${custom.label} · program recompiled`);
        return;
      }
      const optionalKey = isOptionalKey(key);
      const nextRemovedCore = optionalKey
        ? removedCore
        : removedCore.includes(key)
          ? removedCore
          : [...removedCore, key];
      const nextOptional = { ...optional };
      delete nextOptional[key];
      const nextDismissed = new Set(dismissed);
      nextDismissed.add(key);
      if (optionalKey) {
        setOptional(nextOptional);
        setDismissed(nextDismissed);
      } else {
        setRemovedCore(nextRemovedCore);
      }
      setSelectedBlock(null);
      setRevision((value) => value + 1);
      setCompiledAt(Date.now());
      const label = PALETTE_BY_KEY[key]?.label ?? key;
      commit(
        `Remove block: ${label}`,
        buildSnapshot({
          removedCore: nextRemovedCore,
          optional: nextOptional,
          dismissed: [...nextDismissed],
          revision: revision + 1,
        }),
        previous,
      );
      showToast(`Removed ${label} · program recompiled`);
    },
    [customBlocks, removedCore, optional, dismissed, revision, buildSnapshot, commit, showToast],
  );

  const handleSliderChange = useCallback((key: SliderKey, value: number) => {
    setSliders((previous) => ({ ...previous, [key]: clampSlider(value, previous[key]) }));
  }, []);

  const applyPreset = useCallback(
    (preset: (typeof IDEA_PRESETS)[number]) => {
      setIdea(preset.idea);
      setProblem(preset.problem);
      setAudience(preset.audience);
      showToast(`Loaded “${preset.label}” brief`);
    },
    [showToast],
  );

  /** Load a snapshot into the studio state (used by reset, restore, project switch, new project). */
  const applySnapshot = useCallback((snapshot: ProjectSnapshot) => {
    setIdea(snapshot.idea);
    setProblem(snapshot.problem);
    setAudience(snapshot.audience);
    setOptionCount(snapshot.optionCount);
    setResearch(runResearch(snapshot.idea, snapshot.problem, snapshot.audience, snapshot.optionCount));
    setSelectedOptionId(snapshot.selectedOptionId);
    setCompiledIdea(snapshot.compiledIdea);
    setSpec(snapshot.spec);
    setDesignId(snapshot.designId);
    setHints(snapshot.hints);
    hintsPrevRef.current = snapshot.hints;
    setConfig(snapshot.config);
    setBriefCommitted(
      typeof snapshot.briefCommitted === 'boolean' ? snapshot.briefCommitted : snapshot.selectedOptionId !== null,
    );
    setTests(snapshot.tests);
    setTestRunMode(snapshot.testRunMode);
    setDocs(snapshot.docs);
    setAttachments(snapshot.attachments);
    setSliders(snapshot.sliders);
    setCommittedSliders(snapshot.sliders);
    setOptional(snapshot.optional);
    setDismissed(new Set(snapshot.dismissed));
    setRemovedCore(snapshot.removedCore);
    setCustomBlocks(snapshot.customBlocks ?? []);
    setBlockOverrides(snapshot.blockOverrides ?? {});
    setLinks(snapshot.links ?? []);
    setRevision(snapshot.revision);
    setCompiledAt(Date.now());
    setSelectedBlock(null);
    setTab('preview');
    setGraphFullscreen(false);
    setFullPage(null);
  }, []);

  const handleReset = useCallback(() => {
    clearGenerateTimer();
    const next = defaultState();
    setIsGenerating(false);
    setIsTuning(false);
    const resetDocs = withDoc(next.docs, createResetDoc(next.spec.title));
    const previous = buildSnapshot();
    const snapshotNext: ProjectSnapshot = {
      v: 1,
      projectId,
      idea: next.idea,
      problem: next.problem,
      audience: next.audience,
      optionCount: next.optionCount,
      selectedOptionId: next.selectedOptionId,
      compiledIdea: next.compiledIdea,
      spec: next.spec,
      designId: next.designId,
      hints: next.hints,
      config: next.config,
      briefCommitted: next.briefCommitted,
      tests: next.tests,
      testRunMode: next.testRunMode,
      docs: resetDocs,
      attachments: [],
      sliders: next.sliders,
      optional: next.optional,
      dismissed: next.dismissed,
      removedCore: next.removedCore,
      customBlocks: next.customBlocks,
      blockOverrides: next.blockOverrides,
      links: next.links,
      revision: next.revision,
    };
    applySnapshot(snapshotNext);
    setLayout(EMPTY_LAYOUT);
    setFocusTestCaseId(null);
    dragStartRef.current = null;
    commit('Reset to the starter program', snapshotNext, previous);
    try {
      window.localStorage.removeItem(LAYOUT_KEY);
    } catch {
      // Ignore storage failures.
    }
    showToast('Reset to the starter program');
  }, [applySnapshot, clearGenerateTimer, buildSnapshot, commit, projectId, showToast]);

  const handleExport = useCallback(() => {
    const blob = new Blob([program.code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'tessera.tsr';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Exported tessera.tsr');
  }, [program.code, showToast]);

  const handleCopied = useCallback(() => {
    showToast('Copied tessera.tsr to clipboard');
  }, [showToast]);

  /* ---------------- Design gallery + full-page ---------------- */

  const handleSelectDesign = useCallback(
    (id: DesignId) => {
      if (id === designId) return;
      const previous = buildSnapshot();
      const nextDesign = designById(designs, id);
      const designDoc = createDesignDoc(nextDesign, hints);
      const nextDocs = withDoc(docs, designDoc);
      setDesignId(id);
      setDocs(nextDocs);
      commit(`Design: ${nextDesign.name}`, buildSnapshot({ designId: id, docs: nextDocs }), previous);
    },
    [designId, designs, hints, docs, buildSnapshot, commit],
  );

  const handleHintsChange = useCallback((next: DesignHints) => {
    setHints(next);
  }, []);

  // Commit hinted colours/inspiration once the developer stops adjusting them.
  useEffect(() => {
    if (hintsPrevRef.current === hints) return undefined;
    if (hintsTimerRef.current !== null) window.clearTimeout(hintsTimerRef.current);
    const previousHints = hintsPrevRef.current;
    const timer = window.setTimeout(() => {
      const previous = buildSnapshot({ hints: previousHints });
      commit('Update design hints', buildSnapshot(), previous);
      hintsPrevRef.current = hints;
      hintsTimerRef.current = null;
    }, 900);
    hintsTimerRef.current = timer;
    return () => window.clearTimeout(timer);
  }, [hints, buildSnapshot, commit]);

  const openFullPage = useCallback((id: DesignId, device: 'desktop' | 'mobile') => {
    setDesignId(id);
    setGraphFullscreen(false);
    setFullPage({ device });
  }, []);

  const openPreviewFullPage = useCallback((device: 'desktop' | 'mobile') => {
    setGraphFullscreen(false);
    setFullPage({ device });
  }, []);

  /* ---------------- Git-style snapshot history ---------------- */

  const handleManualCommit = useCallback(
    (message: string) => {
      const snapshot = buildSnapshot();
      commit(message, snapshot);
      showToast(`Committed “${message}”`);
    },
    [buildSnapshot, commit, showToast],
  );

  const restoreCommit = useCallback(
    (id: string) => {
      const entry = history.find((item) => item.id === id);
      if (!entry) return;
      const snapshot = { ...entry.snapshot, projectId };
      const previous = buildSnapshot();
      applySnapshot(snapshot);
      commit(`Restore ${entry.id}: ${entry.message}`, snapshot, previous);
      showToast(`Restored ${entry.id} · ${entry.message}`);
    },
    [applySnapshot, history, buildSnapshot, commit, projectId, showToast],
  );

  const openProject = useCallback(
    (id: string) => {
      if (id === projectId) {
        setProjectModal(null);
        return;
      }
      const target = projects.find((entry) => entry.id === id);
      if (!target) return;
      clearGenerateTimer();
      applySnapshot({ ...target.snapshot, projectId: target.id });
      setProjectId(target.id);
      setHistory(target.history);
      setIsGenerating(false);
      setIsTuning(false);
      setProjectModal(null);
      setFocusTestCaseId(null);
      showToast(`Opened ${target.title}`);
    },
    [applySnapshot, clearGenerateTimer, projectId, projects, showToast],
  );

  const newProject = useCallback(() => {
    clearGenerateTimer();
    const next = blankState();
    const id = next.projectId;
    const snapshot: ProjectSnapshot = {
      v: 1,
      projectId: id,
      idea: next.idea,
      problem: next.problem,
      audience: next.audience,
      optionCount: next.optionCount,
      selectedOptionId: next.selectedOptionId,
      compiledIdea: next.compiledIdea,
      spec: next.spec,
      designId: next.designId,
      hints: next.hints,
      config: next.config,
      briefCommitted: next.briefCommitted,
      tests: next.tests,
      testRunMode: next.testRunMode,
      docs: next.docs,
      attachments: next.attachments,
      sliders: next.sliders,
      optional: next.optional,
      dismissed: next.dismissed,
      removedCore: next.removedCore,
      customBlocks: next.customBlocks,
      blockOverrides: next.blockOverrides,
      links: next.links,
      revision: next.revision,
    };
    applySnapshot(snapshot);
    setProjectId(id);
    setHistory([]);
    setIsGenerating(false);
    setIsTuning(false);
    setFocusTestCaseId(null);
    setProjectModal('brief');
    showToast('New project — start with the Project Brief');
  }, [applySnapshot, clearGenerateTimer, showToast]);

  const pushCoop = useCallback((kind: CoopLine['kind'], text: string) => {
    coopSeq.current += 1;
    const line: CoopLine = { id: `coop-${Date.now()}-${coopSeq.current}`, kind, text };
    setCoopLines((previous) => [...previous, line].slice(-200));
  }, []);

  const pushCoopLines = useCallback(
    (kind: CoopLine['kind'], text: string) => {
      text.split('\n').forEach((entry) => {
        if (entry.trim()) pushCoop(kind, entry);
      });
    },
    [pushCoop],
  );

  const thinkCoop = useCallback(
    async (steps: string[]) => {
      for (const step of steps) {
        pushCoop('thinking', step);
        await new Promise<void>((resolve) => window.setTimeout(resolve, 240));
      }
    },
    [pushCoop],
  );

  const addLink = useCallback(
    (url: string) => {
      const clean = url.trim();
      if (!clean) return;
      setLinks((previous) => (previous.includes(clean) ? previous : [...previous, clean].slice(0, 12)));
      pushCoop('info', `Link added to context: ${clean}`);
    },
    [pushCoop],
  );

  const removeLink = useCallback((url: string) => {
    setLinks((previous) => previous.filter((entry) => entry !== url));
  }, []);

  // Probe the local orchestrator; when present, Co-op commands route through it.
  useEffect(() => {
    let alive = true;
    const probe = () => {
      void fetchOrchestratorHealth().then((health) => {
        if (alive) setOrchestrator(health);
      });
    };
    probe();
    const timer = window.setInterval(probe, 8000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, []);

  const buildContract = useCallback(() => {
    const enabled: Record<string, { source: 'auto' | 'manual' }> = {};
    (Object.keys(optional) as BlockKey[]).forEach((key) => {
      const entry = optional[key];
      if (entry && isOptionalKey(key)) enabled[key] = { source: entry.source };
    });
    return {
      schemaVersion: '0.1.0',
      brief: { idea, problem, audience, directionCount: optionCount },
      app: spec,
      blocks: { custom: customBlocks, overrides: blockOverrides, enabled, removed: removedCore },
      tuning: committedSliders,
      design: { designId, hints },
      config,
      tests: { cases: tests, runMode: testRunMode },
      context: {
        attachments: attachments.map((entry) => ({
          id: entry.id,
          name: entry.name,
          type: entry.type,
          size: entry.size,
          ...(entry.dataUrl ? { dataUrl: entry.dataUrl } : {}),
          ...(entry.text !== undefined ? { text: entry.text } : {}),
          ...(entry.role === 'design' ? { role: 'design' as const } : {}),
        })),
        links,
      },
    };
  }, [
    idea,
    problem,
    audience,
    optionCount,
    spec,
    customBlocks,
    blockOverrides,
    optional,
    removedCore,
    committedSliders,
    designId,
    hints,
    config,
    tests,
    testRunMode,
    attachments,
    links,
  ]);

  const applyContract = useCallback(
    (raw: unknown, command: string) => {
      const contract = raw as {
        brief?: { idea?: string; problem?: string; audience?: string; directionCount?: number };
        app?: AppSpec;
        blocks?: {
          custom?: CustomBlock[];
          overrides?: Record<string, BlockOverride>;
          enabled?: Record<string, { source?: 'auto' | 'manual' }>;
          removed?: BlockKey[];
        };
        tuning?: Sliders;
        design?: { designId?: DesignId; hints?: DesignHints };
        config?: ConfigItem[];
        tests?: { cases?: TestCase[]; runMode?: TestRunMode };
        context?: { attachments?: Attachment[]; links?: string[] };
      };
      if (!contract || typeof contract !== 'object' || !contract.app) return;
      const previous = buildSnapshot();
      const nextBrief = contract.brief ?? {};
      const nextIdea = nextBrief.idea ?? idea;
      const nextProblem = nextBrief.problem ?? problem;
      const nextAudience = nextBrief.audience ?? audience;
      const nextCount = typeof nextBrief.directionCount === 'number' ? nextBrief.directionCount : optionCount;
      const nextSpec = contract.app;
      const nextEnabled: OptionalMap = {};
      Object.entries(contract.blocks?.enabled ?? {}).forEach(([key, entry]) => {
        if (entry) nextEnabled[key] = { source: entry.source === 'auto' ? 'auto' : 'manual' };
      });
      const nextCustom = contract.blocks?.custom ?? customBlocks;
      const nextOverrides = contract.blocks?.overrides ?? blockOverrides;
      const nextRemoved = contract.blocks?.removed ?? removedCore;
      const nextSliders = contract.tuning ?? committedSliders;
      const nextDesignId = contract.design?.designId ?? designId;
      const nextHints = contract.design?.hints ?? hints;
      const nextConfig = contract.config ?? config;
      const nextTests = contract.tests?.cases ?? tests;
      const nextRunMode = contract.tests?.runMode ?? testRunMode;
      const nextAttachments = contract.context?.attachments ?? attachments;
      const nextLinks = contract.context?.links ?? links;

      setIdea(nextIdea);
      setProblem(nextProblem);
      setAudience(nextAudience);
      setOptionCount(nextCount);
      setCompiledIdea(nextIdea);
      setSpec(nextSpec);
      setCustomBlocks(nextCustom);
      setBlockOverrides(nextOverrides);
      setOptional(nextEnabled);
      setRemovedCore(nextRemoved);
      setSliders(nextSliders);
      setCommittedSliders(nextSliders);
      setDesignId(nextDesignId);
      setHints(nextHints);
      setConfig(nextConfig);
      setTests(nextTests);
      setTestRunMode(nextRunMode);
      setAttachments(nextAttachments);
      setLinks(nextLinks);
      setSelectedOptionId('coop');
      setRevision((value) => value + 1);
      setCompiledAt(Date.now());
      setSelectedBlock(null);
      const nextDocs = withDoc(docs, createCoopDoc(command, `AI Co-op updated the project: ${nextSpec.title}`));
      setDocs(nextDocs);
      const nextSnapshot: ProjectSnapshot = {
        ...buildSnapshot(),
        idea: nextIdea,
        problem: nextProblem,
        audience: nextAudience,
        optionCount: nextCount,
        compiledIdea: nextIdea,
        spec: nextSpec,
        selectedOptionId: 'coop',
        designId: nextDesignId,
        hints: nextHints,
        config: nextConfig,
        briefCommitted: true,
        tests: nextTests,
        testRunMode: nextRunMode,
        docs: nextDocs,
        attachments: nextAttachments,
        sliders: nextSliders,
        optional: nextEnabled,
        removedCore: nextRemoved,
        customBlocks: nextCustom,
        blockOverrides: nextOverrides,
        links: nextLinks,
        revision: revision + 1,
      };
      commit(`AI Co-op: ${command.replace(/\s+/g, ' ').trim().slice(0, 56)}`, nextSnapshot, previous);
      showToast('AI Co-op updated the project');
    },
    [
      attachments,
      audience,
      blockOverrides,
      buildSnapshot,
      commit,
      committedSliders,
      config,
      customBlocks,
      designId,
      docs,
      hints,
      idea,
      links,
      optionCount,
      problem,
      removedCore,
      revision,
      showToast,
      spec,
      testRunMode,
      tests,
    ],
  );

  const handleOrchestratorEvent = useCallback(
    (event: OrchestratorEvent) => {
      if (event.kind === 'input') return;
      if (event.kind === 'metrics') {
        if (event.metrics) setCoopMetrics(event.metrics);
        return;
      }
      if (event.kind === 'contract') {
        applyContract(event.contract, coopLastCommandRef.current || 'Update project');
        return;
      }
      pushCoop(event.kind, event.text);
      if (event.kind === 'success' || event.kind === 'error') {
        coopBusyRef.current = false;
        setCoopBusy(false);
      }
    },
    [applyContract, pushCoop],
  );

  useEffect(() => {
    coopEventRef.current = handleOrchestratorEvent;
  }, [handleOrchestratorEvent]);

  useEffect(() => {
    if (!orchestrator) return undefined;
    const unsubscribe = subscribeProjectEvents(projectId, (event) => coopEventRef.current(event));
    return unsubscribe;
  }, [orchestrator, projectId]);

  // Restore the Co-op session per project: local copy first, then the orchestrator's log.
  useEffect(() => {
    coopSkipPersistRef.current = true;
    let restored = false;
    try {
      const raw = window.localStorage.getItem(`tessera:coop:v1:${projectId}`);
      if (raw) {
        const parsed = JSON.parse(raw) as CoopLine[];
        if (Array.isArray(parsed) && parsed.length) {
          setCoopLines(parsed);
          restored = true;
        }
      }
    } catch {
      // ignore corrupt local history
    }
    if (!restored) {
      setCoopLines([{ id: 'coop-welcome', kind: 'info', text: 'AI Co-op — type /help for commands, or describe a change.' }]);
    }
    coopBusyRef.current = false;
    setCoopBusy(false);
    setCoopMetrics(null);
  }, [projectId]);

  useEffect(() => {
    if (!orchestrator) return undefined;
    let alive = true;
    void fetchProjectSession(projectId).then((session) => {
      if (!alive || !session) return;
      if (session.metrics) setCoopMetrics(session.metrics);
      if (!session.events.length) return;
      const lines: CoopLine[] = session.events
        .filter((event) => event.kind !== 'metrics')
        .map((event) => ({
          id: event.id,
          kind: (event.kind === 'contract' ? 'success' : event.kind) as CoopLine['kind'],
          text: event.kind === 'contract' ? 'Project contract updated' : event.text,
        }));
      setCoopLines(lines.slice(-200));
      coopBusyRef.current = session.busy;
      setCoopBusy(session.busy);
    });
    return () => {
      alive = false;
    };
  }, [orchestrator, projectId]);

  useEffect(() => {
    if (coopSkipPersistRef.current) {
      coopSkipPersistRef.current = false;
      return;
    }
    try {
      window.localStorage.setItem(`tessera:coop:v1:${projectId}`, JSON.stringify(coopLines.slice(-120)));
    } catch {
      // storage is best-effort
    }
  }, [coopLines, projectId]);

  // Committing the brief: when the orchestrator is online, the AI Co-op agent
  // builds the first version; offline, the local scripted engine compiles it.
  const handleBriefCommit = useCallback(
    (overrides?: { idea?: string; problem?: string; audience?: string }) => {
      const trimmedIdea = (overrides?.idea ?? idea).trim();
      const nextProblem = overrides?.problem ?? problem;
      const nextAudience = overrides?.audience ?? audience;
      if (!trimmedIdea) {
        showToast('Describe what you want to build first');
        return;
      }
      if (isGenerating) return;

      if (orchestrator) {
        clearGenerateTimer();
        setIsGenerating(false);
        setIsTuning(false);
        setSelectedBlock(null);
        setProjectModal(null);
        setBriefCommitted(true);
        setSelectedOptionId('coop');
        setCoopOpen(true);
        const previous = buildSnapshot();
        const nextDocs = withDoc(docs, createCoopDoc('Brief confirmed', `Brief confirmed — the AI Co-op agent is building ${spec.title}.`));
        setDocs(nextDocs);
        commit(
          'Brief committed',
          buildSnapshot({
            idea: trimmedIdea,
            problem: nextProblem,
            audience: nextAudience,
            briefCommitted: true,
            selectedOptionId: 'coop',
            docs: nextDocs,
          }),
          previous,
        );
        const command =
          'The brief is confirmed. Build the first version of this project: fill the AppSpec from the brief and context, derive the block graph from the closure rule, validate and compile.';
        coopLastCommandRef.current = command;
        coopBusyRef.current = true;
        setCoopBusy(true);
        pushCoop('input', command);
        const contract = {
          ...buildContract(),
          brief: { idea: trimmedIdea, problem: nextProblem, audience: nextAudience, directionCount: optionCount },
        };
        void (async () => {
          const pushed = await pushContract(projectId, contract);
          const sent =
            pushed &&
            (await sendCoopCommand(
              projectId,
              command,
              `Brief: ${trimmedIdea}${nextProblem ? ` · Problem: ${nextProblem}` : ''}${nextAudience ? ` · Audience: ${nextAudience}` : ''}`,
            ));
          if (!sent) {
            pushCoop('error', 'Orchestrator unreachable — using the local scripted engine.');
            coopBusyRef.current = false;
            setCoopBusy(false);
          }
        })();
        return;
      }

      clearGenerateTimer();
      setIsGenerating(true);
      setIsTuning(false);
      setSelectedBlock(null);
      setProjectModal(null);
      generateTimer.current = window.setTimeout(() => {
        const previous = buildSnapshot();
        const next = runResearch(trimmedIdea, nextProblem, nextAudience, optionCount);
        const researchDoc = createResearchDoc(next);
        const baseDocs = withDoc(docs, researchDoc);
        setResearch(next);
        setIsGenerating(false);
        generateTimer.current = null;
        setBriefCommitted(true);

        const option = next.options[0];
        const nextOptional = withManualBoosters(autoOptional(option.spec, sliders), option.boosters);
        const nextDocs = withDoc(baseDocs, createDecisionDoc(option));
        setSelectedOptionId(option.id);
        setCompiledIdea(next.idea);
        setSpec(option.spec);
        setDesignId('signature');
        setDocs(nextDocs);
        setOptional(nextOptional);
        setDismissed(new Set());
        setRemovedCore([]);
        setCommittedSliders({ ...sliders });
        setRevision((value) => value + 1);
        setCompiledAt(Date.now());
        setIsTuning(false);
        setSelectedBlock(null);
        setTab('preview');
        commit(
          `Brief committed · compiled “${option.title}”`,
          buildSnapshot({
            idea: trimmedIdea,
            problem: nextProblem,
            audience: nextAudience,
            briefCommitted: true,
            selectedOptionId: option.id,
            compiledIdea: next.idea,
            spec: option.spec,
            designId: 'signature',
            optional: nextOptional,
            dismissed: [],
            removedCore: [],
            sliders,
            docs: nextDocs,
            revision: revision + 1,
          }),
          previous,
        );
        showToast(`Brief committed · compiled “${option.title}”`);
      }, 1100);
    },
    [
      idea,
      problem,
      audience,
      optionCount,
      isGenerating,
      docs,
      sliders,
      revision,
      buildSnapshot,
      commit,
      clearGenerateTimer,
      showToast,
      orchestrator,
      spec.title,
      projectId,
      buildContract,
      pushCoop,
    ],
  );

  const runCoopCommand = useCallback(
    async (raw: string) => {
      const input = raw.trim();
      if (!input || coopBusyRef.current) return;
      coopBusyRef.current = true;
      setCoopBusy(true);
      pushCoop('input', input);

      const slash = input.match(/^\/(\S+)\s*(.*)$/s);
      const verb = slash ? slash[1].toLowerCase() : '';
      const finishLocal = () => {
        coopBusyRef.current = false;
        setCoopBusy(false);
      };

      if (verb === 'help' || verb === '?') {
        COOP_HELP.forEach((line) => pushCoop('output', line));
        if (!orchestrator) {
          pushCoop('info', 'Start the orchestrator (cd orchestrator && npm run dev) to run OpenCode commands like /models, /agents, /status.');
        }
        finishLocal();
        return;
      }
      if (verb === 'clear' || verb === 'cls') {
        setCoopLines([]);
        finishLocal();
        return;
      }
      if (verb === 'exit' || verb === 'quit' || verb === 'q') {
        setCoopOpen(false);
        setCoopExpanded(false);
        finishLocal();
        return;
      }
      if (verb === 'copy') {
        const last = [...coopLines].reverse().find((line) => line.kind === 'output');
        if (last && navigator.clipboard) {
          void navigator.clipboard.writeText(last.text);
          pushCoop('success', 'Copied the last reply.');
        } else {
          pushCoop('info', 'Nothing to copy yet.');
        }
        finishLocal();
        return;
      }
      if (verb === 'export') {
        const md = coopLines
          .map((line) => (line.kind === 'input' ? `> ${line.text}` : line.kind === 'thinking' ? `- _${line.text}_` : line.text))
          .join('\n');
        const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = `tessera-coop-${spec.title.replace(/\s+/g, '-').toLowerCase() || 'session'}.md`;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        pushCoop('success', 'Exported the Co-op transcript.');
        finishLocal();
        return;
      }

      const localVerbs = ['add', 'move', 'role', 'port', 'unport', 'remove', 'blocks', 'validate', 'context', 'commit'];
      const isLocalTessera = localVerbs.includes(verb);
      const opencodeOnly = ['models', 'mo', 'agents', 'status', 'new', 'sessions', 'resume', 'continue', 'compact', 'summarize', 'mcps', 'skills', 'init', 'btw'];
      if (orchestrator && !isLocalTessera) {
        coopLastCommandRef.current = input;
        try {
          const pushed = await pushContract(projectId, buildContract());
          const sent =
            pushed &&
            (await sendCoopCommand(
              projectId,
              input,
              `Project: ${spec.title} · brief: ${idea}${problem ? ` · problem: ${problem}` : ''}${audience ? ` · audience: ${audience}` : ''}`,
            ));
          if (sent) return;
        } catch {
          // fall through to the local scripted engine
        }
        pushCoop('error', 'Orchestrator unreachable — using the local scripted engine.');
      } else if (verb && !isLocalTessera && opencodeOnly.includes(verb)) {
        pushCoop('info', `/${verb} needs the orchestrator (OpenCode). Start it with: cd orchestrator && npm run dev`);
        finishLocal();
        return;
      }
      try {
        const command = parseCommand(input);
        const previous = buildSnapshot();

        const commitBlockChange = (
          message: string,
          next: Partial<ProjectSnapshot>,
        ) => {
          commit(message, buildSnapshot(next), previous);
        };

        switch (command.type) {
          case 'help':
            COOP_HELP.forEach((line) => pushCoop('output', line));
            break;
          case 'clear':
            setCoopLines([]);
            break;
          case 'blocks': {
            const lines = describeBlocks(program);
            if (lines.length) pushCoopLines('output', lines.join('\n'));
            else pushCoop('output', 'No blocks in this program.');
            break;
          }
          case 'context': {
            const parts: string[] = [];
            if (attachments.length) parts.push(`files: ${attachments.map((entry) => entry.name).join(', ')}`);
            if (links.length) parts.push(`links: ${links.join(', ')}`);
            pushCoop('output', parts.length ? parts.join(' · ') : 'No context attached yet.');
            break;
          }
          case 'validate': {
            await thinkCoop(['validating block graph against schema…']);
            const errors = validateProject(program, customBlocks);
            if (errors.length) errors.forEach((error) => pushCoop('error', error));
            else pushCoop('success', `Schema valid · ${program.blocks.length} blocks`);
            break;
          }
          case 'commit': {
            await thinkCoop(['snapshotting program, docs + graph…']);
            handleManualCommit(command.message);
            pushCoop('success', `Committed “${command.message}”`);
            break;
          }
          case 'error':
            pushCoop('error', command.text);
            break;
          case 'add': {
            await thinkCoop(['reading brief + docs context…', `validating ${command.kind} block against schema…`]);
            const baseId = blockIdFromLabel(command.label);
            let id = baseId;
            let suffix = 2;
            while (program.blocks.some((block) => block.id === id) || customBlocks.some((block) => block.id === id)) {
              id = `${baseId}-${suffix}`;
              suffix += 1;
            }
            const custom: CustomBlock = {
              id,
              kind: command.kind,
              label: command.label,
              role: command.role,
              lane: command.lane,
              audience: command.audience,
              channel: command.kind === 'interface' ? 'custom' : undefined,
              ports: command.ports,
            };
            await thinkCoop([`placing block in ${command.lane} lane…`, 'recompiling blocks + designs…']);
            const nextCustom = [...customBlocks, custom];
            const nextRemoved = removedCore.filter((key) => key !== id);
            setCustomBlocks(nextCustom);
            setRemovedCore(nextRemoved);
            setRevision((value) => value + 1);
            setCompiledAt(Date.now());
            setSelectedBlock(id);
            const nextProgram = compileProgram(
              spec,
              compiledIdea,
              committedSliders,
              optional,
              nextRemoved,
              revision + 1,
              Date.now(),
              nextCustom,
              blockOverrides,
            );
            const created = nextProgram.blocks.find((block) => block.id === id);
            const nextDocs = created ? withDoc(docs, createBlockDoc('Added', created)) : docs;
            setDocs(nextDocs);
            commitBlockChange(`AI Co-op: add block ${command.label}`, {
              customBlocks: nextCustom,
              removedCore: nextRemoved,
              docs: nextDocs,
              revision: revision + 1,
            });
            pushCoop('success', `Added ${id} · ${command.label} (${command.kind}) in ${command.lane}`);
            break;
          }
          case 'move':
          case 'role':
          case 'port':
          case 'unport': {
            const block = findBlock(program, command.target);
            if (!block) {
              pushCoop('error', `No block matches “${command.target}”. Try /blocks`);
              break;
            }
            const isCustom = customBlocks.some((entry) => entry.id === block.id);
            let nextCustom = customBlocks;
            let nextOverrides = blockOverrides;
            let label = '';
            let action = 'Edited';
            if (command.type === 'move') {
              await thinkCoop(['reading block placement…', 'updating graph layout…']);
              if (isCustom) {
                nextCustom = customBlocks.map((entry) => (entry.id === block.id ? { ...entry, lane: command.lane } : entry));
              } else {
                nextOverrides = { ...blockOverrides, [block.id]: { ...blockOverrides[block.id], lane: command.lane } };
              }
              label = `Moved ${block.name} → ${command.lane}`;
              action = 'Moved';
            } else if (command.type === 'role') {
              await thinkCoop(['reading block functionality…', 'updating block contract…']);
              if (isCustom) {
                nextCustom = customBlocks.map((entry) => (entry.id === block.id ? { ...entry, role: command.role } : entry));
              } else {
                nextOverrides = { ...blockOverrides, [block.id]: { ...blockOverrides[block.id], role: command.role } };
              }
              label = `Updated ${block.name} functionality`;
              action = 'Updated';
            } else if (command.type === 'port') {
              await thinkCoop(['validating port contract…', 'updating block ports…']);
              const port: BlockPort = {
                name: command.name,
                direction: command.direction,
                type: command.portType,
                boundary: block.kind === 'interface' ? 'external' : 'internal',
                ...(block.kind === 'interface'
                  ? { audience: block.audience ?? 'program', channel: 'custom' }
                  : {}),
              };
              const nextPorts = [
                ...block.ports.filter((entry) => !(entry.name === command.name && entry.direction === command.direction)),
                port,
              ];
              if (isCustom) {
                nextCustom = customBlocks.map((entry) => (entry.id === block.id ? { ...entry, ports: nextPorts } : entry));
              } else {
                nextOverrides = { ...blockOverrides, [block.id]: { ...blockOverrides[block.id], ports: nextPorts } };
              }
              label = `Added ${command.direction} port ${command.name}:${command.portType} to ${block.name}`;
            } else {
              await thinkCoop(['validating port contract…', 'updating block ports…']);
              const nextPorts = block.ports.filter((entry) => entry.name !== command.name);
              if (isCustom) {
                nextCustom = customBlocks.map((entry) => (entry.id === block.id ? { ...entry, ports: nextPorts } : entry));
              } else {
                nextOverrides = { ...blockOverrides, [block.id]: { ...blockOverrides[block.id], ports: nextPorts } };
              }
              label = `Removed port ${command.name} from ${block.name}`;
            }
            setCustomBlocks(nextCustom);
            setBlockOverrides(nextOverrides);
            setRevision((value) => value + 1);
            setCompiledAt(Date.now());
            const nextProgram = compileProgram(
              spec,
              compiledIdea,
              committedSliders,
              optional,
              removedCore,
              revision + 1,
              Date.now(),
              nextCustom,
              nextOverrides,
            );
            const updated = nextProgram.blocks.find((entry) => entry.id === block.id);
            const nextDocs = updated ? withDoc(docs, createBlockDoc(action, updated)) : docs;
            setDocs(nextDocs);
            commitBlockChange(`AI Co-op: ${label}`, {
              customBlocks: nextCustom,
              blockOverrides: nextOverrides,
              docs: nextDocs,
              revision: revision + 1,
            });
            pushCoop('success', label);
            break;
          }
          case 'remove': {
            const block = findBlock(program, command.target);
            if (!block) {
              pushCoop('error', `No block matches “${command.target}”. Try /blocks`);
              break;
            }
            await thinkCoop(['validating block graph…', 'removing block + recompiling…']);
            removeBlock(block.id);
            pushCoop('success', `Removed ${block.name}`);
            break;
          }
          case 'natural': {
            await thinkCoop(['reading brief, docs + context…', 'matching intent to studio actions…']);
            const result = assistantReply(input, {
              target: { kind: 'app', id: 'app', title: 'the whole studio' } as ChatTarget,
              spec,
              program,
              sliders,
              config,
              optionCount,
              docs,
              attachments: `${attachmentSummary(attachments)}${links.length ? ` Links: ${links.join(', ')}` : ''}`,
              block: undefined,
            });
            pushCoopLines('output', result.reply);
            if (result.action) {
              const action = result.action;
              if (action.type === 'addBlock') addBlock(action.key);
              else if (action.type === 'removeBlock') removeBlock(action.key);
              else if (action.type === 'slider') handleSliderChange(action.key, action.value);
              else if (action.type === 'design') handleSelectDesign(action.designId);
              else if (action.type === 'audience') {
                setAudience(action.text);
                handleBriefCommit({ audience: action.text });
              } else if (action.type === 'problem') {
                setProblem(action.text);
                handleBriefCommit({ problem: action.text });
              } else if (action.type === 'regenerate') handleBriefCommit();
              await thinkCoop(['consolidating changes into project…']);
              pushCoop('success', 'Applied to the project');
            }
            break;
          }
        }
      } finally {
        coopBusyRef.current = false;
        setCoopBusy(false);
      }
    },
    [
      attachments,
      links,
      program,
      customBlocks,
      blockOverrides,
      removedCore,
      optional,
      spec,
      compiledIdea,
      committedSliders,
      revision,
      docs,
      sliders,
      config,
      optionCount,
      buildSnapshot,
      commit,
      pushCoop,
      pushCoopLines,
      thinkCoop,
      addBlock,
      removeBlock,
      handleSliderChange,
      handleSelectDesign,
      handleBriefCommit,
      handleManualCommit,
      orchestrator,
      projectId,
      buildContract,
      idea,
      problem,
      audience,
      coopLines,
      spec.title,
    ],
  );

  /* ---------------- Resizable sections ---------------- */

  const beginResize = useCallback(() => {
    dragStartRef.current = measureLayout();
  }, []);

  const endResize = useCallback(() => {
    dragStartRef.current = null;
  }, []);

  const resetLayoutField = useCallback((field: keyof LayoutState) => {
    setLayout((previous) => ({ ...previous, [field]: null }));
  }, []);

  const resizeSplit = useCallback((delta: number) => {
    const start = dragStartRef.current;
    if (!start) return;
    setLayout((previous) => ({
      ...previous,
      split: clampValue(start.split + (delta / start.studioW) * 100, 40, 68),
    }));
  }, []);

  const resizeBench = useCallback((delta: number) => {
    const start = dragStartRef.current;
    if (!start) return;
    const max = Math.max(120, Math.min(380, start.workbenchH - 26 - 180));
    setLayout((previous) => ({ ...previous, benchH: clampValue(start.benchH - delta, 120, max) }));
  }, []);

  const resizePalette = useCallback((delta: number) => {
    const start = dragStartRef.current;
    if (!start) return;
    const max = Math.max(132, Math.min(300, start.bodyW - 280 - 9));
    setLayout((previous) => ({ ...previous, paletteW: clampValue(start.paletteW + delta, 132, max) }));
  }, []);

  const handleResizeKey = useCallback((kind: keyof LayoutState, direction: -1 | 1, coarse: boolean) => {
    const measured = measureLayout();
    const step = coarse ? 32 : 12;
    setLayout((previous) => {
      if (kind === 'split') {
        const base = previous.split ?? measured.split;
        return { ...previous, split: clampValue(base + direction * (coarse ? 4 : 1), 40, 68) };
      }
      if (kind === 'promptH') {
        const base = previous.promptH ?? measured.promptH;
        const bench = previous.benchH ?? measured.benchH;
        const max = Math.max(132, Math.min(380, measured.workbenchH - bench - 26 - 180));
        return { ...previous, promptH: clampValue(base + direction * step, 132, max) };
      }
      if (kind === 'benchH') {
        const base = previous.benchH ?? measured.benchH;
        const prompt = previous.promptH ?? measured.promptH;
        const max = Math.max(120, Math.min(380, measured.workbenchH - prompt - 26 - 180));
        return { ...previous, benchH: clampValue(base - direction * step, 120, max) };
      }
      if (kind === 'paletteW') {
        const base = previous.paletteW ?? measured.paletteW;
        const max = Math.max(132, Math.min(300, measured.bodyW - 280 - 9));
        return { ...previous, paletteW: clampValue(base + direction * step, 132, max) };
      }
      return previous;
    });
  }, []);

  const toggleFocus = useCallback(() => {
    setLayout((previous) => {
      const focused = previous.paletteCollapsed && previous.benchCollapsed && !previous.graphCollapsed;
      if (focused) {
        return {
          ...previous,
          paletteCollapsed: false,
          benchCollapsed: false,
        };
      }
      return {
        ...previous,
        graphCollapsed: false,
        paletteCollapsed: true,
        benchCollapsed: true,
      };
    });
  }, []);

  const studioStyle = layout.split !== null ? ({ ['--split' as string]: `${layout.split}%` } as CSSProperties) : undefined;
  const workbenchStyle = {
    ...(layout.benchH !== null ? { ['--bench-h' as string]: `${layout.benchH}px` } : {}),
    ...(layout.paletteW !== null ? { ['--palette-w' as string]: `${layout.paletteW}px` } : {}),
  } as CSSProperties;
  return (
    <div className="app-shell">
      <Header
        title={spec.title}
        revision={revision}
        testStatus={testStatus.suite}
        coopOpen={coopOpen}
        projects={projects.map((entry) => ({
          id: entry.id,
          title: entry.title || 'Untitled project',
          active: entry.id === projectId,
        }))}
        onToggleCoop={() => setCoopOpen((open) => !open)}
        onOpenProjectModal={setProjectModal}
        onOpenProject={openProject}
        onNewProject={newProject}
        onExport={handleExport}
        onReset={handleReset}
      />

      <main className={`studio${layout.stageCollapsed ? ' is-stage-collapsed' : ''}`} style={studioStyle}>
        <section className="workbench" style={workbenchStyle} aria-label="Builder">
          <div className="workbench-body">
            <Palette
              present={present}
              collapsed={layout.paletteCollapsed}
              onToggleCollapse={(collapsed) => setLayout((previous) => ({ ...previous, paletteCollapsed: collapsed }))}
              onAdd={addBlock}
            />
            <ResizeHandle
              orientation="vertical"
              className="resize-handle--palette"
              label="Resize block palette"
              valueNow={layout.paletteW ?? undefined}
              valueMin={132}
              valueMax={300}
              onStart={beginResize}
              onMove={resizePalette}
              onEnd={endResize}
              onReset={() => resetLayoutField('paletteW')}
              onKey={(direction, coarse) => handleResizeKey('paletteW', direction, coarse)}
            />
            <ProgramCanvas
              program={program}
              spec={spec}
              sliders={committedSliders}
              optional={optional}
              present={present}
              selectedBlock={selectedBlock}
              isGenerating={isGenerating}
              isStale={isStale}
              collapsed={layout.graphCollapsed}
              focusActive={focusActive}
              onToggleCollapse={(collapsed) => setLayout((previous) => ({ ...previous, graphCollapsed: collapsed }))}
              onToggleFocus={toggleFocus}
              tests={tests}
              testStatusMap={testStatus.map}
              onOpenTest={openTestFromGraph}
              onSelect={setSelectedBlock}
              onAdd={addBlock}
              onRemove={removeBlock}
              onOpenCode={() => setProjectModal('editor')}
              onOpenBrief={() => setProjectModal('brief')}
              onToggleFullscreen={() => setGraphFullscreen(true)}
            />
          </div>

          <ResizeHandle
            orientation="horizontal"
            className="resize-handle--bench"
            label="Resize tuning bench"
            valueNow={layout.benchH ?? undefined}
            valueMin={120}
            valueMax={380}
            onStart={beginResize}
            onMove={resizeBench}
            onEnd={endResize}
            onReset={() => resetLayoutField('benchH')}
            onKey={(direction, coarse) => handleResizeKey('benchH', direction, coarse)}
          />

          <TuningBench
            sliders={sliders}
            isTuning={isTuning}
            collapsed={layout.benchCollapsed}
            onToggleCollapse={(collapsed) => setLayout((previous) => ({ ...previous, benchCollapsed: collapsed }))}
            onChange={handleSliderChange}
          />
        </section>

        <ResizeHandle
          orientation="vertical"
          className="resize-handle--split"
          label="Resize builder and live stage"
          valueNow={layout.split ?? 55}
          valueMin={40}
          valueMax={68}
          onStart={beginResize}
          onMove={resizeSplit}
          onEnd={endResize}
          onReset={() => resetLayoutField('split')}
          onKey={(direction, coarse) => handleResizeKey('split', direction, coarse)}
        />

        <Stage
          program={program}
          previousProgram={lastCommittedProgram}
          spec={spec}
          sliders={committedSliders}
          selectedOptionId={selectedOptionId}
          selectedBlock={selectedBlock}
          tab={tab}
          onTabChange={setTab}
          isGenerating={isGenerating}
          isTuning={isTuning}
          design={activeDesign}
          designs={designs}
          designId={designId}
          hints={hints}
          collapsed={layout.stageCollapsed}
          onToggleCollapse={(collapsed) => setLayout((previous) => ({ ...previous, stageCollapsed: collapsed }))}
          projectModal={projectModal}
          onCloseProjectModal={() => setProjectModal(null)}
          onOpenBrief={() => setProjectModal('brief')}
          onTestSignalChange={setTestSignal}
          testCases={tests}
          testRunMode={testRunMode}
          docs={docs}
          focusTestCaseId={focusTestCaseId}
          onTestRunModeChange={changeTestRunMode}
          onUpdateTestCase={updateTestCase}
          onRemoveTestCase={removeTestCase}
          onAddTestCase={addTestCase}
          onClearFocusTestCase={() => setFocusTestCaseId(null)}
          commits={history}
          commitBranch={commitBranch}
          onSetBranch={changeCommitBranch}
          onRestoreCommit={restoreCommit}
          onManualCommit={handleManualCommit}
          onCopied={handleCopied}
          onSelectDesign={handleSelectDesign}
          onHintsChange={handleHintsChange}
          onOpenFullPage={openFullPage}
          onOpenPreviewFullPage={openPreviewFullPage}
          brief={{
            idea,
            problem,
            audience,
            optionCount,
            isGenerating,
            locked: briefCommitted,
            attachments,
            hints,
            onAddAttachments: (files) => void addAttachments(files),
            onAddDesignImages: (files) => void addAttachments(files, 'design'),
            onRemoveAttachment: removeAttachment,
            onIdeaChange: setIdea,
            onProblemChange: setProblem,
            onAudienceChange: setAudience,
            onCountChange: setOptionCount,
            onApplyPreset: applyPreset,
            onCommit: () => handleBriefCommit(),
            onHintsChange: handleHintsChange,
          }}
          config={{
            items: config,
            onUpdate: updateConfigItem,
            onRemove: removeConfigItem,
            onAdd: addConfigItem,
          }}
        />
      </main>

      {graphFullscreen && (
        <GraphFullscreen
          spec={spec}
          program={program}
          sliders={committedSliders}
          optional={optional}
          present={present}
          selectedBlock={selectedBlock}
          isGenerating={isGenerating}
          isStale={isStale}
          graphCollapsed={layout.graphCollapsed}
          focusActive={focusActive}
          onToggleGraphCollapse={(collapsed) => setLayout((previous) => ({ ...previous, graphCollapsed: collapsed }))}
          onToggleFocus={toggleFocus}
          tests={tests}
          testStatusMap={testStatus.map}
          onOpenTest={openTestFromGraph}
          onSelect={setSelectedBlock}
          onAdd={addBlock}
          onRemove={removeBlock}
          onOpenCode={() => {
            setGraphFullscreen(false);
            setProjectModal('editor');
          }}
          onOpenBrief={() => {
            setGraphFullscreen(false);
            setProjectModal('brief');
          }}
          onClose={() => setGraphFullscreen(false)}
        />
      )}

      {fullPage && (
        <DesignFullPage
          spec={spec}
          design={activeDesign}
          designs={designs}
          sliders={committedSliders}
          present={present}
          device={fullPage.device}
          onDeviceChange={(device) => setFullPage({ device })}
          onSelectDesign={handleSelectDesign}
          onClose={() => setFullPage(null)}
        />
      )}

      <CoopTerminal
        open={coopOpen}
        expanded={coopExpanded}
        height={coopHeight}
        busy={coopBusy}
        engine={orchestrator ? orchestrator.mode : 'local'}
        metrics={coopMetrics}
        lines={coopLines}
        attachments={attachments}
        links={links}
        onToggleExpanded={() => setCoopExpanded((expanded) => !expanded)}
        onClose={() => {
          setCoopOpen(false);
          setCoopExpanded(false);
        }}
        onHeightChange={setCoopHeight}
        onCommand={(input) => void runCoopCommand(input)}
        onAddAttachments={(files) => {
          pushCoop('info', `Attaching ${files.length} file${files.length === 1 ? '' : 's'} to context…`);
          void addAttachments(files);
        }}
        onRemoveAttachment={removeAttachment}
        onAddLink={addLink}
        onRemoveLink={removeLink}
      />

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          <span className="toast-dot" aria-hidden="true" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}
