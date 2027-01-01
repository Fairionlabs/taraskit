import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { CommandPalette, type PaletteTool } from './components/CommandPalette';
import { CoopTerminal } from './components/CoopTerminal';
import { DesignFullPage } from './components/DesignFullPage';
import { GraphFullscreen } from './components/GraphFullscreen';
import { Header } from './components/Header';
import { Icon } from './components/Icons';
import { Palette } from './components/Palette';
import { ProgramCanvas, type ProgramCanvasProps } from './components/ProgramCanvas';
import { ResizeHandle } from './components/ResizeHandle';
import { ShortcutSheet } from './components/ShortcutSheet';
import { StudioGuide } from './components/StudioGuide';
import { Stage } from './components/Stage';
import { TuningBench } from './components/TuningBench';
import {
  DEFAULT_AUDIENCE,
  DEFAULT_OPTION_COUNT,
  DEFAULT_PROBLEM,
  DEFAULT_SLIDERS,
  PALETTE,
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
  isMutatingVerb,
  parseCommand,
  validateProject,
  type CoopLine,
  type CoopMode,
} from './lib/coop';
import {
  buildDesigns,
  buildReferenceCues,
  designById,
  EMPTY_HINTS,
  extractImageCues,
  normalizeDesignDirections,
  normalizeDesignId,
  SCRIPTED_DESIGN_IDS,
  type ImageCue,
} from './lib/designs';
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
  acceptCodeDrift,
  deleteWorkspaceProject,
  fetchCodeState,
  fetchContract,
  fetchMcpConfig,
  fetchModels,
  fetchOrchestratorHealth,
  fetchProjectSession,
  fetchPseudocode,
  fetchReferenceSite,
  fetchWorkspaceHistory,
  fetchWorkspaceProjects,
  fetchWorkspaceTests,
  generateAppCode,
  generatePseudocode,
  openWorkspacePath,
  pushContract,
  pushHistoryEntry,
  pushTestResults,
  sendCoopCommand,
  setProjectMode,
  subscribeProjectEvents,
  type CoopMetrics,
  type OrchestratorEvent,
  type OrchestratorHealth,
  type WorkspaceProjectSummary,
  type WorkspaceTestsPayload,
} from './lib/orchestrator';
import { buildMisalignmentView, type MisalignmentView } from './lib/alignment';
import { contractFingerprint, type CodeFile, type CodeManifest, type CodeStatus, type ContractChangeSummary } from './lib/code';
import { hashSource, pseudocodeFromCode, type PseudocodeEntry, type PseudocodeMap } from './lib/pseudocode';
import {
  EMPTY_DEPLOY,
  EMPTY_RUNNER,
  controlRunner,
  deleteDeployment,
  deployProject,
  fetchAppHealth,
  fetchAppTestRun,
  fetchDeployState,
  fetchRunnerState,
  runAppTests,
  type AppHealth,
  type AppTestRun,
  type DeployState,
  type RunnerAction,
  type RunnerState,
} from './lib/runner';
import { commitEntryFromWorkspace, snapshotFromContract } from './lib/workspace';
import { loadProjects, MAX_PROJECTS, newProjectId, saveProjects, upsertProject, type StoredProject } from './lib/projects';
import { runResearch } from './lib/research';
import { inferSystem, isSystemBlock } from './lib/system';
import { emptyModel, hasModel, normalizeModel } from './lib/model';
import { DEFAULT_TEST_CASES, normalizeTestCases } from './lib/tests';
import type {
  AppDoc,
  AppModel,
  AppSpec,
  Attachment,
  BlockConnection,
  BlockKey,
  BlockOverride,
  BlockPort,
  ChatTarget,
  CommitEntry,
  ConfigItem,
  CustomBlock,
  DesignDirection,
  DesignHints,
  DesignId,
  OptionalMap,
  ProjectModal,
  ProjectSnapshot,
  ResearchResult,
  SetupStatus,
  SiteReference,
  SliderKey,
  Sliders,
  StudioTab,
  TestCase,
  TestRunMode,
  TestSignal,
} from './types';

const STORAGE_KEY = 'taraskit:project:v1';
const LAYOUT_KEY = 'taraskit:layout:v1';

const coopModeKey = (projectId: string) => `taraskit:coop-mode:v1:${projectId}`;

function loadCoopMode(projectId: string): CoopMode {
  try {
    const raw = window.localStorage.getItem(coopModeKey(projectId));
    if (raw === 'plan' || raw === 'build') return raw;
  } catch {
    // storage is best-effort
  }
  return 'build';
}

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
  designDirections: DesignDirection[];
  config: ConfigItem[];
  briefCommitted: boolean;
  setupStatus: SetupStatus;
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
  connections: BlockConnection[];
  constraints: string[];
  model: AppModel;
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
  palettePinned: boolean;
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
  palettePinned: false,
  graphCollapsed: false,
  benchCollapsed: false,
  stageCollapsed: false,
};
const DESIGN_IDS: DesignId[] = [...SCRIPTED_DESIGN_IDS];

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
    designId: 'workbench',
    hints: { ...EMPTY_HINTS, inspiration: [] },
    designDirections: [],
    config,
    briefCommitted: true,
    setupStatus: 'ready',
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
    connections: [],
    constraints: [],
    model: emptyModel(),
    links: [],
    revision: 1,
    compiledAt: Date.now(),
  };
}

/** A fresh project: empty brief, nothing chosen yet — opens on the Project Brief. */
function blankState(): InitialState {
  const research = runResearch('', '', '', DEFAULT_OPTION_COUNT);
  const first = research.options[0];
  const spec: AppSpec = { ...first.spec, title: '', tags: ['new', 'draft'] };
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
    designId: 'workbench',
    hints: { ...EMPTY_HINTS, inspiration: [] },
    designDirections: [],
    config,
    briefCommitted: false,
    setupStatus: 'none',
    tests: [],
    testRunMode: 'demand',
    docs: [],
    attachments: [],
    sliders,
    optional,
    dismissed: [],
    removedCore: [],
    customBlocks: [],
    blockOverrides: {},
    connections: [],
    constraints: [],
    model: emptyModel(),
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

/** Draft/placeholder AppSpec created before the brief is set up. */
function isPlaceholderSpec(spec: AppSpec | null | undefined): boolean {
  return Boolean(spec && Array.isArray(spec.tags) && spec.tags.includes('draft'));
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
    const designDirections = normalizeDesignDirections(snapshot.designDirections);
    const availableDesigns = designDirections.length
      ? designDirections
      : DESIGN_IDS.map((id) => ({ id }));
    const storedSetup = snapshot.setupStatus;
    const setupStatus: SetupStatus =
      storedSetup === 'working' || storedSetup === 'error' || storedSetup === 'ready' || storedSetup === 'none'
        ? storedSetup
        : typeof snapshot.briefCommitted === 'boolean'
          ? snapshot.briefCommitted
            ? 'ready'
            : 'none'
          : storedOptionId !== null
            ? 'ready'
            : 'none';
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
      designId: normalizeDesignId(snapshot.designId, availableDesigns),
      hints: normalizeHints(snapshot.hints),
      designDirections,
      config: normalizeConfig(snapshot.config),
      briefCommitted:
        typeof snapshot.briefCommitted === 'boolean'
          ? snapshot.briefCommitted
          : snapshot.selectedOptionId !== null,
      setupStatus,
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
      connections: Array.isArray(snapshot.connections) ? (snapshot.connections as BlockConnection[]) : [],
      constraints: Array.isArray(snapshot.constraints)
        ? snapshot.constraints.filter((entry): entry is string => typeof entry === 'string')
        : [],
      model: normalizeModel(snapshot.model),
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
      palettePinned: bool(parsed.palettePinned),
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
  const [designDirections, setDesignDirections] = useState<DesignDirection[]>(initial.designDirections);
  const [imageCues, setImageCues] = useState<ImageCue[]>([]);
  const [siteReferences, setSiteReferences] = useState<SiteReference[]>([]);
  const [config, setConfig] = useState<ConfigItem[]>(initial.config);
  const [briefCommitted, setBriefCommitted] = useState(initial.briefCommitted);
  const [setupStatus, setSetupStatus] = useState<SetupStatus>(initial.setupStatus);
  const [setupStep, setSetupStep] = useState('');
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
  const [connections, setConnections] = useState<BlockConnection[]>(initial.connections);
  const [constraints, setConstraints] = useState<string[]>(initial.constraints);
  const [model, setModel] = useState<AppModel>(initial.model);
  const [links, setLinks] = useState<string[]>(initial.links);
  const [revision, setRevision] = useState(initial.revision);
  const [compiledAt, setCompiledAt] = useState(initial.compiledAt);
  const [coopOpen, setCoopOpen] = useState(false);
  const [coopExpanded, setCoopExpanded] = useState(false);
  const [coopHeight, setCoopHeight] = useState(300);
  const [coopMode, setCoopMode] = useState<CoopMode>(() => loadCoopMode(projectId));
  const [coopBusy, setCoopBusy] = useState(false);
  const [coopLines, setCoopLines] = useState<CoopLine[]>([
    { id: 'coop-welcome', kind: 'info', text: 'AI Co-op — /plan for read-only analysis, /build to apply, or describe a change.' },
  ]);
  const [orchestrator, setOrchestrator] = useState<OrchestratorHealth | null>(null);
  const [coopMetrics, setCoopMetrics] = useState<CoopMetrics | null>(null);
  const [modelChoices, setModelChoices] = useState<string[]>([]);
  const [modelCurrent, setModelCurrent] = useState<string | null>(null);
  const [modelPickerOpen, setModelPickerOpen] = useState(false);
  const [codeManifest, setCodeManifest] = useState<CodeManifest>({ status: 'none', files: [] });
  const [codeFiles, setCodeFiles] = useState<CodeFile[]>([]);
  const [pseudocode, setPseudocode] = useState<PseudocodeMap>({});
  const [codeChanges, setCodeChanges] = useState<ContractChangeSummary | null>(null);
  const [codeBusy, setCodeBusy] = useState(false);
  const [currentCodeHash, setCurrentCodeHash] = useState('');
  const [codeFocus, setCodeFocus] = useState<{ blockId: string; at: number; view?: 'blueprint' | 'app' } | null>(null);
  const [runner, setRunner] = useState<RunnerState>(EMPTY_RUNNER);
  const [runnerBusy, setRunnerBusy] = useState(false);
  const [appHealth, setAppHealth] = useState<AppHealth | null>(null);
  const [codeDriftBusy, setCodeDriftBusy] = useState(false);
  const [deployState, setDeployState] = useState<DeployState>(EMPTY_DEPLOY);
  const [deployBusy, setDeployBusy] = useState(false);
  const [previewMode, setPreviewMode] = useState<'blueprint' | 'live'>('blueprint');
  const [liveReloadKey, setLiveReloadKey] = useState(0);
  const [appTestRun, setAppTestRun] = useState<AppTestRun | null>(null);
  const [appTestsBusy, setAppTestsBusy] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [tuningOpen, setTuningOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [deckCollapsed, setDeckCollapsed] = useState(false);
  const [workspaceSynced, setWorkspaceSynced] = useState(false);
  const applyContractRef = useRef<(raw: unknown, command: string) => void>(() => undefined);
  const buildContractRef = useRef<() => unknown>(() => ({}));
  const setupStatusRef = useRef<SetupStatus>(initial.setupStatus);
  const specRef = useRef<AppSpec>(initial.spec);
  const hiddenProjectsRef = useRef<Set<string>>(new Set());
  const coopSeq = useRef(0);
  const coopBusyRef = useRef(false);
  const coopLastCommandRef = useRef('');
  const coopEventRef = useRef<(event: OrchestratorEvent) => void>(() => undefined);
  const coopSkipPersistRef = useRef(false);
  const coopModeProjectRef = useRef(projectId);
  const coopModeSkipPersistRef = useRef(false);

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
  const [fullPage, setFullPage] = useState<{ device: 'desktop' | 'mobile'; designId?: DesignId } | null>(null);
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
        connections,
        constraints,
        model,
      ),
    [
      spec,
      compiledIdea,
      committedSliders,
      optional,
      removedCore,
      revision,
      compiledAt,
      customBlocks,
      blockOverrides,
      connections,
      constraints,
      model,
    ],
  );
  const present = useMemo(() => new Set(program.blocks.map((block) => block.id)), [program]);

  useEffect(() => {
    setupStatusRef.current = setupStatus;
  }, [setupStatus]);

  useEffect(() => {
    specRef.current = spec;
  }, [spec]);

  // If a local (offline) setup was interrupted by a reload, recover to an error + Retry
  // instead of staying on the working skeleton forever.
  useEffect(() => {
    if (setupStatus !== 'working' || orchestrator) return undefined;
    const timer = window.setTimeout(() => {
      setSetupStatus((current) => (current === 'working' ? 'error' : current));
      setSetupStep((current) => current || 'Setup was interrupted — retry to set up this project.');
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [setupStatus, orchestrator]);

  const designs = useMemo(
    () => buildDesigns(spec, hints, { directions: designDirections, imageCues, siteReferences }),
    [spec, hints, designDirections, imageCues, siteReferences],
  );
  const activeDesign = useMemo(() => designById(designs, designId), [designs, designId]);
  const codeStatus: CodeStatus = useMemo(() => {
    const status = codeManifest.status;
    if (status === 'ready' && codeManifest.contractHash && currentCodeHash && codeManifest.contractHash !== currentCodeHash) {
      return 'stale';
    }
    return status;
  }, [codeManifest, currentCodeHash]);

  // While code is not aligned, refresh the blueprint diff (areas + impacted blocks).
  useEffect(() => {
    if (!orchestrator || codeStatus !== 'stale') return undefined;
    let alive = true;
    const timer = window.setTimeout(() => {
      void fetchCodeState(projectId).then((state) => {
        if (alive && state) setCodeChanges(state.changes ?? null);
      });
    }, 350);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [orchestrator, projectId, codeStatus, currentCodeHash]);

  const misalignment = useMemo<MisalignmentView | null>(() => {
    if (codeStatus !== 'stale' || !codeChanges) return null;
    return buildMisalignmentView(codeChanges, program, tests);
  }, [codeStatus, codeChanges, program, tests]);

  // Read palettes from reference images (browser canvas, offline).
  const designImageKey = attachments
    .filter((entry) => entry.role === 'design' && entry.dataUrl)
    .map((entry) => `${entry.id}:${entry.dataUrl?.length ?? 0}`)
    .join('|');
  useEffect(() => {
    const images = attachments.filter((entry) => entry.role === 'design' && entry.dataUrl);
    if (!images.length) {
      setImageCues([]);
      return undefined;
    }
    let alive = true;
    void extractImageCues(images).then((cues) => {
      if (alive) setImageCues(cues);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [designImageKey]);

  // Fetch shared inspiration pages through the local orchestrator (palette/type cues).
  const inspirationKey = hints.inspiration.join('|');
  useEffect(() => {
    if (!orchestrator || !hints.inspiration.length) {
      setSiteReferences([]);
      return undefined;
    }
    let alive = true;
    void Promise.all(hints.inspiration.map((url) => fetchReferenceSite(url))).then((references) => {
      if (alive) setSiteReferences(references.filter((entry): entry is SiteReference => Boolean(entry)));
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orchestrator, inspirationKey]);

  // Keep the selected direction valid when directions change (agent, scripted, legacy ids).
  useEffect(() => {
    if (!designs.length) return;
    if (!designs.some((design) => design.id === designId)) setDesignId(designs[0].id);
  }, [designs, designId]);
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
        snapshot.connections ?? [],
        snapshot.constraints ?? [],
        snapshot.model,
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
      designDirections,
      config,
      briefCommitted,
      setupStatus,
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
      connections,
      constraints,
      model,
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
      designDirections,
      config,
      briefCommitted,
      setupStatus,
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
      connections,
      constraints,
      model,
      links,
      revision,
    ],
  );

  const commit = useCallback(
    (message: string, snapshot: ProjectSnapshot, previous: ProjectSnapshot | null = null) => {
      const time = Date.now();
      const base = {
        id: makeCommitId(message, time),
        message,
        time,
        author: 'TarasKit AI',
        changes: describeChanges(previous, snapshot),
        snapshot,
      };
      setHistory((previousEntries) => {
        const entry: CommitEntry = {
          ...base,
          parent: previousEntries[0]?.id ?? null,
          branch: branchRef.current,
        };
        void pushHistoryEntry(projectId, entry);
        return [entry, ...previousEntries].slice(0, 40);
      });
    },
    [projectId],
  );

  useEffect(() => {
    persistHistory(history);
  }, [history]);

  // Merge history entries written by an external agent harness (shared workspace history).
  const mergeWorkspaceHistory = useCallback(
    (rawEntries: unknown[]) => {
      const incoming = rawEntries
        .map((raw) => commitEntryFromWorkspace(projectId, raw))
        .filter((entry): entry is CommitEntry => Boolean(entry));
      if (!incoming.length) return;
      setHistory((previous) => {
        const existing = new Set(previous.map((entry) => entry.id));
        const fresh = incoming.filter((entry) => !existing.has(entry.id));
        if (!fresh.length) return previous;
        return [...fresh, ...previous].sort((a, b) => b.time - a.time).slice(0, 40);
      });
    },
    [projectId],
  );

  const applyWorkspaceTests = useCallback((payload: WorkspaceTestsPayload) => {
    const map: Record<string, TestSignal> = {};
    for (const result of payload.results ?? []) {
      const caseId =
        result.id === 'capacity' || result.id === 'reference'
          ? 'case-capacity'
          : result.id.startsWith('case-')
            ? result.id
            : `case-${result.id}`;
      map[caseId] = result.status === 'pass' ? 'pass' : result.status === 'fail' ? 'fail' : 'stale';
    }
    if (!Object.keys(map).length) return;
    const suite: TestSignal = (payload.failed ?? 0) > 0 ? 'fail' : 'pass';
    setTestSignal({ suite, map });
  }, []);

  // Discover workspace projects created from a terminal / external agent harness.
  useEffect(() => {
    if (!orchestrator) return undefined;
    let alive = true;
    const merge = (list: WorkspaceProjectSummary[]) => {
      if (!alive || !list.length) return;
      setProjects((previous) => {
        const byId = new Map(previous.map((entry) => [entry.id, entry]));
        let changed = false;
        for (const item of list) {
          if (hiddenProjectsRef.current.has(item.projectId)) continue;
          if (byId.has(item.projectId)) continue;
          const snapshot = snapshotFromContract(item.projectId, item.contract);
          if (!snapshot) continue;
          byId.set(item.projectId, {
            id: item.projectId,
            title: snapshot.spec.title || item.title || item.projectId,
            updatedAt: item.updatedAt ?? Date.now(),
            snapshot,
            history: [],
          });
          changed = true;
        }
        if (!changed) return previous;
        // Keep the active project + the most recently updated ones (do not let a flood of old workspaces evict new ones).
        const active = byId.get(projectId);
        const rest = [...byId.values()]
          .filter((entry) => entry.id !== projectId)
          .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
        const next = [...(active ? [active] : []), ...rest].slice(0, MAX_PROJECTS);
        saveProjects(next);
        return next;
      });
    };
    const load = () => {
      void fetchWorkspaceProjects().then((list) => merge(list));
    };
    load();
    const timer = window.setInterval(load, 5000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [orchestrator, projectId]);

  // Sync shared history + test results from the workspace on connect / project switch.
  useEffect(() => {
    if (!orchestrator) return undefined;
    let alive = true;
    void fetchWorkspaceHistory(projectId).then((entries) => {
      if (alive && entries.length) mergeWorkspaceHistory(entries);
    });
    void fetchWorkspaceTests(projectId).then((payload) => {
      if (alive && payload) applyWorkspaceTests(payload);
    });
    return () => {
      alive = false;
    };
  }, [orchestrator, projectId, mergeWorkspaceHistory, applyWorkspaceTests]);

  // Every project starts with an initial commit — including brand-new projects.
  useEffect(() => {
    if (history.length > 0) return;
    const snapshot = buildSnapshot();
    const entry: CommitEntry = {
      id: makeCommitId(`Initial commit: ${spec.title || projectId}`, Date.now()),
      parent: null,
      branch: branchRef.current,
      message: `Initial commit: ${spec.title || projectId}`,
      time: Date.now(),
      author: 'TarasKit AI',
      changes: ['initial program'],
      snapshot,
    };
    setHistory([entry]);
  }, [history, buildSnapshot, spec.title, projectId]);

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
      designDirections,
      config,
      briefCommitted,
      setupStatus,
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
      connections,
      constraints,
      model,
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
        title: spec.title || projectId,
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
    designDirections,
    config,
    briefCommitted,
    setupStatus,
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
    connections,
    constraints,
    model,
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
        connections,
        constraints,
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
  // Skip one run after loading a snapshot/contract from a workspace so external blueprints are not rewritten.
  const skipConfigSyncRef = useRef(false);
  useEffect(() => {
    if (skipConfigSyncRef.current) {
      skipConfigSyncRef.current = false;
      return;
    }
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
    if (role === 'design') setDesignDirections([]);
    showToast(
      role === 'design'
        ? `${next.length} reference image${next.length === 1 ? '' : 's'} added to the UI design`
        : `${next.length} file${next.length === 1 ? '' : 's'} added as AI context`,
    );
  }, [showToast]);

  const removeAttachment = useCallback(
    (id: string) => {
      const removed = attachments.find((entry) => entry.id === id);
      if (removed?.role === 'design') setDesignDirections([]);
      setAttachments((previous) => previous.filter((entry) => entry.id !== id));
    },
    [attachments],
  );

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
      if (setupStatus !== 'ready' || isGenerating || isStale) return;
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
    [setupStatus, isGenerating, isStale, present, removedCore, optional, dismissed, revision, buildSnapshot, commit, showToast],
  );

  const removeBlock = useCallback(
    (key: BlockKey) => {
      const previous = buildSnapshot();
      const rootOf = (endpoint: string): string => endpoint.split('.')[0] ?? endpoint;
      const nextConnections = connections.filter((entry) => rootOf(entry.from) !== key && rootOf(entry.to) !== key);
      const custom = customBlocks.find((entry) => entry.id === key);
      if (custom) {
        const nextCustom = customBlocks.filter((entry) => entry.id !== key && entry.parent !== key);
        setCustomBlocks(nextCustom);
        setConnections(nextConnections);
        setSelectedBlock(null);
        setRevision((value) => value + 1);
        setCompiledAt(Date.now());
        commit(
          `Remove block: ${custom.label}`,
          buildSnapshot({ customBlocks: nextCustom, connections: nextConnections, revision: revision + 1 }),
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
      setConnections(nextConnections);
      const label = PALETTE_BY_KEY[key]?.label ?? key;
      commit(
        `Remove block: ${label}`,
        buildSnapshot({
          removedCore: nextRemovedCore,
          optional: nextOptional,
          connections: nextConnections,
          dismissed: [...nextDismissed],
          revision: revision + 1,
        }),
        previous,
      );
      showToast(`Removed ${label} · program recompiled`);
    },
    [customBlocks, connections, removedCore, optional, dismissed, revision, buildSnapshot, commit, showToast],
  );

  /** Developer runtime override for a system block (tuning recommendations stay visible). */
  const updateBlockRuntime = useCallback(
    (id: BlockKey, patch: { runtime?: string; hosting?: string }) => {
      const previous = buildSnapshot();
      const isCustom = customBlocks.some((entry) => entry.id === id);
      let nextCustom = customBlocks;
      let nextOverrides = blockOverrides;
      if (isCustom) {
        nextCustom = customBlocks.map((entry) =>
          entry.id === id ? { ...entry, ...patch, runtimeSource: 'developer' as const } : entry,
        );
        setCustomBlocks(nextCustom);
      } else {
        nextOverrides = {
          ...blockOverrides,
          [id]: { ...blockOverrides[id], ...patch, runtimeSource: 'developer' as const },
        };
        setBlockOverrides(nextOverrides);
      }
      setRevision((value) => value + 1);
      setCompiledAt(Date.now());
      const label = [patch.runtime, patch.hosting].filter(Boolean).join(' · ');
      commit(
        `Runtime: ${id} → ${label}`,
        buildSnapshot({ customBlocks: nextCustom, blockOverrides: nextOverrides, revision: revision + 1 }),
        previous,
      );
      showToast(`${id} runtime set to ${label} · config + strategy updated`);
    },
    [customBlocks, blockOverrides, revision, buildSnapshot, commit, showToast],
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
    skipConfigSyncRef.current = true;
    setIdea(snapshot.idea);
    setProblem(snapshot.problem);
    setAudience(snapshot.audience);
    setOptionCount(snapshot.optionCount);
    setResearch(runResearch(snapshot.idea, snapshot.problem, snapshot.audience, snapshot.optionCount));
    setSelectedOptionId(snapshot.selectedOptionId);
    setCompiledIdea(snapshot.compiledIdea);
    setSpec(snapshot.spec);
    const nextDirections = normalizeDesignDirections(snapshot.designDirections);
    setDesignDirections(nextDirections);
    setDesignId(
      normalizeDesignId(snapshot.designId, nextDirections.length ? nextDirections : DESIGN_IDS.map((id) => ({ id }))),
    );
    setHints(snapshot.hints);
    hintsPrevRef.current = snapshot.hints;
    setConfig(snapshot.config);
    const committed =
      typeof snapshot.briefCommitted === 'boolean' ? snapshot.briefCommitted : snapshot.selectedOptionId !== null;
    setBriefCommitted(committed);
    setSetupStatus(snapshot.setupStatus ?? (committed ? 'ready' : 'none'));
    setSetupStep('');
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
    setModel(normalizeModel(snapshot.model));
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
      setupStatus: next.setupStatus,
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
    anchor.download = 'taraskit.tsr';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Exported taraskit.tsr');
  }, [program.code, showToast]);

  const handleCopied = useCallback(() => {
    showToast('Copied taraskit.tsr to clipboard');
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
      // Hints are developer-owned input. Keep the current selection and directions intact.
      commit('Update design hints', buildSnapshot({ hints }), previous);
      hintsPrevRef.current = hints;
      hintsTimerRef.current = null;
    }, 900);
    hintsTimerRef.current = timer;
    return () => window.clearTimeout(timer);
  }, [hints, buildSnapshot, commit]);

  // Viewing a design prototype never selects it — selection is explicit (Use this design / card click).
  const openFullPage = useCallback((id: DesignId, device: 'desktop' | 'mobile') => {
    setGraphFullscreen(false);
    setFullPage({ device, designId: id });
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

  const openWorkspaceByPath = useCallback(
    async (rawPath: string): Promise<string | null> => {
      if (!orchestrator) return 'Start the orchestrator to open a workspace folder.';
      const result = await openWorkspacePath(rawPath);
      if (!result.ok || !result.projectId || !result.contract) {
        return result.error || 'Could not open that workspace folder.';
      }
      const snapshot = snapshotFromContract(result.projectId, result.contract);
      if (!snapshot) return 'That folder has a contract, but not a valid TarasKit project contract.';
      const stored: StoredProject = {
        id: result.projectId,
        title: snapshot.spec.title || result.title || result.projectId,
        updatedAt: Date.now(),
        snapshot,
        history: [],
      };
      setProjects((previous) => {
        const next = upsertProject(previous, stored);
        saveProjects(next);
        return next;
      });
      clearGenerateTimer();
      applySnapshot({ ...snapshot, projectId: result.projectId });
      setProjectId(result.projectId);
      setHistory([]);
      setIsGenerating(false);
      setIsTuning(false);
      setProjectModal(null);
      setFocusTestCaseId(null);
      showToast(`Opened ${stored.title}`);
      return null;
    },
    [orchestrator, applySnapshot, clearGenerateTimer, showToast],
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

  const removeProject = useCallback(
    async (id: string) => {
      if (id === projectId) {
        showToast('Switch to another project before removing this one');
        return;
      }
      const target = projects.find((entry) => entry.id === id);
      if (!target) return;
      const confirmed = window.confirm(
        `Remove “${target.title}” from Studio?\n\nIf it has a workspace folder, that folder and its generated files will be deleted too.`,
      );
      if (!confirmed) return;
      // Hide immediately so an in-flight workspace discovery poll cannot re-add it.
      hiddenProjectsRef.current.add(id);
      setProjects((previous) => {
        const next = previous.filter((entry) => entry.id !== id);
        saveProjects(next);
        return next;
      });
      if (orchestrator) {
        const deleted = await deleteWorkspaceProject(id);
        if (!deleted) {
          showToast(`Removed ${target.title} from Studio — workspace folder was not deleted`);
          return;
        }
      }
      showToast(`Removed ${target.title}`);
    },
    [projectId, projects, orchestrator, showToast],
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
      setupStatus: next.setupStatus,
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
    setSetupStep('');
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
        if (!alive) return;
        setOrchestrator((previous) => {
          if (!health) return previous ? null : previous;
          if (previous && previous.ok === health.ok && previous.mode === health.mode && previous.agent === health.agent) {
            return previous;
          }
          return health;
        });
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
      schemaVersion: '0.2.0',
      brief: { name: spec.title || projectId, idea, problem, audience, directionCount: optionCount },
      app: spec,
      blocks: {
        custom: customBlocks,
        overrides: blockOverrides,
        enabled,
        removed: removedCore,
        ...(connections.length ? { connections } : {}),
        ...(constraints.length ? { constraints } : {}),
        ...(hasModel(model) ? { model } : {}),
      },
      tuning: committedSliders,
      design: {
        designId,
        hints,
        directions: designDirections,
        references: buildReferenceCues(hints, imageCues, siteReferences),
      },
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
    projectId,
    idea,
    problem,
    audience,
    optionCount,
    spec,
    customBlocks,
    blockOverrides,
    connections,
    constraints,
    model,
    optional,
    removedCore,
    committedSliders,
    designId,
    hints,
    designDirections,
    imageCues,
    siteReferences,
    config,
    setupStatus,
    tests,
    testRunMode,
    attachments,
    links,
  ]);

  // Fingerprint of the current blueprint — generated app code is stale when this moves on.
  useEffect(() => {
    buildContractRef.current = buildContract;
    setCurrentCodeHash(contractFingerprint(buildContract()));
  }, [buildContract]);

  const applyContract = useCallback(
    (raw: unknown, command: string) => {
      const contract = raw as {
        brief?: { name?: string; idea?: string; problem?: string; audience?: string; directionCount?: number };
        app?: AppSpec;
        blocks?: {
          custom?: CustomBlock[];
          overrides?: Record<string, BlockOverride>;
          enabled?: Record<string, { source?: 'auto' | 'manual' }>;
          removed?: BlockKey[];
          connections?: BlockConnection[];
          constraints?: string[];
          model?: AppModel;
        };
        tuning?: Sliders;
        design?: { designId?: DesignId; hints?: DesignHints; directions?: unknown; references?: unknown };
        config?: ConfigItem[];
        tests?: { cases?: TestCase[]; runMode?: TestRunMode };
        context?: { attachments?: Attachment[]; links?: string[] };
      };
      if (!contract || typeof contract !== 'object' || !contract.app) return;
      skipConfigSyncRef.current = true;
      const previous = buildSnapshot();
      const nextBrief = contract.brief ?? {};
      const nextIdea = nextBrief.idea ?? idea;
      const nextProblem = nextBrief.problem ?? problem;
      const nextAudience = nextBrief.audience ?? audience;
      const nextCount = typeof nextBrief.directionCount === 'number' ? nextBrief.directionCount : optionCount;
      const nextSpec =
        typeof nextBrief.name === 'string' && nextBrief.name.trim()
          ? { ...contract.app, title: nextBrief.name.trim() }
          : contract.app;
      const nextEnabled: OptionalMap = {};
      Object.entries(contract.blocks?.enabled ?? {}).forEach(([key, entry]) => {
        if (entry) nextEnabled[key] = { source: entry.source === 'auto' ? 'auto' : 'manual' };
      });
      const nextCustom = contract.blocks?.custom ?? customBlocks;
      const nextOverrides = contract.blocks?.overrides ?? blockOverrides;
      const nextRemoved = contract.blocks?.removed ?? removedCore;
      const nextConnections = Array.isArray(contract.blocks?.connections) ? contract.blocks.connections : [];
      const nextConstraints = Array.isArray(contract.blocks?.constraints)
        ? contract.blocks.constraints.filter((entry): entry is string => typeof entry === 'string')
        : [];
      const nextModel = contract.blocks?.model !== undefined ? normalizeModel(contract.blocks.model) : model;
      const nextSliders = contract.tuning ?? committedSliders;
      const nextHints = contract.design?.hints ?? hints;
      const nextDirections =
        contract.design?.directions !== undefined
          ? normalizeDesignDirections(contract.design.directions)
          : designDirections;
      const pool = nextDirections.length ? nextDirections : DESIGN_IDS.map((id) => ({ id }));
      const currentDirection = designDirections.find((entry) => entry.id === designId);
      const sameName = currentDirection
        ? nextDirections.find((entry) => entry.name.toLowerCase() === currentDirection.name.toLowerCase())
        : undefined;
      const keepLocalSelection = pool.some((entry) => entry.id === designId);
      const nextDesignId = keepLocalSelection
        ? designId
        : sameName?.id ?? normalizeDesignId(contract.design?.designId ?? designId, pool);
      const nextTests = contract.tests?.cases ?? tests;
      const nextRunMode = contract.tests?.runMode ?? testRunMode;
      const nextAttachments = contract.context?.attachments ?? attachments;
      const nextLinks = contract.context?.links ?? links;

      // Reconcile generated config with the resolved system blocks so stale keys
      // (e.g. DATABASE_URL next to a D1 store) never survive a contract sync.
      const nextProgramForConfig = compileProgram(
        nextSpec,
        nextIdea,
        nextSliders,
        nextEnabled,
        nextRemoved,
        revision + 1,
        Date.now(),
        nextCustom,
        nextOverrides,
        nextConnections,
        nextConstraints,
        nextModel,
      );
      const nextConfig = mergeGeneratedConfig(
        contract.config ?? config,
        buildGeneratedConfig({ spec: nextSpec, program: nextProgramForConfig, sliders: nextSliders }),
      );

      setIdea(nextIdea);
      setProblem(nextProblem);
      setAudience(nextAudience);
      setOptionCount(nextCount);
      setCompiledIdea(nextIdea);
      setSpec(nextSpec);
      setCustomBlocks(nextCustom);
      setBlockOverrides(nextOverrides);
      setConnections(nextConnections);
      setConstraints(nextConstraints);
      setModel(nextModel);
      setOptional(nextEnabled);
      setRemovedCore(nextRemoved);
      setSliders(nextSliders);
      setCommittedSliders(nextSliders);
      setDesignId(nextDesignId);
      setHints(nextHints);
      hintsPrevRef.current = nextHints;
      setDesignDirections(nextDirections);
      setConfig(nextConfig);
      setTests(nextTests);
      setTestRunMode(nextRunMode);
      setAttachments(nextAttachments);
      setLinks(nextLinks);
      setSelectedOptionId('coop');
      setRevision((value) => value + 1);
      setCompiledAt(Date.now());
      setSelectedBlock(null);
      setSetupStatus((previousStatus) => {
        if (previousStatus === 'working') return 'working';
        return isPlaceholderSpec(nextSpec) ? 'none' : 'ready';
      });
      if (!isPlaceholderSpec(nextSpec)) setSetupStep('');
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
        designDirections: nextDirections,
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
        connections: nextConnections,
        constraints: nextConstraints,
        model: nextModel,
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
      connections,
      constraints,
      model,
      customBlocks,
      designDirections,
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

  useEffect(() => {
    applyContractRef.current = applyContract;
  }, [applyContract]);

  // Side-by-side sync: on connect, the workspace blueprint wins if it differs from the studio's local copy.
  useEffect(() => {
    setWorkspaceSynced(false);
    if (!orchestrator) {
      setWorkspaceSynced(true);
      return undefined;
    }
    let alive = true;
    const baseFingerprint = contractFingerprint(buildContract());
    void fetchContract(projectId).then((contract) => {
      if (!alive) return;
      if (contract && contractFingerprint(contract) !== baseFingerprint) {
        // Only adopt the workspace contract if the developer has not edited the studio blueprint while the fetch was in flight.
        if (contractFingerprint(buildContractRef.current()) === baseFingerprint) {
          applyContractRef.current(contract, 'Synced from workspace');
        }
      }
      setWorkspaceSynced(true);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orchestrator, projectId]);

  // Debounced blueprint write to the workspace so an external MCP harness always sees the latest blocks/design.
  // While the AI is setting up a new project, do not overwrite the workspace contract with the placeholder.
  useEffect(() => {
    if (!orchestrator || !workspaceSynced || setupStatus !== 'ready') return undefined;
    const timer = window.setTimeout(() => {
      void pushContract(projectId, buildContract());
    }, 600);
    return () => window.clearTimeout(timer);
  }, [orchestrator, projectId, workspaceSynced, setupStatus, buildContract]);

  const handleOrchestratorEvent = useCallback(
    (event: OrchestratorEvent) => {
      if (event.kind === 'input') return;
      if (event.kind === 'metrics') {
        if (event.metrics) {
          setCoopMetrics(event.metrics);
          if (event.metrics.mode === 'build' || event.metrics.mode === 'plan') setCoopMode(event.metrics.mode);
        }
        return;
      }
      if (setupStatusRef.current === 'working') {
        if (event.kind === 'thinking' || event.kind === 'info' || event.kind === 'output') {
          const line = String(event.text ?? '').split('\n')[0].trim();
          if (line) setSetupStep(line.length > 140 ? `${line.slice(0, 137)}…` : line);
        } else if (event.kind === 'error') {
          setSetupStatus('error');
          setSetupStep(String(event.text ?? 'Setup failed'));
        } else if (event.kind === 'success') {
          void fetchContract(projectId).then((contract) => {
            const app = (contract as { app?: AppSpec } | null)?.app;
            if (contract && app && !isPlaceholderSpec(app)) {
              applyContract(contract, 'AI setup complete');
              setSetupStatus('ready');
              setSetupStep('');
            } else {
              setSetupStatus('error');
              setSetupStep('The AI finished without setting up the project — try again.');
            }
          });
        }
      }
      if (event.kind === 'code') {
        if (event.code) {
          setCodeManifest(event.code);
          if (event.code.status !== 'generating') {
            setCodeBusy(false);
            coopBusyRef.current = false;
            setCoopBusy(false);
          }
          if (event.code.status === 'ready') {
            void fetchCodeState(projectId).then((state) => {
              if (state) {
                setCodeFiles(state.files);
                setCodeChanges(state.changes ?? null);
              }
            });
          }
          if (event.code.status === 'ready' || event.code.status === 'error') {
            pushCoop(event.code.status === 'error' ? 'error' : 'success', event.text);
          }
        }
        return;
      }
      if (event.kind === 'history') {
        if (event.history?.length) mergeWorkspaceHistory(event.history);
        return;
      }
      if (event.kind === 'tests') {
        if (event.tests) applyWorkspaceTests(event.tests);
        pushCoop('info', event.text || 'Test results synced from workspace');
        return;
      }
      if (event.kind === 'contract') {
        if (event.text?.includes('workspace')) pushCoop('info', event.text);
        applyContract(event.contract, event.text || coopLastCommandRef.current || 'Update project');
        return;
      }
      pushCoop(event.kind, event.text);
      if (event.kind === 'success' || event.kind === 'error') {
        coopBusyRef.current = false;
        setCoopBusy(false);
      }
    },
    [applyContract, pushCoop, projectId, mergeWorkspaceHistory, applyWorkspaceTests],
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
      const raw = window.localStorage.getItem(`taraskit:coop:v1:${projectId}`);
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
      setCoopLines([{ id: 'coop-welcome', kind: 'info', text: 'AI Co-op — /plan for read-only analysis, /build to apply, or describe a change.' }]);
    }
    coopBusyRef.current = false;
    setCoopBusy(false);
    setCoopMetrics(null);
  }, [projectId]);

  useEffect(() => {
    setCodeBusy(false);
    setCodeFocus(null);
    setPseudocode({});
    if (!orchestrator) {
      setCodeManifest({ status: 'none', files: [] });
      setCodeFiles([]);
      setCodeChanges(null);
      return undefined;
    }
    let alive = true;
    let retryTimer: number | undefined;
    let attempts = 0;
    const loadCode = () => {
      void fetchCodeState(projectId).then((state) => {
        if (!alive) return;
        if (!state) {
          // Transient failures (restarting orchestrator, blocked request) retry briefly.
          attempts += 1;
          if (attempts <= 3) retryTimer = window.setTimeout(loadCode, 2500);
          return;
        }
        setCodeManifest(state.manifest);
        setCodeFiles(state.files);
        setCodeChanges(state.changes ?? null);
        if (state.manifest.status === 'generating') setCodeBusy(true);
      });
    };
    loadCode();
    void fetchPseudocode(projectId).then((map) => {
      if (alive && map) setPseudocode(map);
    });
    return () => {
      alive = false;
      if (retryTimer) window.clearTimeout(retryTimer);
    };
  }, [orchestrator, projectId]);

  // Local generated-app runner state + app health strip (polled while the orchestrator is connected).
  useEffect(() => {
    setAppHealth(null);
    if (!orchestrator) {
      setRunner(EMPTY_RUNNER);
      return undefined;
    }
    let alive = true;
    const load = () => {
      void fetchRunnerState(projectId).then((state) => {
        if (alive && state) setRunner(state);
      });
      void fetchAppHealth(projectId).then((health) => {
        if (alive && health) setAppHealth(health);
      });
    };
    load();
    const timer = window.setInterval(load, 2000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [orchestrator, projectId]);

  // Workers deploy/share state for this project.
  useEffect(() => {
    setDeployState(EMPTY_DEPLOY);
    if (!orchestrator) return undefined;
    let alive = true;
    void fetchDeployState(projectId).then((state) => {
      if (alive && state) setDeployState(state);
    });
    return () => {
      alive = false;
    };
  }, [orchestrator, projectId]);

  useEffect(() => {
    setPreviewMode('blueprint');
    setLiveReloadKey(0);
    setAppTestRun(null);
    setAppTestsBusy(false);
    if (!orchestrator) return undefined;
    let alive = true;
    void fetchAppTestRun(projectId).then((run) => {
      if (alive) setAppTestRun(run);
    });
    return () => {
      alive = false;
    };
  }, [orchestrator, projectId]);

  useEffect(() => {
    if (!orchestrator) {
      setModelChoices([]);
      setModelCurrent(null);
      setModelPickerOpen(false);
      return undefined;
    }
    let alive = true;
    void fetchModels(projectId).then((result) => {
      if (!alive || !result) return;
      setModelChoices(result.models);
      setModelCurrent(result.current);
    });
    return () => {
      alive = false;
    };
  }, [orchestrator, projectId]);

  useEffect(() => {
    if (!orchestrator) return undefined;
    let alive = true;
    void fetchProjectSession(projectId).then((session) => {
      if (!alive || !session) return;
      if (session.metrics) setCoopMetrics(session.metrics);
      if (session.mode === 'build' || session.mode === 'plan') setCoopMode(session.mode);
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
      if (setupStatusRef.current === 'working' && !session.busy) {
        void fetchContract(projectId).then((contract) => {
          if (!alive) return;
          const app = (contract as { app?: AppSpec } | null)?.app;
          if (contract && app && !isPlaceholderSpec(app)) {
            applyContractRef.current(contract, 'AI setup complete');
            setSetupStatus('ready');
            setSetupStep('');
          } else {
            setSetupStatus('error');
            setSetupStep('Setup did not finish — retry to let the AI set up this project.');
          }
        });
      }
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
      window.localStorage.setItem(`taraskit:coop:v1:${projectId}`, JSON.stringify(coopLines.slice(-120)));
    } catch {
      // storage is best-effort
    }
  }, [coopLines, projectId]);

  // Build / plan mode is per project, restored on project switch and persisted locally.
  useEffect(() => {
    if (coopModeProjectRef.current === projectId) return;
    coopModeProjectRef.current = projectId;
    coopModeSkipPersistRef.current = true;
    setCoopMode(loadCoopMode(projectId));
  }, [projectId]);

  useEffect(() => {
    if (coopModeSkipPersistRef.current) {
      coopModeSkipPersistRef.current = false;
      return;
    }
    try {
      window.localStorage.setItem(coopModeKey(projectId), coopMode);
    } catch {
      // storage is best-effort
    }
  }, [coopMode, projectId]);

  // Committing the brief: when OpenCode is online, the AI builds the first version from
  // scratch (brief only → real graph/UI/tests); offline, the local scripted engine does it.
  const handleBriefCommit = useCallback(
    (overrides?: { idea?: string; problem?: string; audience?: string }) => {
      const trimmedIdea = (overrides?.idea ?? idea).trim();
      const nextProblem = overrides?.problem ?? problem;
      const nextAudience = overrides?.audience ?? audience;
      if (!trimmedIdea) {
        showToast('Describe what you want to build first');
        return;
      }
      if (isGenerating || setupStatus === 'working') return;
      const resolvedName = spec.title.trim() || projectId;

      const runLocalBriefCommit = () => {
        clearGenerateTimer();
        setIsGenerating(true);
        setSetupStatus('working');
        setSetupStep('Reading the brief and drafting your app…');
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
          setSetupStep('Setting up the program graph, UI and tests…');

          const option = next.options[0];
          const nextOptional = withManualBoosters(autoOptional(option.spec, sliders), option.boosters);
          const nextDocs = withDoc(baseDocs, createDecisionDoc(option));
          const inferred = inferSystem(trimmedIdea, nextProblem, nextAudience, option.spec);
          const nextCustom = inferred?.blocks ?? [];
          const nextConnections = inferred?.connections ?? [];
          const nextConstraints = inferred?.constraints ?? [];
          const namedSpec = { ...option.spec, title: resolvedName };
          setSelectedOptionId(option.id);
          setCompiledIdea(next.idea);
          setSpec(namedSpec);
          setDesignId('workbench');
          setDesignDirections([]);
          setDocs(nextDocs);
          setOptional(nextOptional);
          setDismissed(new Set());
          setRemovedCore([]);
          setCustomBlocks(nextCustom);
          setConnections(nextConnections);
          setConstraints(nextConstraints);
          setCommittedSliders({ ...sliders });
          setRevision((value) => value + 1);
          setCompiledAt(Date.now());
          setIsTuning(false);
          setSelectedBlock(null);
          setTab('preview');
          setTests([]);
          setModel(emptyModel());
          setSetupStatus('ready');
          setSetupStep('');
          commit(
            `Brief committed · compiled “${option.title}”${inferred ? ' · system inferred' : ''}`,
            buildSnapshot({
              idea: trimmedIdea,
              problem: nextProblem,
              audience: nextAudience,
              briefCommitted: true,
              setupStatus: 'ready',
              selectedOptionId: option.id,
              compiledIdea: next.idea,
              spec: namedSpec,
              designId: 'workbench',
              designDirections: [],
              optional: nextOptional,
              dismissed: [],
              removedCore: [],
              customBlocks: nextCustom,
              connections: nextConnections,
              constraints: nextConstraints,
              sliders,
              docs: nextDocs,
              tests: [],
              model: emptyModel(),
              revision: revision + 1,
            }),
            previous,
          );
          showToast(
            inferred
              ? `Brief committed · compiled “${option.title}” · inferred ${inferred.blocks.length}-block system`
              : `Brief committed · compiled “${option.title}”`,
          );
        }, 1100);
      };

      if (orchestrator && orchestrator.mode === 'opencode') {
        clearGenerateTimer();
        setIsGenerating(false);
        setSetupStatus('working');
        setSetupStep('Analyzing the brief…');
        setIsTuning(false);
        setSelectedBlock(null);
        setProjectModal(null);
        setBriefCommitted(true);
        setSelectedOptionId('coop');
        setCoopOpen(true);
        setTests([]);
        setModel(emptyModel());
        const previous = buildSnapshot();
        const nextDocs = withDoc(
          docs,
          createCoopDoc('Brief confirmed', 'Brief confirmed — the AI Co-op agent is setting up this project.'),
        );
        setDocs(nextDocs);
        setDesignDirections([]);
        setDesignId('workbench');
        commit(
          'Brief committed · AI setup started',
          buildSnapshot({
            idea: trimmedIdea,
            problem: nextProblem,
            audience: nextAudience,
            briefCommitted: true,
            setupStatus: 'working',
            selectedOptionId: 'coop',
            designId: 'workbench',
            designDirections: [],
            docs: nextDocs,
            tests: [],
            model: emptyModel(),
          }),
          previous,
        );
        const command =
          `The app name is "${resolvedName}" — keep app.title exactly that. The brief is confirmed. Set up this project from scratch for this brief: replace the draft placeholder app (remove the draft tag) by filling the AppSpec from the brief and context, derive the block graph from the closure rule, validate and compile. If the brief describes a multi-part system (frontend, backend, database, shared package, multi-tenant, jobs), author system blocks with runtime/hosting/owns/rules/contracts, connections and constraints (add_block, connect_blocks, add_constraint). Then run the design pass: read the design hints, inspiration links, reference images and reference cues in the contract, follow the taraskit-designer methodology (or delegate to taraskit-designer), and write four completely different design directions with set_design_directions. Each direction MUST include a project-specific prototype blueprint (summary, primaryKind, interaction steps, sections) that models the real UI for this brief — e.g. a playable board for a game, a calculator for a tool, an editor for writing, not a generic catalogue+form. Finally write the project’s tests with set_tests: 4–10 concrete test cases specific to this brief and model (entities/fields, key flows, role rules, validation, jobs/integrations) with clear expectations and targets — no generic boilerplate; every project is unique. Tests start empty and are part of the blueprint. Keep app/ code aligned in place — never delete it or rebuild from scratch.`;
        coopLastCommandRef.current = command;
        coopBusyRef.current = true;
        setCoopBusy(true);
        pushCoop('input', command);
        const baseContract = buildContract();
        const contract = {
          ...baseContract,
          brief: {
            name: resolvedName,
            idea: trimmedIdea,
            problem: nextProblem,
            audience: nextAudience,
            directionCount: optionCount,
          },
          app: { ...baseContract.app, title: resolvedName },
          blocks: {
            ...baseContract.blocks,
            custom: [],
            overrides: {},
            enabled: {},
            removed: [],
            connections: [],
            constraints: [],
          },
          tests: { cases: [], runMode: testRunMode },
          design: {
            designId: 'workbench',
            hints,
            directions: [],
            references: buildReferenceCues(hints, imageCues, siteReferences),
          },
        };
        void (async () => {
          const pushed = await pushContract(projectId, contract);
          if (!pushed) {
            pushCoop('error', 'Orchestrator unreachable — compiling locally with the scripted engine.');
            coopBusyRef.current = false;
            setCoopBusy(false);
            runLocalBriefCommit();
            return;
          }
          // Brief setup writes the blueprint, so it always runs in build mode.
          setCoopMode('build');
          void setProjectMode(projectId, 'build');
          const result = await sendCoopCommand(
            projectId,
            command,
            `Brief: ${trimmedIdea}${nextProblem ? ` · Problem: ${nextProblem}` : ''}${nextAudience ? ` · Audience: ${nextAudience}` : ''}`,
            'build',
          );
          if (!result.ok) {
            const message = result.error || 'Orchestrator unreachable — compiling locally with the scripted engine.';
            pushCoop('error', message);
            coopBusyRef.current = false;
            setCoopBusy(false);
            if (result.error) {
              setSetupStatus('error');
              setSetupStep(result.error);
            } else {
              runLocalBriefCommit();
            }
          }
        })();
        return;
      }

      runLocalBriefCommit();
    },
    [
      idea,
      problem,
      audience,
      optionCount,
      isGenerating,
      setupStatus,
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
      hints,
      imageCues,
      siteReferences,
      testRunMode,
    ],
  );

  const retrySetup = useCallback(() => {
    setSetupStatus('none');
    setSetupStep('');
    handleBriefCommit();
  }, [handleBriefCommit]);

  const handleRunnerAction = useCallback(
    async (action: RunnerAction) => {
      if (!orchestrator) {
        showToast('Start the orchestrator to run the generated app');
        return;
      }
      setRunnerBusy(true);
      if (action === 'start' || action === 'restart') {
        setRunner((previous) => ({ ...previous, status: 'starting', error: undefined }));
      }
      const next = await controlRunner(projectId, action);
      setRunnerBusy(false);
      if (next) {
        setRunner(next);
        if (next.status === 'error' && next.error) showToast(next.error);
        if (next.status === 'running') setLiveReloadKey((value) => value + 1);
      } else {
        showToast('Runner request failed — is the orchestrator online?');
      }
    },
    [orchestrator, projectId, showToast],
  );


  const handleDeploy = useCallback(async () => {
    if (!orchestrator) {
      showToast('Start the orchestrator to share the generated app');
      return;
    }
    setDeployBusy(true);
    setDeployState((previous) => ({ ...previous, status: 'deploying', error: undefined }));
    const state = await deployProject(projectId);
    setDeployBusy(false);
    if (!state) {
      setDeployState({ status: 'error', error: 'Deploy failed — no response from the orchestrator.' });
      showToast('Deploy failed — no response from the orchestrator');
      return;
    }
    setDeployState(state);
    if (state.status === 'ready' && state.url) {
      showToast(`Shared at ${state.url}`);
    } else {
      showToast(state.error || 'Deploy failed');
    }
  }, [orchestrator, projectId, showToast]);

  const handleUndeploy = useCallback(async () => {
    if (!orchestrator) return;
    setDeployBusy(true);
    const state = await deleteDeployment(projectId);
    setDeployBusy(false);
    if (state) {
      setDeployState(state);
      if (state.status !== 'error') showToast('Removed the shared deployment');
      else showToast(state.error || 'Could not remove the deployment');
    }
  }, [orchestrator, projectId, showToast]);

  const handleRunAppTests = useCallback(async () => {
    if (!orchestrator) {
      showToast('Start the orchestrator to run the generated app tests');
      return;
    }
    setAppTestsBusy(true);
    const run = await runAppTests(projectId);
    setAppTestsBusy(false);
    if (run) {
      setAppTestRun(run);
      if (run.error && !run.results.length) showToast(run.error);
      else if (run.failed > 0) showToast(`${run.failed} app test${run.failed === 1 ? '' : 's'} failed`);
      else showToast(`App tests: ${run.passed} passed`);
    } else {
      showToast('Could not run app tests — is the orchestrator online?');
    }
  }, [orchestrator, projectId, showToast]);

  const handleAcceptCodeDrift = useCallback(async () => {
    if (!orchestrator) {
      showToast('Start the orchestrator to accept code drift');
      return;
    }
    setCodeDriftBusy(true);
    const result = await acceptCodeDrift(projectId);
    setCodeDriftBusy(false);
    if (result.ok && result.manifest) {
      setCodeManifest(result.manifest);
      showToast('Code drift accepted as the new aligned baseline');
    } else {
      showToast(result.error || 'Could not accept code drift — is the orchestrator online?');
    }
  }, [orchestrator, projectId, showToast]);

  /** Whole-project code scaffold — triggered by the `/code` Co-op command or a chat request. */
  const startCodegen = useCallback(
    (instruction?: string) => {
      if (!orchestrator) {
        pushCoop('error', 'Updating app code needs the orchestrator (OpenCode). Start it with: cd orchestrator && npm run dev');
        coopBusyRef.current = false;
        setCoopBusy(false);
        return;
      }
      if (codeBusy || codeManifest.status === 'generating') {
        pushCoop('info', 'App code is already being updated.');
        coopBusyRef.current = false;
        setCoopBusy(false);
        return;
      }
      setCodeBusy(true);
      setCoopOpen(true);
      const contract = buildContract();
      void (async () => {
        const pushed = await pushContract(projectId, contract);
        if (!pushed) {
          setCodeBusy(false);
          coopBusyRef.current = false;
          setCoopBusy(false);
          pushCoop('error', 'Could not start app code update — is the orchestrator online?');
          return;
        }
        const result = await generateAppCode(projectId, contract, instruction);
        if (!result.ok) {
          setCodeBusy(false);
          coopBusyRef.current = false;
          setCoopBusy(false);
          pushCoop('error', result.error || 'Could not start app code update — is the orchestrator online?');
        }
      })();
    },
    [orchestrator, codeBusy, codeManifest, pushCoop, buildContract, projectId],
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

      // `/plan` and `/build` switch the Co-op between read-only plan mode and build mode.
      if (verb === 'plan' || verb === 'build') {
        const nextMode: CoopMode = verb === 'plan' ? 'plan' : 'build';
        setCoopMode(nextMode);
        pushCoop(
          'info',
          nextMode === 'plan'
            ? 'Plan mode — read-only analysis and proposals. Nothing is changed; /build to apply.'
            : 'Build mode — changes apply to the blueprint and app code.',
        );
        if (orchestrator) void setProjectMode(projectId, nextMode);
        finishLocal();
        return;
      }

      // `/code` aligns the existing app with the blueprint IN PLACE (never from scratch).
      if (verb === 'code' || verb === 'scaffold') {
        if (coopMode === 'plan') {
          pushCoop('error', 'Plan mode is read-only — /code is blocked. Switch to /build to update app code.');
          finishLocal();
          return;
        }
        if (!orchestrator) {
          pushCoop('info', 'Updating app code needs the orchestrator (OpenCode). Start it with: cd orchestrator && npm run dev');
          finishLocal();
          return;
        }
        const note = (slash?.[2] ?? '').trim();
        pushCoop('info', 'Updating the app code in place — existing files are kept, only what changed is edited…');
        startCodegen(note || undefined);
        return;
      }

      // Chat request to scaffold/update the app code — same whole-project path, not per block.
      const wantsCodegen =
        !slash &&
        (/\bscaffold\b/i.test(input) ||
          /\b(generate|build|create|update|rebuild|regenerate)\b.*\b(code|app files|project files)\b/i.test(input));
      if (wantsCodegen && coopMode === 'plan') {
        pushCoop('error', 'Plan mode is read-only — code updates are blocked. Switch to /build to apply changes.');
        finishLocal();
        return;
      }
      if (wantsCodegen && orchestrator) {
        pushCoop('info', 'Updating the app code in place — existing files are kept, only what changed is edited…');
        startCodegen(input);
        return;
      }

      // Mutating slash commands are blocked while the Co-op is in plan mode.
      if (verb && isMutatingVerb(verb) && coopMode === 'plan') {
        pushCoop('error', `Plan mode is read-only — /${verb} is blocked. Switch to /build to apply changes.`);
        finishLocal();
        return;
      }

      // `/models` with no argument opens a searchable model picker instead of dumping the list.
      if (verb === 'models' && !slash?.[2]?.trim() && orchestrator) {
        void (async () => {
          let result = modelChoices.length ? { models: modelChoices, current: modelCurrent } : null;
          if (!result) {
            const fetched = await fetchModels(projectId);
            if (fetched) {
              setModelChoices(fetched.models);
              setModelCurrent(fetched.current);
              result = { models: fetched.models, current: fetched.current };
            }
          }
          if (result?.models.length) {
            setModelPickerOpen(true);
          } else {
            pushCoop('info', 'No models returned by OpenCode — check that the opencode CLI is available.');
          }
          finishLocal();
        })();
        return;
      }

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
        anchor.download = `taraskit-coop-${spec.title.replace(/\s+/g, '-').toLowerCase() || 'session'}.md`;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        pushCoop('success', 'Exported the Co-op transcript.');
        finishLocal();
        return;
      }

      const localVerbs = ['add', 'move', 'role', 'port', 'unport', 'remove', 'connect', 'constraint', 'config', 'tune', 'runtime', 'system', 'blocks', 'validate', 'context', 'commit'];
      const isLocalTarasKit = localVerbs.includes(verb);
      const opencodeOnly = ['models', 'mo', 'agents', 'status', 'new', 'sessions', 'resume', 'continue', 'compact', 'summarize', 'mcps', 'skills', 'init', 'btw'];
      if (orchestrator && !isLocalTarasKit) {
        coopLastCommandRef.current = input;
        try {
          const pushed = await pushContract(projectId, buildContract());
          if (pushed) {
            const result = await sendCoopCommand(
              projectId,
              input,
              `Project: ${spec.title} · brief: ${idea}${problem ? ` · problem: ${problem}` : ''}${audience ? ` · audience: ${audience}` : ''}`,
              coopMode,
            );
            if (result.ok) return;
            if (result.error) {
              pushCoop('error', result.error);
              finishLocal();
              return;
            }
          }
        } catch {
          // fall through to the local scripted engine
        }
        pushCoop('error', 'Orchestrator unreachable — using the local scripted engine.');
      } else if (verb && !isLocalTarasKit && opencodeOnly.includes(verb)) {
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
            const errors = validateProject(program, customBlocks, config);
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
          case 'mode': {
            setCoopMode(command.mode);
            pushCoop(
              'info',
              command.mode === 'plan'
                ? 'Plan mode — read-only analysis and proposals. Nothing is changed; /build to apply.'
                : 'Build mode — changes apply to the blueprint and app code.',
            );
            if (orchestrator) void setProjectMode(projectId, command.mode);
            break;
          }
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
              ...(command.runtime ? { runtime: command.runtime } : {}),
              ...(command.hosting ? { hosting: command.hosting } : {}),
              ...(command.runtime || command.hosting ? { runtimeSource: 'developer' as const } : {}),
              ...(command.owns?.length ? { owns: command.owns } : {}),
              ...(command.rules?.length ? { rules: command.rules } : {}),
              ...(command.parent ? { parent: command.parent } : {}),
              ...(command.appliesTo?.length ? { appliesTo: command.appliesTo } : {}),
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
              connections,
              constraints,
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
              connections,
              constraints,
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
          case 'connect': {
            await thinkCoop(['reading block connections…', 'validating endpoints…']);
            const resolveEndpoint = (raw: string): string | null => {
              const [root, ...rest] = raw.split('.');
              const block = findBlock(program, root ?? '');
              if (!block) return null;
              const port = rest.join('.');
              return port ? `${block.id}.${port}` : block.id;
            };
            const from = resolveEndpoint(command.from);
            const to = resolveEndpoint(command.to);
            if (!from || !to) {
              pushCoop('error', `No block matches “${!from ? command.from : command.to}”. Try /blocks`);
              break;
            }
            const fromRoot = from.split('.')[0];
            const toRoot = to.split('.')[0];
            if (fromRoot === toRoot) {
              pushCoop('error', 'A block cannot connect to itself');
              break;
            }
            const connection: BlockConnection = { from, to, ...(command.protocol ? { protocol: command.protocol } : {}) };
            const nextConnections = [
              ...connections.filter((entry) => !(entry.from === connection.from && entry.to === connection.to)),
              connection,
            ];
            setConnections(nextConnections);
            setRevision((value) => value + 1);
            setCompiledAt(Date.now());
            commitBlockChange(`AI Co-op: connect ${from} → ${to}`, {
              connections: nextConnections,
              revision: revision + 1,
            });
            pushCoop('success', `Connected ${from} → ${to}${command.protocol ? ` (${command.protocol})` : ''}`);
            break;
          }
          case 'constraint': {
            await thinkCoop(['reading system constraints…', 'updating the contract…']);
            if (constraints.includes(command.text)) {
              pushCoop('info', 'That constraint is already in the contract.');
              break;
            }
            const nextConstraints = [...constraints, command.text];
            setConstraints(nextConstraints);
            setRevision((value) => value + 1);
            setCompiledAt(Date.now());
            commitBlockChange(`AI Co-op: constraint “${command.text.slice(0, 48)}”`, {
              constraints: nextConstraints,
              revision: revision + 1,
            });
            pushCoop('success', `Added constraint: ${command.text}`);
            break;
          }
          case 'config': {
            const findConfigItem = (target: string) => {
              const t = target.trim().toLowerCase();
              return (
                config.find((entry) => entry.key.toLowerCase() === t || entry.id.toLowerCase() === t) ??
                config.find((entry) => entry.key.toLowerCase().includes(t))
              );
            };
            if (command.action === 'list') {
              const lines = config.map((entry) => {
                const origin = entry.origin === 'custom' ? 'custom' : entry.edited ? 'edited' : 'AI';
                return `${entry.key}  ${entry.provider} · ${entry.env} · ${origin}${entry.note ? ` — ${entry.note}` : ''}`;
              });
              if (lines.length) pushCoopLines('output', lines.join('\n'));
              else pushCoop('output', 'No config keys yet — /config add KEY to add one.');
              break;
            }
            if (coopMode === 'plan') {
              pushCoop(
                'error',
                `Plan mode is read-only — /config ${command.action} is blocked. Switch to /build to apply changes.`,
              );
              break;
            }
            if (command.action === 'add') {
              await thinkCoop(['reading blocks + tuning for config keys…', `validating ${command.key} against config rules…`]);
              if (config.some((entry) => entry.key.toUpperCase() === command.key.toUpperCase())) {
                pushCoop('info', `${command.key} is already in config — use /config set ${command.key} … to change it.`);
                break;
              }
              addConfigItem({
                key: command.key,
                provider: command.provider,
                env: command.env,
                note: command.note,
              });
              pushCoop('success', `Added config key ${command.key} · ${command.provider} (${command.env})`);
              break;
            }
            if (command.action === 'set') {
              const entry = findConfigItem(command.target);
              if (!entry) {
                pushCoop('error', `No config key matches “${command.target}”. Try /config`);
                break;
              }
              if (
                command.patch.key &&
                config.some((other) => other.id !== entry.id && other.key.toUpperCase() === command.patch.key!.toUpperCase())
              ) {
                pushCoop('error', `${command.patch.key} already exists in config.`);
                break;
              }
              await thinkCoop(['reading config item…', 'updating config + docs…']);
              updateConfigItem(entry.id, { ...command.patch, edited: true });
              pushCoop('success', `Updated config key ${command.patch.key ?? entry.key}`);
              break;
            }
            const entry = findConfigItem(command.target);
            if (!entry) {
              pushCoop('error', `No config key matches “${command.target}”. Try /config`);
              break;
            }
            await thinkCoop(['removing config key…', 'updating docs…']);
            removeConfigItem(entry.id);
            pushCoop('success', `Removed config key ${entry.key}`);
            break;
          }
          case 'tune': {
            const bar = SLIDERS.find((def) => def.key === command.bar);
            await thinkCoop(['reading tuning bars…', `retuning ${command.bar} to ${command.value}…`]);
            handleSliderChange(command.bar, command.value);
            pushCoop('success', `${bar?.label ?? command.bar} bar → ${command.value} · blocks, code and runbook retune`);
            break;
          }
          case 'runtime': {
            const block = findBlock(program, command.target);
            if (!block) {
              pushCoop('error', `No block matches “${command.target}”. Try /blocks`);
              break;
            }
            await thinkCoop(['reading runtime + hosting…', 'updating config + strategy…']);
            updateBlockRuntime(block.id, {
              ...(command.runtime ? { runtime: command.runtime } : {}),
              ...(command.hosting ? { hosting: command.hosting } : {}),
            });
            pushCoop('success', `Runtime for ${block.name}: ${[command.runtime, command.hosting].filter(Boolean).join(' · ')}`);
            break;
          }
          case 'system': {
            await thinkCoop(['reading the brief + context…', 'inferring system blocks…']);
            const inferred = inferSystem(idea, problem, audience, spec);
            if (!inferred) {
              pushCoop('info', 'The brief does not describe a multi-part system yet — add backend/frontend/database details to the brief.');
              break;
            }
            const nextCustom = [...customBlocks.filter((entry) => !isSystemBlock(entry)), ...inferred.blocks];
            const nextConnections = inferred.connections;
            const nextConstraints = inferred.constraints;
            setCustomBlocks(nextCustom);
            setConnections(nextConnections);
            setConstraints(nextConstraints);
            setRevision((value) => value + 1);
            setCompiledAt(Date.now());
            setSelectedBlock('backend');
            commitBlockChange('AI Co-op: infer system blocks from brief', {
              customBlocks: nextCustom,
              connections: nextConnections,
              constraints: nextConstraints,
              revision: revision + 1,
            });
            pushCoop('success', `Inferred system · ${inferred.blocks.length} blocks · ${inferred.connections.length} connections`);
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
            if (coopMode === 'plan') {
              pushCoop('info', 'Plan mode — proposal only; nothing changed. Switch to /build to apply.');
              break;
            }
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
      addConfigItem,
      updateConfigItem,
      removeConfigItem,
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
      coopMode,
      spec.title,
      modelChoices,
      modelCurrent,
      startCodegen,
    ],
  );

  const handleCopyMcpConfig = useCallback(() => {
    void (async () => {
      if (!orchestrator) {
        showToast('Start the orchestrator to get the MCP config');
        return;
      }
      const info = await fetchMcpConfig(projectId);
      if (!info) {
        showToast('Could not read the MCP config');
        return;
      }
      const snippet = JSON.stringify(info.config, null, 2);
      try {
        await navigator.clipboard.writeText(snippet);
        showToast(`Copied MCP config · workspace ${info.workspaceDir}`);
      } catch {
        showToast(`MCP config is in ${info.mcpConfigPath}`);
      }
    })();
  }, [orchestrator, projectId, showToast]);

  const handleSelectModel = useCallback(
    (model: string) => {
      setModelPickerOpen(false);
      setModelCurrent(model);
      void runCoopCommand(`/models ${model}`);
    },
    [runCoopCommand],
  );

  const handleRegenerateDesigns = useCallback(() => {
    if (orchestrator) {
      void runCoopCommand(
        'Design pass: read the brief, app spec, design hints, inspiration links, reference images and reference cues in the contract. Follow the taraskit-designer methodology and generate four completely different design directions — distinct concept, layout, palette, typography, radius and density, no two sharing one look. Every direction MUST include a project-specific prototype blueprint (summary, primaryKind, interaction steps, sections) that models the real UI for this project — e.g. a playable board for a game, a calculator for a tool, an editor for writing, not a generic catalogue+form. Write them with set_design_directions, then validate.',
      );
      return;
    }
    const previous = buildSnapshot();
    const nextId = DESIGN_IDS.includes(designId) ? designId : DESIGN_IDS[0];
    setDesignDirections([]);
    setDesignId(nextId);
    commit(
      'Regenerate design directions',
      buildSnapshot({ designDirections: [], designId: nextId }),
      previous,
    );
    showToast('Rebuilt design directions from hints and references');
  }, [orchestrator, runCoopCommand, buildSnapshot, commit, showToast]);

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

  const deckTools: PaletteTool[] = [
    { id: 'preview', label: 'Preview', icon: 'play', shortcut: 'P' },
    { id: 'designs', label: 'Designs', icon: 'palette', shortcut: 'D' },
    { id: 'tests', label: 'Tests', icon: 'target', shortcut: 'T' },
    { id: 'code', label: 'Code', icon: 'code', shortcut: 'C' },
    { id: 'docs', label: 'Docs', icon: 'book' },
    { id: 'history', label: 'History', icon: 'history', shortcut: 'H' },
    { id: 'plan', label: 'Production plan', icon: 'layers' },
    { id: 'brief', label: 'Project Brief', icon: 'compass', shortcut: 'B' },
    { id: 'config', label: 'Config', icon: 'sliders' },
  ];

  const openTool = useCallback(
    (toolId: string) => {
      setDeckCollapsed(false);
      setLayout((previous) => (previous.stageCollapsed ? { ...previous, stageCollapsed: false } : previous));
      if (toolId === 'preview' || toolId === 'designs') {
        setProjectModal(null);
        setTab(toolId);
        return;
      }
      if (toolId === 'tests') setProjectModal('tests');
      else if (toolId === 'code') {
        setCodeFocus(null);
        setProjectModal('editor');
      } else if (toolId === 'docs') setProjectModal('docs');
      else if (toolId === 'history') setProjectModal('history');
      else if (toolId === 'plan') setProjectModal('runbook');
      else if (toolId === 'brief') setProjectModal('brief');
      else if (toolId === 'config') setProjectModal('config');
      else if (toolId === 'projects') setProjectModal('projects');
    },
    [],
  );

  useEffect(() => {
    if (!projectModal) return;
    setDeckCollapsed(false);
    setLayout((previous) => (previous.stageCollapsed ? { ...previous, stageCollapsed: false } : previous));
  }, [projectModal]);

  const activeDeckTool =
    projectModal === 'editor'
      ? 'code'
      : projectModal === 'runbook'
        ? 'plan'
        : projectModal
          ? projectModal
          : tab;

  // Keyboard: ⌘K/Ctrl+K palette, ? shortcuts, Escape dismiss, single keys switch tools.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = target
        ? target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable
        : false;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setCommandOpen((open) => !open);
        return;
      }
      if (event.key === 'Escape') {
        if (commandOpen) {
          setCommandOpen(false);
          return;
        }
        if (guideOpen) {
          setGuideOpen(false);
          return;
        }
        if (shortcutsOpen) {
          setShortcutsOpen(false);
          return;
        }
        if (typing) return;
        if (tuningOpen) {
          setTuningOpen(false);
          return;
        }
        if (projectModal) {
          setProjectModal(null);
          return;
        }
        if (paletteOpen) {
          setPaletteOpen(false);
          return;
        }
        if (selectedBlock) {
          setSelectedBlock(null);
          return;
        }
        return;
      }
      if (typing || commandOpen || shortcutsOpen || guideOpen) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === '?') {
        event.preventDefault();
        setShortcutsOpen(true);
        return;
      }
      const key = event.key.toLowerCase();
      if (key === 'a') {
        event.preventDefault();
        setPaletteOpen((open) => !open);
        return;
      }
      if (key === 'g') {
        event.preventDefault();
        setGuideOpen(true);
        return;
      }
      const map: Record<string, string> = {
        p: 'preview',
        d: 'designs',
        t: 'tests',
        c: 'code',
        h: 'history',
        b: 'brief',
      };
      if (map[key]) {
        event.preventDefault();
        openTool(map[key]);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [commandOpen, shortcutsOpen, guideOpen, projectModal, tuningOpen, paletteOpen, selectedBlock, openTool]);

  const palettePinnedOpen = paletteOpen && layout.palettePinned;
  const splitBase = layout.split ?? 55;
  const paletteWidth = layout.paletteCollapsed ? 56 : 264;
  const studioStyle = {
    ...(layout.split !== null ? { ['--split' as string]: `${layout.split}%` } : {}),
    ...(palettePinnedOpen
      ? {
          ['--split' as string]: `calc(${splitBase}% - ${paletteWidth}px)`,
          ['--palette-w' as string]: `${paletteWidth}px`,
        }
      : {}),
  } as CSSProperties;

  // One prop set for the program graph — used inline and in the full-screen overlay,
  // so the inspector (code status, focus, handlers) behaves identically in both.
  const canvasProps: ProgramCanvasProps = {
    program,
    spec,
    sliders: committedSliders,
    optional,
    present,
    selectedBlock,
    isGenerating,
    isStale,
    collapsed: layout.graphCollapsed,
    focusActive,
    onToggleCollapse: (collapsed) => setLayout((previous) => ({ ...previous, graphCollapsed: collapsed })),
    onToggleFocus: toggleFocus,
    tests,
    testStatusMap: testStatus.map,
    onOpenTest: openTestFromGraph,
    onSelect: (key) => {
      setSelectedBlock(key);
      if (key && !layout.palettePinned) setPaletteOpen(false);
    },
    onAdd: addBlock,
    onRemove: removeBlock,
    onUpdateBlockRuntime: updateBlockRuntime,
    onOpenCode: (blockId) => {
      setGraphFullscreen(false);
      setCodeFocus(blockId ? { blockId, at: Date.now(), view: 'app' } : null);
      setProjectModal('editor');
    },
    onOpenBlueprint: (blockId) => {
      setGraphFullscreen(false);
      setCodeFocus(blockId ? { blockId, at: Date.now(), view: 'blueprint' } : null);
      setProjectModal('editor');
    },
    onOpenBrief: () => {
      setGraphFullscreen(false);
      setProjectModal('brief');
    },
    onToggleFullscreen: () => setGraphFullscreen(true),
    codeStatus,
    codeBlockMap: codeManifest.blockMap,
    setupStatus,
    setupStep,
    onRetrySetup: retrySetup,
  };

  // Pseudocode is generated per file on request only — cached by the orchestrator (workspace),
  // with a deterministic offline heuristic fallback. Code changes never trigger regeneration.
  const handleGeneratePseudocode = useCallback(
    async (file: string, content: string): Promise<PseudocodeEntry | null> => {
      if (orchestrator) {
        const entry = await generatePseudocode(projectId, file, content);
        if (entry) {
          setPseudocode((previous) => ({ ...previous, [file]: entry }));
          return entry;
        }
      }
      const entry: PseudocodeEntry = {
        text: pseudocodeFromCode(file, content),
        sourceHash: hashSource(content),
        generatedAt: Date.now(),
        engine: 'scripted',
      };
      setPseudocode((previous) => ({ ...previous, [file]: entry }));
      return entry;
    },
    [orchestrator, projectId],
  );

  return (
    <div className="app-shell app-shell--3001">
      <Header
        title={spec.title || projectId}
        revision={revision}
        branch={commitBranch}
        testStatus={testStatus.suite}
        codeStatus={codeStatus}
        codeDrift={appHealth?.drift?.files.length ?? 0}
        coopOpen={coopOpen}
        onOpenPalette={() => setCommandOpen(true)}
        projects={projects.map((entry) => ({
          id: entry.id,
          title: entry.title || 'Untitled project',
          active: entry.id === projectId,
          updatedAt: entry.updatedAt,
        }))}
        onToggleCoop={() => setCoopOpen((open) => !open)}
        onOpenProjectModal={(modal) => {
          if (modal === 'editor') setCodeFocus(null);
          setProjectModal(modal);
        }}
        onOpenProject={openProject}
        onNewProject={newProject}
        onExport={handleExport}
        onReset={handleReset}
        onCopyMcpConfig={handleCopyMcpConfig}
      />

      <main className={`studio studio--deck${layout.stageCollapsed ? ' is-stage-collapsed' : ''}${deckCollapsed ? ' is-deck-collapsed' : ''}${palettePinnedOpen ? ' is-palette-pinned' : ''}${palettePinnedOpen && layout.paletteCollapsed ? ' is-palette-collapsed' : ''}`} style={studioStyle}>
        <nav className="block-rail" aria-label="Blocks">
          <button
            type="button"
            className={`rail-btn${paletteOpen ? ' is-active' : ''}`}
            onClick={() => setPaletteOpen((open) => !open)}
            title="Blocks (A)"
            aria-label="Toggle blocks palette"
            aria-pressed={paletteOpen}
          >
            <Icon name="grid" size={16} />
          </button>
          <div className="rail-spacer" />
          <button
            type="button"
            className="rail-btn"
            onClick={() => setGuideOpen(true)}
            title="Studio guide (G)"
            aria-label="Open Studio guide"
          >
            <Icon name="book" size={16} />
          </button>
          <button
            type="button"
            className="rail-btn"
            onClick={() => setShortcutsOpen(true)}
            title="Keyboard shortcuts (?)"
            aria-label="Keyboard shortcuts"
          >
            <Icon name="keyboard" size={16} />
          </button>
        </nav>

        {paletteOpen && (
          <div className={`block-flyout${layout.paletteCollapsed ? ' is-collapsed' : ''}`}>
            <Palette
              present={present}
              collapsed={layout.paletteCollapsed}
              pinned={layout.palettePinned}
              onTogglePin={() => setLayout((previous) => ({ ...previous, palettePinned: !previous.palettePinned }))}
              onToggleCollapse={(collapsed) => setLayout((previous) => ({ ...previous, paletteCollapsed: collapsed }))}
              onAdd={(key) => {
                addBlock(key);
                if (!layout.palettePinned) setPaletteOpen(false);
              }}
            />
          </div>
        )}

        <section className="canvas-col" aria-label="Builder">
          <div className="canvas-main">
            <ProgramCanvas {...canvasProps} />
            {tuningOpen ? (
              <div className="tuning-panel" data-testid="tuning-panel">
                <button
                  type="button"
                  className="tuning-close icon-btn"
                  onClick={() => setTuningOpen(false)}
                  aria-label="Close tuning bench"
                  title="Close tuning bench"
                >
                  <Icon name="x" size={14} />
                </button>
                <TuningBench
                  sliders={sliders}
                  isTuning={isTuning}
                  collapsed={false}
                  onToggleCollapse={(collapsed) => {
                    if (collapsed) setTuningOpen(false);
                  }}
                  onChange={handleSliderChange}
                />
              </div>
            ) : setupStatus === 'ready' && briefCommitted ? (
              <div className="tuning-dock">
                <button
                  type="button"
                  className="tune-pill"
                  onClick={() => setTuningOpen(true)}
                  title="Open the tuning bench"
                  data-testid="tune-pill"
                >
                  <Icon name="sliders" size={14} />
                  Tune <span className="tune-count">8 bars</span>
                </button>
              </div>
            ) : null}
          </div>

          {!coopOpen && (
            <button
              type="button"
              className="coop-bar-collapsed"
              onClick={() => setCoopOpen(true)}
              aria-label="Open AI Co-op"
            >
              <span className="coop-prompt-icon" aria-hidden="true">
                <Icon name="terminal" size={15} />
              </span>
              <span className="coop-bar-placeholder">Ask or /command…</span>
              <span className="coop-bar-meta">
                <span className="dot" aria-hidden="true" />
                {orchestrator ? (orchestrator.mode === 'opencode' ? 'OpenCode' : 'scripted') : 'local'}
                {coopMode === 'plan' ? ' · plan' : ''}
              </span>
              <Icon name="chevron-down" size={15} />
            </button>
          )}

          <CoopTerminal
            open={coopOpen}
            expanded={coopExpanded}
            height={coopHeight}
            busy={coopBusy}
            engine={orchestrator ? orchestrator.mode : 'local'}
            mode={coopMode}
            metrics={coopMetrics}
            lines={coopLines}
            attachments={attachments}
            links={links}
            models={modelChoices}
            modelPickerOpen={modelPickerOpen}
            currentModel={modelCurrent}
            onSelectModel={handleSelectModel}
            onCloseModelPicker={() => setModelPickerOpen(false)}
            onToggleExpanded={() => setCoopExpanded((expanded) => !expanded)}
            onClose={() => {
              setCoopOpen(false);
              setCoopExpanded(false);
            }}
            onClear={() => setCoopLines([])}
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
        </section>

        <ResizeHandle
          orientation="vertical"
          className="resize-handle--split"
          label="Resize canvas and tools"
          valueNow={layout.split ?? 55}
          valueMin={40}
          valueMax={68}
          onStart={beginResize}
          onMove={resizeSplit}
          onEnd={endResize}
          onReset={() => resetLayoutField('split')}
          onKey={(direction, coarse) => handleResizeKey('split', direction, coarse)}
        />

        <aside className={`deck${deckCollapsed ? ' is-collapsed' : ''}`} aria-label="Tools">
          <Stage
            program={program}
            previousProgram={lastCommittedProgram}
            spec={spec}
            sliders={committedSliders}
            selectedOptionId={selectedOptionId}
            selectedBlock={selectedBlock}
            tab={tab}
            onTabChange={setTab}
            onTestsRun={(payload) => {
              void pushTestResults(projectId, payload as WorkspaceTestsPayload);
            }}
            isGenerating={isGenerating}
            isTuning={isTuning}
            setupStatus={setupStatus}
            setupStep={setupStep}
            onRetrySetup={retrySetup}
            runner={runner}
            runnerBusy={runnerBusy}
            appHealth={appHealth}
            onAcceptCodeDrift={() => void handleAcceptCodeDrift()}
            codeDriftBusy={codeDriftBusy}
            deployState={deployState}
            deployBusy={deployBusy}
            onDeploy={() => void handleDeploy()}
            onUndeploy={() => void handleUndeploy()}
            previewMode={previewMode}
            onPreviewModeChange={setPreviewMode}
            onRunnerAction={(action) => void handleRunnerAction(action)}
            liveReloadKey={liveReloadKey}
            onReloadLive={() => setLiveReloadKey((value) => value + 1)}
            orchestratorOnline={Boolean(orchestrator)}
            appTestRun={appTestRun}
            appTestsBusy={appTestsBusy}
            onRunAppTests={() => void handleRunAppTests()}
            misalignment={misalignment}
            onSelectBlock={setSelectedBlock}
            onFocusCodeBlock={(blockId, view) => setCodeFocus({ blockId, at: Date.now(), view: view ?? 'app' })}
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
            imageCues={imageCues}
            siteReferences={siteReferences}
            onRegenerateDesigns={handleRegenerateDesigns}
            codeStatus={codeStatus}
            codeManifest={codeManifest}
            codeFiles={codeFiles}
            pseudocode={pseudocode}
            onGeneratePseudocode={handleGeneratePseudocode}
            focusCodeBlock={codeFocus}
            onOpenFullPage={openFullPage}
            onOpenPreviewFullPage={openPreviewFullPage}
            projectList={projects.map((entry) => ({
              id: entry.id,
              title: entry.title || 'Untitled project',
              active: entry.id === projectId,
              updatedAt: entry.updatedAt,
            }))}
            onOpenProject={openProject}
            onRemoveProject={(id) => void removeProject(id)}
            onOpenWorkspacePath={openWorkspaceByPath}
            brief={{
              name: spec.title,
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
              onNameChange: (value) => setSpec((previous) => ({ ...previous, title: value })),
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
          <nav className="deck-rail" aria-label="Tools">
            {deckTools.map((tool) => {
              const isActive = activeDeckTool === tool.id && !deckCollapsed;
              const badge =
                tool.id === 'tests'
                  ? testStatus.suite
                  : tool.id === 'code'
                    ? codeStatus === 'ready'
                      ? 'ready'
                      : codeStatus === 'stale'
                        ? 'stale'
                        : codeStatus === 'generating'
                          ? 'working'
                          : codeStatus === 'error'
                            ? 'fail'
                            : 'none'
                    : null;
              return (
                <button
                  key={tool.id}
                  type="button"
                  className={`deck-rail-btn${isActive ? ' is-active' : ''}`}
                  onClick={() => {
                    if (activeDeckTool === tool.id && !deckCollapsed) {
                      setDeckCollapsed(true);
                    } else {
                      openTool(tool.id);
                    }
                  }}
                  title={`${tool.label}${tool.shortcut ? ` (${tool.shortcut})` : ''}`}
                  aria-label={tool.label}
                  aria-pressed={isActive}
                >
                  <Icon name={tool.icon} size={16} />
                  {badge ? <span className={`rail-badge rail-badge--${badge}`} aria-hidden="true" /> : null}
                  {tool.shortcut ? <span className="rail-key">{tool.shortcut}</span> : null}
                </button>
              );
            })}
            {deckCollapsed ? (
              <button
                type="button"
                className="deck-rail-btn deck-rail-reopen"
                onClick={() => setDeckCollapsed(false)}
                title="Show tools"
                aria-label="Show tools"
              >
                <Icon name="chevron-left" size={16} />
              </button>
            ) : null}
          </nav>
        </aside>
      </main>

      {graphFullscreen && <GraphFullscreen canvas={canvasProps} onClose={() => setGraphFullscreen(false)} />}

      {fullPage && (
        <DesignFullPage
          spec={spec}
          design={designById(designs, fullPage.designId ?? designId)}
          designs={designs}
          selectedDesignId={designId}
          sliders={committedSliders}
          present={present}
          model={program.model}
          device={fullPage.device}
          onDeviceChange={(device) => setFullPage((previous) => (previous ? { ...previous, device } : previous))}
          onViewDesign={(id) => setFullPage((previous) => (previous ? { ...previous, designId: id } : previous))}
          onSelectDesign={handleSelectDesign}
          onClose={() => setFullPage(null)}
        />
      )}

      <CommandPalette
        open={commandOpen}
        onClose={() => setCommandOpen(false)}
        tools={deckTools}
        onOpenTool={openTool}
        actions={[
          { label: 'Open Project Brief', icon: 'compass', run: () => openTool('brief') },
          { label: 'New project', icon: 'plus', run: newProject },
          { label: 'Toggle AI Co-op', icon: 'terminal', hint: '/', run: () => setCoopOpen((open) => !open) },
          { label: 'Studio guide', icon: 'book', hint: 'G', run: () => setGuideOpen(true) },
          { label: 'Keyboard shortcuts', icon: 'keyboard', hint: '?', run: () => setShortcutsOpen(true) },
          { label: 'Open project…', icon: 'search', run: () => openTool('projects') },
          ...(handleCopyMcpConfig ? [{ label: 'Copy MCP snippet', icon: 'link' as const, run: handleCopyMcpConfig }] : []),
          { label: 'Export .tsr', icon: 'download', run: handleExport },
          { label: 'Commit snapshot', icon: 'history', run: () => handleManualCommit('Manual commit') },
        ]}
        blocks={PALETTE.filter((item) => !present.has(item.key)).map((item) => ({
          key: item.key,
          label: item.label,
          hint: item.group,
        }))}
        onAddBlock={addBlock}
        onAskAI={(query) => {
          setCoopOpen(true);
          void runCoopCommand(query);
        }}
      />

      <ShortcutSheet open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      <StudioGuide open={guideOpen} onClose={() => setGuideOpen(false)} />

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          <span className="toast-dot" aria-hidden="true" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}
