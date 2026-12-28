export type ThemeName = 'clay' | 'moss' | 'butter' | 'ocean' | 'ink';
export type MotifName = 'wheel' | 'leaf' | 'grain' | 'wave' | 'spark' | 'grid';
export type FieldType = 'text' | 'email' | 'select' | 'textarea' | 'number' | 'date' | 'tel';
export type OutputKind = 'confirmation' | 'ticket' | 'receipt' | 'summary';

export interface FieldSpec {
  id: string;
  label: string;
  type: FieldType;
  placeholder?: string;
  required: boolean;
  options?: string[];
}

export interface ItemSpec {
  id: string;
  title: string;
  subtitle: string;
  meta: string;
  detail?: string;
  price?: number;
  badge?: string;
  capacity?: number;
}

export interface AppSpec {
  title: string;
  kicker: string;
  headline: string;
  description: string;
  ctaLabel: string;
  formTitle: string;
  submitLabel: string;
  successTitle: string;
  successBody: string;
  itemsLabel: string;
  items: ItemSpec[];
  fields: FieldSpec[];
  storage: {
    collection: string;
    label: string;
    unit: string;
    seedCount: number;
  };
  processing: {
    verb: string;
    summary: string;
    rules: string[];
    priceFromItem: boolean;
    capacityFromItem: boolean;
    referencePrefix: string;
  };
  io: {
    inbound: string;
    outbound: string;
    outboundDetail: string;
  };
  output: {
    kind: OutputKind;
    label: string;
  };
  theme: ThemeName;
  motif: MotifName;
  tags: string[];
}

/** Known block keys plus developer-authored custom block ids. */
export type BlockKey = string;

export type LaneId = 'interfaces' | 'loop' | 'modifiers';

/** A developer-defined block created through the AI Co-op. */
export interface CustomBlock {
  id: string;
  kind: BlockKind;
  label: string;
  role: string;
  lane?: LaneId;
  audience?: Audience;
  channel?: string;
  ports: BlockPort[];
}

/** Developer overrides for an existing block: functionality, placement, ports. */
export interface BlockOverride {
  role?: string;
  label?: string;
  lane?: LaneId;
  ports?: BlockPort[];
}

/** Audiences the brief can expose an interface to. */
export type InterfaceTarget = 'ui' | 'api' | 'mcp';

/** The four MVP component roles. Input/output are directions on ports, not blocks. */
export type BlockKind = 'interface' | 'processor' | 'store' | 'modifier';

/** Who is on the far side of an external port. */
export type Audience = 'human' | 'program' | 'agent' | 'message';

export type PortDirection = 'in' | 'out';

export type PortBoundary = 'internal' | 'external';

/** Direction lives on the port, never on the block itself. */
export interface BlockPort {
  name: string;
  direction: PortDirection;
  type: string;
  boundary: PortBoundary;
  audience?: Audience;
  channel?: string;
}

export interface BlockDef {
  id: BlockKey;
  kind: BlockKind;
  name: string;
  signature: string;
  role: string;
  tags: string[];
  code: string;
  optional: boolean;
  auto?: boolean;
  audience?: Audience;
  ports: BlockPort[];
  /** Placement override (lane); defaults to the lane for the block's kind. */
  lane?: LaneId;
  /** True for developer-authored blocks. */
  custom?: boolean;
}

export type SliderKey =
  | 'performance'
  | 'speed'
  | 'reliability'
  | 'concurrency'
  | 'cost'
  | 'security'
  | 'observability'
  | 'consistency';

export type Sliders = Record<SliderKey, number>;

export interface OptionalEntry {
  source: 'auto' | 'manual';
}

export type OptionalMap = Partial<Record<BlockKey, OptionalEntry>>;

export interface SloTargets {
  latency: string;
  availability: string;
  throughput: string;
  recovery: string;
}

export interface StrategyDecision {
  key: 'architecture' | 'data' | 'telemetry';
  label: string;
  value: string;
  detail: string;
  reason: string;
}

export interface Strategy {
  name: string;
  summary: string;
  fit: string;
  target: string;
  slos: SloTargets;
  cost: string;
  decisions: StrategyDecision[];
  topology: { label: string; sub: string; accent?: boolean }[];
  stack: { layer: string; choice: string; why: string }[];
  optimizations: string[];
  tradeoffs: string[];
  rollout: { phase: string; title: string; body: string }[];
}

export interface CodeLine {
  text: string;
  blockId?: BlockKey;
}

export interface CompiledProgram {
  blocks: BlockDef[];
  code: string;
  lines: CodeLine[];
  strategy: Strategy;
  target: string;
  revision: number;
  compiledAt: number;
}

export type TestStatus = 'idle' | 'running' | 'pass' | 'fail' | 'skipped';

export interface TestResult {
  id: string;
  label: string;
  status: TestStatus;
  detail: string;
  duration?: number;
}

export type EventKind = 'compile' | 'submit' | 'store' | 'io' | 'test' | 'auth' | 'tune' | 'warn';

export interface StudioEvent {
  id: string;
  time: number;
  kind: EventKind;
  text: string;
}

export type StudioTab = 'preview' | 'designs';

export type ProjectModal = 'brief' | 'config' | 'tests' | 'docs' | 'history' | 'runbook' | 'editor';

export type TestSignal = 'pass' | 'fail' | 'stale';

export type AppDocKind = 'research' | 'decision' | 'strategy' | 'design' | 'config' | 'test' | 'reset';

export interface Attachment {
  id: string;
  name: string;
  type: string;
  size: number;
  /** Data URL for images (kept small) so the UI can preview them. */
  dataUrl?: string;
  /** Extracted text for text-like files (notes, CSV, JSON, markdown). */
  text?: string;
  /** Design references uploaded from the brief's UI design section. */
  role?: 'design';
}

export interface AppDoc {
  id: string;
  kind: AppDocKind;
  title: string;
  time: number;
  /** One-line abstract shown before anything is expanded. */
  summary: string;
  /** Deeper sections ("## heading" blocks) revealed on demand. */
  content: string;
  tags: string[];
}

export interface CommitEntry {
  id: string;
  /** Parent commit id — null for a root. New commits point at the previous head. */
  parent: string | null;
  /** Branch label carried at commit time ("main", custom names via `git branch`). */
  branch: string;
  message: string;
  time: number;
  author: string;
  changes: string[];
  snapshot: ProjectSnapshot;
}

export type ChatTargetKind = 'app' | 'brief' | 'palette' | 'graph' | 'bench' | 'config' | 'test' | 'stage' | 'block';

export interface ChatTarget {
  kind: ChatTargetKind;
  id: string;
  title: string;
  blockKey?: BlockKey;
  tab?: StudioTab;
  project?: ProjectModal;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'ai';
  text: string;
}

export type TestKind = 'contract' | 'validation' | 'unit' | 'integration' | 'e2e';

export type TestTarget = BlockKey | 'program';

export interface TestCase {
  id: string;
  label: string;
  target: TestTarget;
  kind: TestKind;
  expectation: string;
  origin: 'generated' | 'custom';
  enabled: boolean;
}

export type TestRunMode = 'demand' | 'deploy' | 'both';

export type DesignId = 'signature' | 'swiss' | 'midnight' | 'gallery';

export type ConfigEnv = 'production' | 'preview' | 'local';

export interface ConfigItem {
  id: string;
  key: string;
  provider: string;
  env: ConfigEnv;
  note: string;
  origin: 'generated' | 'custom';
  /** True once the developer has edited an AI-proposed item. */
  edited: boolean;
}

export interface DesignHints {
  accent: string | null;
  background: string | null;
  text: string | null;
  surface: string | null;
  inspiration: string[];
}

export interface ResearchOption {
  id: string;
  badge: string;
  title: string;
  angle: string;
  pitch: string;
  highlights: string[];
  spec: AppSpec;
  /** Booster blocks this direction turns on as soon as it is chosen. */
  boosters: BlockKey[];
}

export interface ResearchResult {
  idea: string;
  problem: string;
  audience: string;
  optionCount: number;
  summary: string;
  insights: string[];
  options: ResearchOption[];
}

export interface ProjectSnapshot {
  v: 1;
  /** Stable id of the Tessera project this snapshot belongs to. */
  projectId?: string;
  idea: string;
  problem: string;
  audience: string;
  optionCount: number;
  selectedOptionId: string | null;
  compiledIdea: string;
  spec: AppSpec;
  designId: DesignId;
  hints: DesignHints;
  config: ConfigItem[];
  /** True once the brief has been committed: the brief is locked after that. */
  briefCommitted?: boolean;
  tests: TestCase[];
  testRunMode: TestRunMode;
  docs: AppDoc[];
  attachments: Attachment[];
  sliders: Sliders;
  optional: OptionalMap;
  dismissed: BlockKey[];
  removedCore: BlockKey[];
  revision: number;
  /** Developer-authored blocks and overrides (AI Co-op). */
  customBlocks?: CustomBlock[];
  blockOverrides?: Record<string, BlockOverride>;
  /** Links pasted into the AI Co-op as context. */
  links?: string[];
}
