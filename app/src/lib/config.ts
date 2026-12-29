import type { AppSpec, BlockKey, CompiledProgram, ConfigItem, Sliders } from '../types';
import { resolveRuntimeFacts, runtimeConfigKeys } from './strategy';

interface GeneratedConfigInput {
  spec: AppSpec;
  program: CompiledProgram;
  sliders: Sliders;
}

function item(id: string, key: string, provider: string, note: string, env: ConfigItem['env'] = 'production'): ConfigItem {
  return { id, key, provider, env, note, origin: 'generated', edited: false };
}

/** The scripted "AI" proposes environment keys from the blocks the program actually uses. */
export function buildGeneratedConfig({ spec, program, sliders }: GeneratedConfigInput): ConfigItem[] {
  const present = new Set<BlockKey>(program.blocks.map((block) => block.id));
  const items: ConfigItem[] = [];
  const runtimeFacts = resolveRuntimeFacts(program.blocks);
  const systemStore = runtimeFacts.system && Boolean(runtimeFacts.storeRuntime);

  // Simple apps keep the legacy Neon/Postgres default; when a system store block
  // exists its resolved runtime is the single source of truth (D1 → D1_DATABASE_ID,
  // external PostgreSQL → DATABASE_URL), generated below from the block itself.
  if (present.has('storage') && !systemStore) {
    items.push(
      item(
        'config-database',
        'DATABASE_URL',
        'Neon Postgres',
        `Store: ${spec.storage.collection} (${program.strategy.decisions.find((d) => d.key === 'data')?.value ?? 'Postgres'})`,
      ),
    );
  }

  if (present.has('io')) {
    items.push(item('config-resend', 'RESEND_API_KEY', 'Resend', `${spec.io.outbound} delivery`));
    items.push(item('config-mail-from', 'MAIL_FROM_ADDRESS', 'Resend', `Verified sender for ${spec.title}`));
  }

  if (present.has('api')) {
    items.push(item('config-api-origin', 'API_CORS_ORIGIN', 'TarasKit API', 'Allowed browser origin for the REST API'));
    if (present.has('auth') || sliders.security >= 66) {
      items.push(item('config-api-token', 'API_TOKEN_SECRET', 'TarasKit API', 'Signs bearer tokens for API routes'));
    }
  }

  if (present.has('mcp')) {
    items.push(item('config-mcp-url', 'MCP_SERVER_URL', 'MCP', 'Public URL of the MCP server'));
    items.push(item('config-mcp-key', 'MCP_API_KEY', 'MCP', 'Key that coding agents present to the server'));
  }

  if (present.has('auth') || present.has('ratelimit') || sliders.security >= 66) {
    items.push(item('config-turnstile', 'TURNSTILE_SECRET_KEY', 'Cloudflare Turnstile', 'Bot check before the handler'));
  }

  if (present.has('auth')) {
    items.push(item('config-session', 'SESSION_SECRET', 'Cloudflare Workers', 'Signs the email-gate session'));
  }

  if (present.has('cache')) {
    items.push(item('config-kv', 'KV_NAMESPACE_ID', 'Cloudflare KV', 'Edge cache for the option list'));
  }

  if (present.has('queue')) {
    items.push(item('config-queue', 'QUEUE_ID', 'Cloudflare Queues', 'Retried writes and outbound jobs'));
  }

  if (present.has('realtime') || sliders.concurrency >= 72) {
    items.push(item('config-do', 'DURABLE_OBJECT_NAMESPACE', 'Cloudflare Durable Objects', 'Live channels and per-item locks'));
  }

  if (present.has('telemetry') || sliders.observability >= 66) {
    items.push(item('config-otel', 'OTEL_EXPORTER_URL', 'OpenTelemetry', 'Trace export endpoint'));
  }

  if (sliders.reliability >= 66) {
    items.push(item('config-sentry', 'SENTRY_DSN', 'Sentry', 'Error alerts for retried writes'));
  }

  if (spec.processing.priceFromItem && spec.items.some((entry) => (entry.price ?? 0) > 0)) {
    items.push(item('config-stripe', 'STRIPE_SECRET_KEY', 'Stripe', `Optional: take payment for ${spec.storage.collection}`));
  }

  // System blocks: config keys follow each block's resolved runtime/hosting, so
  // changing a runtime (developer override or Tuning bench recommendation) updates config.
  const seenKeys = new Set(items.map((entry) => entry.key));
  program.blocks.forEach((block) => {
    if (!block.custom || !block.runtime) return;
    runtimeConfigKeys(block).forEach((key) => {
      if (seenKeys.has(key)) return;
      seenKeys.add(key);
      items.push(
        item(
          `config-${block.id}-${key.toLowerCase().replace(/_/g, '-')}`,
          key,
          [block.runtime, block.hosting].filter(Boolean).join(' · ') || block.name,
          `${block.name}: ${block.role}`,
        ),
      );
    });
  });

  return items;
}

/**
 * Merges a freshly generated list into the developer's current config:
 * AI proposals appear/disappear with the program, but anything the developer
 * added or edited always survives.
 */
export function mergeGeneratedConfig(previous: ConfigItem[], generated: ConfigItem[]): ConfigItem[] {
  const next: ConfigItem[] = generated.map((candidate) => {
    const existing = previous.find((entry) => entry.id === candidate.id);
    if (existing && (existing.edited || existing.origin === 'custom')) return existing;
    return candidate;
  });

  previous.forEach((entry) => {
    if (entry.origin === 'custom' && !next.some((candidate) => candidate.id === entry.id)) {
      next.push(entry);
    } else if (entry.edited && !generated.some((candidate) => candidate.id === entry.id)) {
      next.push(entry);
    }
  });

  return next;
}

export function normalizeConfig(value: unknown): ConfigItem[] {
  if (!Array.isArray(value)) return [];
  const envs: ConfigItem['env'][] = ['production', 'preview', 'local'];
  return value
    .map((raw): ConfigItem | null => {
      const entry = raw as Partial<ConfigItem>;
      if (typeof entry.id !== 'string' || typeof entry.key !== 'string' || !entry.key.trim()) return null;
      return {
        id: entry.id,
        key: entry.key.trim().slice(0, 64),
        provider: typeof entry.provider === 'string' ? entry.provider.slice(0, 64) : 'Custom',
        env: envs.includes(entry.env as ConfigItem['env']) ? (entry.env as ConfigItem['env']) : 'production',
        note: typeof entry.note === 'string' ? entry.note.slice(0, 160) : '',
        origin: entry.origin === 'custom' ? 'custom' : 'generated',
        edited: Boolean(entry.edited),
      };
    })
    .filter((entry): entry is ConfigItem => entry !== null);
}
