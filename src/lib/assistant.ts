import type { AppDoc, AppSpec, BlockDef, BlockKey, ChatTarget, CompiledProgram, ConfigItem, DesignId, SliderKey, Sliders } from '../types';

export interface AssistantContext {
  target: ChatTarget;
  spec: AppSpec;
  program: CompiledProgram;
  sliders: Sliders;
  config: ConfigItem[];
  optionCount: number;
  docs: AppDoc[];
  attachments: string;
  block?: BlockDef;
}

export type AssistantAction =
  | { type: 'addBlock'; key: BlockKey }
  | { type: 'removeBlock'; key: BlockKey }
  | { type: 'slider'; key: SliderKey; value: number }
  | { type: 'design'; designId: DesignId }
  | { type: 'audience'; text: string }
  | { type: 'problem'; text: string }
  | { type: 'regenerate' };

export interface AssistantReply {
  reply: string;
  action?: AssistantAction;
  suggestions?: string[];
}

const BLOCK_WORDS: Record<string, BlockKey> = {
  interface: 'ui',
  ui: 'ui',
  channels: 'io',
  messages: 'io',
  message: 'io',
  io: 'io',
  store: 'storage',
  storage: 'storage',
  logic: 'processing',
  processing: 'processing',
  response: 'ui',
  output: 'ui',
  result: 'ui',
  api: 'api',
  rest: 'api',
  mcp: 'mcp',
  cache: 'cache',
  queue: 'queue',
  realtime: 'realtime',
  auth: 'auth',
  search: 'search',
  'rate limit': 'ratelimit',
  rate: 'ratelimit',
  telemetry: 'telemetry',
  traces: 'telemetry',
};

const SLIDER_WORDS: { match: RegExp; key: SliderKey; value: number; label: string }[] = [
  { match: /faster|speed|latency|quicker/, key: 'speed', value: 85, label: 'Speed' },
  { match: /slower|calm/, key: 'speed', value: 35, label: 'Speed' },
  { match: /reliab|uptime|resilient/, key: 'reliability', value: 85, label: 'Reliability' },
  { match: /cheaper|cost|budget/, key: 'cost', value: 85, label: 'Cost efficiency' },
  { match: /secure|security|safe/, key: 'security', value: 85, label: 'Security' },
  { match: /concurrent|concurrency|spik/, key: 'concurrency', value: 85, label: 'Concurrency' },
  { match: /consistent|consistency|double.?book/, key: 'consistency', value: 85, label: 'Consistency' },
  { match: /observable|observability|telemetry|trac/, key: 'observability', value: 85, label: 'Observability' },
  { match: /performance|throughput/, key: 'performance', value: 85, label: 'Performance' },
];

const DESIGN_WORDS: { match: RegExp; designId: DesignId; label: string }[] = [
  { match: /dark|night|spotlight|after.?hours/, designId: 'spotlight', label: 'Spotlight' },
  { match: /market|grid|loud|tiles/, designId: 'market', label: 'Night Market' },
  { match: /story|paper|editorial|serif/, designId: 'story', label: 'Story Paper' },
  { match: /workbench|tool|clean|neutral/, designId: 'workbench', label: 'Workbench' },
];

function blockFromText(text: string): BlockKey | null {
  const keys = Object.keys(BLOCK_WORDS) as (keyof typeof BLOCK_WORDS)[];
  const sorted = [...keys].sort((a, b) => b.length - a.length);
  for (const word of sorted) {
    if (new RegExp(`\\b${word}\\b`, 'i').test(text)) return BLOCK_WORDS[word];
  }
  return null;
}

export function assistantSuggestions(target: ChatTarget): string[] {
  switch (target.kind) {
    case 'app':
      return ['Explain the whole program', 'Make it faster', 'Why this architecture?', 'Add a cache block'];
    case 'brief':
      return ['What should I write here?', 'Change the audience to local parents', 'Research new directions'];
    case 'palette':
      return ['What is a modifier block?', 'Add a cache block', 'Which blocks does my app need?'];
    case 'graph':
      return ['Explain this program', 'Make it faster', 'Add a queue block'];
    case 'bench':
      return ['What do these bars control?', 'Make it more reliable', 'Optimise for cost'];
    case 'config':
      return ['Which keys does my app need?', 'Add a SUPABASE_URL key', 'Where do I set these?'];
    case 'test':
      return ['What do these tests check?', 'Run the tests', 'Why would a test be skipped?'];
    case 'stage':
      return target.project === 'editor'
        ? ['Explain the generated code', 'What does tune do?', 'Why is there a queue block?']
        : target.project === 'runbook'
          ? ['Why this architecture?', 'Explain the data plan', 'What happens at high concurrency?']
          : target.project === 'tests'
            ? ['What do these tests check?', 'Why would a test be skipped?', 'Make the pipeline run on deploy']
            : target.project === 'docs'
              ? ['What docs do you keep?', 'Why did we choose this direction?', 'Export a doc']
              : target.project === 'history'
                ? ['What was the last commit?', 'Restore an older snapshot', 'Explain the history']
                : ['Explain this screen', 'Make the design dark', 'What happens after submit?'];
    case 'block':
      return ['What does this block do?', 'Show me its code', 'Remove this block'];
    default:
      return ['What does this component do?'];
  }
}

function findRelevantDoc(input: string, docs: AppDoc[]): AppDoc | null {
  const words = input
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 3);
  if (!words.length) return null;
  let bestDoc: AppDoc | null = null;
  let bestScore = 0;
  for (const entry of docs) {
    const haystack = `${entry.title} ${entry.content}`.toLowerCase();
    const score = words.reduce((total, word) => total + (haystack.includes(word) ? 1 : 0), 0);
    if (score > bestScore) {
      bestDoc = entry;
      bestScore = score;
    }
  }
  return bestDoc;
}

function infoReply(context: AssistantContext): string {
  const { target, spec, program, sliders, config, block, docs, attachments } = context;
  const present = program.blocks.map((entry) => entry.name).join(', ');
  switch (target.kind) {
    case 'app':
      return `“${spec.title}” is ${program.blocks.length} blocks compiling to ${program.target}. The runbook chooses ${program.strategy.decisions
        .map((decision) => decision.value)
        .join(' · ')}. ${docs.length} AI docs are stored as context. ${attachments}`;
    case 'brief':
      return context.optionCount === 0
        ? `The brief has three parts: what the app should do, the problem it solves, and who it is for. With 0 directions it compiles straight from the brief when you commit it.`
        : `The brief has three parts: what the app should do, the problem it solves, and who it is for. From that I research ${context.optionCount} clickable directions — each one compiles to a different program.`;
    case 'palette':
      return `Interfaces (UI for people, API for programs, MCP for agents, Messages for email) are the app's external boundary — each has inbound and outbound ports. Logic and Store are the minimum loop. Modifiers like cache, queue, realtime, auth, search, rate limiting and telemetry are optional — the tuning bars decide which ones I add automatically.`;
    case 'graph':
      return `This program has ${program.blocks.length} blocks: ${present}. It compiles to “${program.target}”. Click any block to inspect its components, contract and generated code.`;
    case 'bench':
      return `These bars control how I generate code. Right now the strongest levers are ${Object.entries(sliders)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 2)
        .map(([key, value]) => `${key} ${value}`)
        .join(' and ')}. Drag a bar, pause, and I recompile the blocks, architecture, data plan and telemetry.`;
    case 'config':
      return `Your program needs ${config.length} config item${config.length === 1 ? '' : 's'}: ${config
        .map((item) => item.key)
        .join(', ')}. I propose them from the blocks you actually use; add or edit anything and I keep your changes.`;
    case 'test':
      return `The test bench runs the same runtime the live preview uses: contract, validation, totals, capacity, persistence and outbound confirmation. Missing blocks are skipped, not failed.`;
    case 'stage':
      if (target.project === 'editor') {
        return `This is the generated TarasKit program (${program.blocks.length} blocks → ${program.target}). The tune directives inside each block come straight from your bars.`;
      }
      if (target.project === 'runbook') {
        const decisions = program.strategy.decisions.map((decision) => decision.value).join(' · ');
        return `The production plan (runbook) is scripted from your bars. Right now it chooses: ${decisions}.`;
      }
      if (target.project === 'tests') {
        return `The test pipeline runs the same runtime the live preview uses. Green means the latest run passed, yellow means it needs a run, red means failures.`;
      }
      if (target.project === 'docs') {
        return `${docs.length} docs are stored as my context: research, decisions, strategy, design, config, tests and interface changes. Ask “why” and I answer from them.`;
      }
      if (target.project === 'history') {
        return `History is a git-style commit list. Every AI change is committed automatically, and you can restore any snapshot.`;
      }
      return `This is the working app for “${spec.title}”. Submitting it runs the real processing path: validation, capacity, totals, store and outbound confirmation.`;
    case 'block':
      if (block) {
        return `${block.name} (${block.signature}) — ${block.role} Its tuning tags right now: ${block.tags.join(', ')}. Open the inspector for the full contract and generated code.`;
      }
      return 'Ask me about this block and I will explain what it does.';
    default:
      return 'Ask me about this component and I will explain it, or request a change.';
  }
}

/** Scripted stand-in for a Workers AI chat about one component. */
export function assistantReply(input: string, context: AssistantContext): AssistantReply {
  const text = input.toLowerCase();
  const suggestions = assistantSuggestions(context.target);

  // Regenerate research
  if (/regenerate|research again|new directions|run research/.test(text)) {
    return {
      reply: 'Committing the brief and researching fresh directions. Pick one on the right and I will compile it.',
      action: { type: 'regenerate' },
      suggestions,
    };
  }

  // Remove a block
  if (/(remove|delete|drop|turn off)/.test(text)) {
    const key = /this/.test(text) && context.target.blockKey ? context.target.blockKey : blockFromText(text);
    if (key) {
      return {
        reply: `Removing the ${key === 'ratelimit' ? 'rate limiter' : key} block and recompiling the program.`,
        action: { type: 'removeBlock', key },
        suggestions,
      };
    }
  }

  // Add a block
  if (/(add|include|turn on)/.test(text)) {
    const key = blockFromText(text);
    if (key) {
      return {
        reply: `Generating a ${key === 'ratelimit' ? 'rate limiter' : key} block for this brief and adding it to the graph.`,
        action: { type: 'addBlock', key },
        suggestions,
      };
    }
  }

  // Tuning requests
  for (const slider of SLIDER_WORDS) {
    if (slider.match.test(text)) {
      return {
        reply: `Raising ${slider.label.toLowerCase()} to ${slider.value}. The program will retune in a moment — blocks, code and the runbook all follow.`,
        action: { type: 'slider', key: slider.key, value: slider.value },
        suggestions,
      };
    }
  }

  // Design requests
  for (const design of DESIGN_WORDS) {
    if (design.match.test(text)) {
      return {
        reply: `Switching the UI design to ${design.label}. Your blocks, tests and code stay exactly the same.`,
        action: { type: 'design', designId: design.designId },
        suggestions,
      };
    }
  }

  // Audience / problem edits
  const audienceMatch = input.match(/audience(?:\s+is|\s+to|:)?\s+(.+)/i);
  if (audienceMatch) {
    return {
      reply: `Audience updated to “${audienceMatch[1].trim()}”. Recompiling the brief for that group.`,
      action: { type: 'audience', text: audienceMatch[1].trim() },
      suggestions,
    };
  }
  const problemMatch = input.match(/problem(?:\s+is|\s+to|:)?\s+(.+)/i);
  if (problemMatch) {
    return {
      reply: `Problem updated to “${problemMatch[1].trim()}”. Recompiling the brief.`,
      action: { type: 'problem', text: problemMatch[1].trim() },
      suggestions,
    };
  }

  // Attachments
  if (/(file|files|image|images|document|documents|attachment|upload|screenshot|photo|pdf|csv)/.test(text)) {
    const reply = context.attachments.startsWith('No files')
      ? 'No files are attached yet. Use “Add context” in the brief or the paperclip in this chat, and I’ll treat them as background for research and answers.'
      : `Here’s the context I’m holding from your files: ${context.attachments}. In this scripted build I use the names, types and (for text files) their contents as background when researching or answering.`;
    return { reply, suggestions };
  }

  // Docs-first answers for “why / decision / purpose” questions
  if (/(why|reason|decision|purpose|chose|choice|rationale|explain the choice)/.test(text)) {
    const match = findRelevantDoc(input, context.docs);
    if (match) {
      const excerpt = match.content.length > 420 ? `${match.content.slice(0, 420)}…` : match.content;
      return {
        reply: `From the docs folder — “${match.title}”:\n\n${excerpt}\n\nEvery choice like this is stored as a doc and committed with the program.`,
        suggestions,
      };
    }
  }

  // Info
  return { reply: infoReply(context), suggestions };
}
