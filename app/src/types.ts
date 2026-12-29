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

/** A contract a block exposes or consumes (schema, inputs/outputs, behaviour). */
export interface BlockContract {
  name: string;
  input?: string;
  output?: string;
  behavior?: string;
}

/** A developer-defined block created through the AI Co-op (or a system block). */
export interface CustomBlock {
  id: string;
  kind: BlockKind;
  label: string;
  role: string;
  lane?: LaneId;
  audience?: Audience;
  channel?: string;
  ports: BlockPort[];
  /** Framework / runtime (e.g. "React", "Node.js", "PostgreSQL"). */
  runtime?: string;
  /** Where the block runs or is published (e.g. "Cloudflare Pages", "external provider", "npm"). */
  hosting?: string;
  runtimeSource?: 'developer' | 'recommended';
  /** What this block owns — its boundary. */
  owns?: string[];
  /** Rules/constraints this block must respect. */
  rules?: string[];
  /** Parent block id when this block decomposes another block. */
  parent?: BlockKey;
  /** Modifier targets: block ids this modifier applies to. */
  appliesTo?: BlockKey[];
  contracts?: BlockContract[];
}

/** Developer overrides for an existing block: functionality, placement, ports. */
export interface BlockOverride {
  role?: string;
  label?: string;
  lane?: LaneId;
  ports?: BlockPort[];
  runtime?: string;
  hosting?: string;
  runtimeSource?: 'developer' | 'recommended';
  owns?: string[];
  rules?: string[];
}

/** An explicit connection between two blocks (optionally a specific port: "block.port"). */
export interface BlockConnection {
  from: string;
  to: string;
  protocol?: string;
  note?: string;
}

/** Audiences the brief can expose an interface to. */
export type InterfaceTarget = 'ui' | 'api' | 'mcp';

/** Block roles. Input/output are directions on ports, not blocks. */
export type BlockKind = 'interface' | 'processor' | 'store' | 'modifier' | 'dependency';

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
  /** Wire/protocol on this port (REST, SQL, import, event, MCP…). */
  protocol?: string;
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
  /** Resolved framework/runtime (developer choice or strategy recommendation). */
  runtime?: string;
  /** Resolved hosting / deploy target. */
  hosting?: string;
  runtimeSource?: 'developer' | 'recommended';
  /** What the strategy recommends for this block from the tuning bars. */
  recommendedRuntime?: string;
  recommendedHosting?: string;
  owns?: string[];
  rules?: string[];
  parent?: BlockKey;
  appliesTo?: BlockKey[];
  contracts?: BlockContract[];
  /** App Model detail attached to this block (store entities, logic flows, ui views, auth roles, queue jobs). */
  entities?: Entity[];
  flows?: Flow[];
  views?: View[];
  roles?: Role[];
  jobs?: Job[];
  integrations?: Integration[];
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
  /** Explicit system connections between blocks (empty for simple lane-only apps). */
  connections: BlockConnection[];
  /** System-level constraints. */
  constraints: string[];
  /** Resolved App Model (explicit or derived from AppSpec for simple apps). */
  model: AppModel;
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

export type ProjectModal = 'brief' | 'config' | 'tests' | 'docs' | 'history' | 'runbook' | 'editor' | 'projects';

export type TestSignal = 'pass' | 'fail' | 'stale';

/** Project setup lifecycle: brief only → AI/scripted setup working → ready (or error). */
export type SetupStatus = 'none' | 'working' | 'ready' | 'error';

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

export type DesignId = string;

export type DesignLayout = 'split' | 'paper' | 'grid' | 'showcase' | 'poster';
export type DesignRadius = 'soft' | 'sharp' | 'round';
export type DesignDensity = 'airy' | 'compact';

/** One complete design direction: a distinct idea + its visual system. */
export type PrototypePrimaryKind =
  | 'game'
  | 'catalog'
  | 'form'
  | 'calculator'
  | 'editor'
  | 'dashboard'
  | 'chat'
  | 'other';

export type PrototypeSectionKind =
  | 'hero'
  | 'board'
  | 'cards'
  | 'list'
  | 'form'
  | 'stats'
  | 'steps'
  | 'tabs'
  | 'text'
  | 'result';

export interface PrototypeItem {
  label: string;
  value?: string;
  hint?: string;
}

export interface PrototypeSection {
  id: string;
  kind: PrototypeSectionKind;
  title?: string;
  copy?: string;
  /** Free-form variant hint, e.g. tic-tac-toe, quiz, calculator, pricing. */
  variant?: string;
  columns?: number;
  items?: PrototypeItem[];
  /** AppSpec field ids to render in this form section. */
  fieldIds?: string[];
  actionLabel?: string;
}

/** AI-authored, project-specific UI structure rendered as the clickable prototype. */
export interface PrototypeBlueprint {
  summary: string;
  primaryKind: PrototypePrimaryKind;
  /** Short interaction script, e.g. "pick a mode → tap a cell → win or reset". */
  interaction: string[];
  sections: PrototypeSection[];
}

export interface DesignDirection {
  id: string;
  name: string;
  /** The concept behind the direction — what it optimises for and why. */
  essence: string;
  tags: string[];
  layout: DesignLayout;
  radius: DesignRadius;
  display: 'serif' | 'sans';
  density: DesignDensity;
  bg: string;
  card: string;
  ink: string;
  accent: string;
  soft: string;
  muted: string;
  danger: string;
  dark: boolean;
  source?: 'scripted' | 'agent';
  /** Reference that shaped this direction (site name or reference image). */
  cueFrom?: string;
  /** What was borrowed from references (principles, never copies). */
  references?: string[];
  /** Project-specific UI prototype for this direction (agent-authored). */
  prototype?: PrototypeBlueprint;
}

/** Whole-design reading of a reference: feel, type, layout, shape, motion, principles. */
export interface ReferenceProfile {
  feel: string;
  typography: string;
  layout: string;
  surfaces: string;
  motion: string;
  density?: DesignDensity;
  radius?: DesignRadius;
  display?: 'serif' | 'sans';
  principles: string[];
}

/** A reference website's extracted cues (fetched by the local orchestrator). */
export interface SiteReference {
  url: string;
  host: string;
  title?: string;
  description?: string;
  themeColor?: string | null;
  colors: string[];
  fonts: string[];
  layoutGuess?: DesignLayout;
  profile?: ReferenceProfile;
}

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
  /** Stable id of the TarasKit project this snapshot belongs to. */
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
  /** Agent- or developer-authored design directions; empty means use the scripted generator. */
  designDirections?: DesignDirection[];
  config: ConfigItem[];
  /** True once the brief has been committed: the brief is locked after that. */
  briefCommitted?: boolean;
  /** Setup state so a reload while the AI is building shows the working state, not placeholders. */
  setupStatus?: SetupStatus;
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
  /** Explicit system connections between blocks (multi-block systems). */
  connections?: BlockConnection[];
  /** System-level constraints. */
  constraints?: string[];
  /** App Model detail (entities, flows, views, roles, jobs, integrations). */
  model?: AppModel;
  /** Links pasted into the AI Co-op as context. */
  links?: string[];
}

/* ------------------------------------------------------------------ */
/* App Model — behaviour detail attached to blocks                     */
/* ------------------------------------------------------------------ */

export type ModelFieldType =
  | 'text'
  | 'number'
  | 'boolean'
  | 'date'
  | 'enum'
  | 'relation'
  | 'json'
  | 'email'
  | 'tel';

export interface EntityField {
  id: string;
  label: string;
  type: ModelFieldType;
  required?: boolean;
  options?: string[];
  relation?: { entity: string; kind?: 'one' | 'many' };
  note?: string;
}

export interface Entity {
  id: string;
  name: string;
  fields: EntityField[];
  tenantScoped?: boolean;
  note?: string;
}

export type FlowStepOp =
  | 'validate'
  | 'compute'
  | 'read'
  | 'create'
  | 'update'
  | 'delete'
  | 'emit'
  | 'notify'
  | 'call'
  | 'wait';

export interface FlowStep {
  op: FlowStepOp;
  when?: string;
  entity?: string;
  fields?: string[];
  field?: string;
  value?: string;
  target?: string;
  note?: string;
}

export interface FlowInput {
  id: string;
  label: string;
  type: ModelFieldType;
  required?: boolean;
}

export interface Flow {
  id: string;
  label: string;
  description?: string;
  input?: FlowInput[];
  steps: FlowStep[];
  output?: { entity?: string; message?: string };
}

export interface View {
  id: string;
  label: string;
  kind: 'form' | 'list' | 'detail' | 'dashboard';
  entity?: string;
  fields?: string[];
  roles?: string[];
  actions?: string[];
  description?: string;
}

export interface Role {
  id: string;
  name: string;
  views?: string[];
  actions?: string[];
  rules?: string[];
}

export interface Job {
  id: string;
  label: string;
  trigger: 'schedule' | 'event' | 'webhook';
  schedule?: string;
  event?: string;
  flow: string;
}

export interface Integration {
  id: string;
  label: string;
  provider: string;
  envKey?: string;
  flow?: string;
}

export interface AppModel {
  entities: Entity[];
  flows: Flow[];
  views: View[];
  roles: Role[];
  jobs: Job[];
  integrations: Integration[];
}
