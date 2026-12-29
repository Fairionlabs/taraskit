import type { AppSpec, BlockConnection, BlockDef, CustomBlock } from '../types';
import { resolveRuntimeFacts } from './strategy';

export interface SystemSpec {
  blocks: CustomBlock[];
  connections: BlockConnection[];
  constraints: string[];
}

const COMPLEX_RE =
  /\b(multi[- ]?tenant|saas|platform|dashboard|marketplace|workspace|organi[sz]ation|teams?|backend|frontend|postgres|postgresql|database|subscription|stripe|api)\b/i;

/** True when the brief describes a system with multiple deployable parts, not just a form app. */
export function looksComplex(idea: string, problem: string, audience: string, spec: AppSpec): boolean {
  const hay = `${idea} ${problem} ${audience} ${spec.title}`;
  return COMPLEX_RE.test(hay);
}

/**
 * Deterministic scripted system inference: brief + context → system blocks,
 * connections and constraints. The developer steers or replaces it via Co-op /
 * MCP; the real architect agent can author richer systems.
 */
export function inferSystem(idea: string, problem: string, audience: string, spec: AppSpec): SystemSpec | null {
  if (!looksComplex(idea, problem, audience, spec)) return null;
  const hay = `${idea} ${problem} ${audience} ${spec.title}`.toLowerCase();
  const multiTenant = /multi[- ]?tenant|saas|organi[sz]ation|teams?|workspace|subscription/.test(hay);

  const blocks: CustomBlock[] = [
    {
      id: 'frontend',
      kind: 'interface',
      label: 'Frontend',
      role: 'Web app people use to work with the platform.',
      audience: 'human',
      channel: 'ui',
      runtime: 'React',
      hosting: 'Cloudflare Pages',
      runtimeSource: 'recommended',
      owns: ['UI', 'client state'],
      ports: [
        { name: 'api', direction: 'out', type: 'REST', boundary: 'external', audience: 'human', channel: 'ui', protocol: 'REST' },
        { name: 'shared', direction: 'in', type: 'npm', boundary: 'external', audience: 'human', channel: 'ui', protocol: 'import' },
      ],
      contracts: [{ name: 'REST API', input: 'tenant-scoped requests', output: 'JSON responses', behavior: 'Calls the backend only; never touches the database.' }],
    },
    {
      id: 'backend',
      kind: 'processor',
      label: 'Backend',
      role: multiTenant ? 'Business logic + tenant isolation for the platform.' : 'Business logic + API for the app.',
      runtime: 'Node.js',
      hosting: 'Cloudflare Workers',
      runtimeSource: 'recommended',
      owns: multiTenant ? ['business logic', 'tenant isolation', 'database access'] : ['business logic', 'database access'],
      rules: ['Backend owns business logic', 'Database access only through backend'],
      ports: [
        { name: 'api', direction: 'in', type: 'REST', boundary: 'internal', protocol: 'REST' },
        { name: 'db', direction: 'out', type: 'SQL', boundary: 'internal', protocol: 'SQL' },
        { name: 'shared', direction: 'in', type: 'npm', boundary: 'internal', protocol: 'import' },
      ],
      contracts: [{ name: 'REST API', input: 'HTTP requests', output: 'JSON responses', behavior: 'Validates, authorizes and persists every request.' }],
    },
    {
      id: 'database',
      kind: 'store',
      label: 'Database',
      role: 'Persistent storage for platform records.',
      runtime: 'SQLite',
      hosting: 'Cloudflare D1',
      runtimeSource: 'recommended',
      owns: ['tenant data'],
      rules: ['Only reachable from the backend'],
      ports: [{ name: 'db', direction: 'in', type: 'SQL', boundary: 'internal', protocol: 'SQL' }],
      contracts: [{ name: 'Schema', behavior: 'Owned by the backend; every row is scoped to a tenant.' }],
    },
    {
      id: 'shared',
      kind: 'dependency',
      label: 'Shared package',
      role: 'Shared types, utilities and contracts.',
      runtime: 'TypeScript',
      hosting: 'npm library',
      runtimeSource: 'recommended',
      owns: ['shared types', 'utilities', 'contracts'],
      ports: [],
      contracts: [{ name: 'Shared types', output: 'TypeScript types + helpers', behavior: 'Imported by frontend and backend; no runtime side effects.' }],
    },
  ];

  if (multiTenant) {
    blocks.push(
      {
        id: 'tenancy',
        kind: 'modifier',
        label: 'Multi-tenant',
        role: 'Every tenant’s data is isolated and resolved from each request.',
        appliesTo: ['backend', 'database'],
        rules: ['Every tenant’s data is isolated', 'Tenant resolved from every request'],
        ports: [],
      },
      {
        id: 'authn',
        kind: 'processor',
        label: 'Authentication',
        role: 'Verifies who the caller is (session or token).',
        parent: 'backend',
        owns: ['session/token verification'],
        ports: [],
      },
      {
        id: 'tenant-resolution',
        kind: 'processor',
        label: 'Tenant resolution',
        role: 'Maps each authenticated request to a tenant.',
        parent: 'backend',
        owns: ['request → tenant mapping'],
        ports: [],
      },
      {
        id: 'authz',
        kind: 'processor',
        label: 'Authorization',
        role: 'Checks roles and permissions inside the tenant.',
        parent: 'backend',
        owns: ['role/permission checks per tenant'],
        ports: [],
      },
    );
  }

  const connections: BlockConnection[] = [
    { from: 'frontend.api', to: 'backend.api', protocol: 'REST' },
    { from: 'backend.db', to: 'database.db', protocol: 'SQL' },
    { from: 'frontend', to: 'shared', protocol: 'import' },
    { from: 'backend', to: 'shared', protocol: 'import' },
  ];

  const constraints = [
    'Backend owns business logic',
    'Database access only through backend',
    ...(multiTenant ? ['Every tenant’s data is isolated'] : []),
  ];

  return { blocks, connections, constraints };
}

/** Root blocks of the system (top-level, not a decomposition child). */
export function rootBlocks<T extends { id: string; parent?: string }>(blocks: T[]): T[] {
  const ids = new Set(blocks.map((block) => block.id));
  return blocks.filter((block) => !block.parent || !ids.has(block.parent));
}

/** Child blocks inside a parent block id. */
export function childBlocks<T extends { parent?: string }>(blocks: T[], parentId: string): T[] {
  return blocks.filter((block) => block.parent === parentId);
}

/** Blocks that carry system detail (runtime/owns/rules/parent/contracts/appliesTo). */
export function isSystemBlock(block: {
  custom?: boolean;
  owns?: string[];
  contracts?: unknown[];
  parent?: string;
  appliesTo?: string[];
  rules?: string[];
}): boolean {
  return Boolean(
    block.custom &&
      (block.owns?.length || block.contracts?.length || block.parent || block.appliesTo?.length || block.rules?.length),
  );
}

/** True when the compiled program should use the system graph view instead of lanes. */
export function hasSystemView(program: { connections: BlockConnection[]; blocks: Parameters<typeof isSystemBlock>[0][] }): boolean {
  return program.connections.length > 0 || program.blocks.some(isSystemBlock);
}


/**
 * Semantic checks for the system layer that the shape schema cannot express:
 * connection endpoints exist, no self-links, and boundary constraints like
 * "Database access only through backend" are respected.
 */
export function validateSystem(
  program: {
    blocks: Pick<BlockDef, 'id' | 'kind' | 'name' | 'runtime' | 'hosting' | 'custom' | 'jobs' | 'appliesTo' | 'parent' | 'owns' | 'rules' | 'contracts'>[];
    connections: BlockConnection[];
    constraints: string[];
    target?: string;
  },
  config?: { key?: string }[],
): string[] {
  const errors: string[] = [];
  const byId = new Map(program.blocks.map((block) => [block.id, block]));
  const rootOf = (endpoint: string): string => endpoint.split('.')[0] ?? endpoint;
  const seen = new Set<string>();

  program.connections.forEach((connection, index) => {
    const from = rootOf(connection.from);
    const to = rootOf(connection.to);
    if (!byId.has(from)) errors.push(`connection ${index + 1}: unknown source block “${from}”`);
    if (!byId.has(to)) errors.push(`connection ${index + 1}: unknown target block “${to}”`);
    if (from === to) errors.push(`connection ${index + 1}: ${from} cannot connect to itself`);
    const key = `${connection.from}->${connection.to}`;
    if (seen.has(key)) errors.push(`duplicate connection: ${connection.from} → ${connection.to}`);
    seen.add(key);
  });

  program.constraints.forEach((constraint) => {
    const match = constraint.match(/database access only through ([a-z0-9-]+)/i);
    if (!match) return;
    const allowed = match[1].toLowerCase();
    program.connections.forEach((connection) => {
      const target = byId.get(rootOf(connection.to));
      if (!target || target.kind !== 'store') return;
      const source = rootOf(connection.from).toLowerCase();
      if (source !== allowed) {
        errors.push(
          `constraint “${constraint}” violated: ${connection.from} → ${connection.to} (only ${allowed} may reach a store)`,
        );
      }
    });
  });

  // System blocks are the source of truth: catch stale config keys or a compile target
  // that contradicts the resolved store runtime (e.g. D1 store + DATABASE_URL / postgres target).
  const facts = resolveRuntimeFacts(program.blocks);
  if (facts.system && facts.storeKind) {
    const keys = new Set((config ?? []).map((entry) => String(entry?.key ?? '')));
    const storeLabel = `${facts.storeRuntime ?? (facts.storeKind === 'd1' ? 'SQLite' : 'PostgreSQL')} · ${facts.storeHosting ?? (facts.storeKind === 'd1' ? 'Cloudflare D1' : 'External provider')}`;
    const storeName = facts.storeId ?? 'database';
    if (facts.storeKind === 'd1' && keys.has('DATABASE_URL')) {
      errors.push(
        `store block ${storeName} resolves to ${storeLabel}, but config still defines DATABASE_URL — use D1_DATABASE_ID instead`,
      );
    }
    if (facts.storeKind === 'postgres' && keys.has('D1_DATABASE_ID')) {
      errors.push(
        `store block ${storeName} resolves to ${storeLabel}, but config still defines D1_DATABASE_ID — use DATABASE_URL instead`,
      );
    }
    const target = (program.target ?? '').toLowerCase();
    if (facts.storeKind === 'd1' && target.includes('postgres')) {
      errors.push(`compile target “${program.target}” contradicts store block ${storeName} (${storeLabel})`);
    }
    if (facts.storeKind === 'postgres' && target.includes('d1')) {
      errors.push(`compile target “${program.target}” contradicts store block ${storeName} (${storeLabel})`);
    }
  }

  return errors;
}
