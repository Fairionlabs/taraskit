import type { AppSpec, FieldSpec, ItemSpec } from '../types';

export type FormValues = Record<string, string>;

export interface ActiveBlocks {
  processing: boolean;
  storage: boolean;
  io: boolean;
  ui: boolean;
}

export interface ReservationRecord {
  reference: string;
  createdAt: number;
  values: FormValues;
  itemId: string;
  itemTitle: string;
  name: string;
  email: string;
  total: number;
}

export interface Confirmation {
  title: string;
  body: string;
}

export interface Outbound {
  to: string;
  subject: string;
  body: string;
}

export interface ProcessResult {
  ok: boolean;
  errors: Record<string, string>;
  generalError?: string;
  record?: ReservationRecord;
  items?: ItemSpec[];
  total?: number;
  confirmation?: Confirmation;
  outbound?: Outbound;
  stored?: boolean;
}

export interface ProcessOptions {
  seed?: number;
  chosenItemId?: string;
  active?: Partial<ActiveBlocks>;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^[+\d][\d\s().-]{5,}$/;

const REF_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function formatMoney(value: number): string {
  if (!Number.isFinite(value)) return '$0';
  return Number.isInteger(value) ? `$${value}` : `$${value.toFixed(2)}`;
}

export function validateValues(spec: AppSpec, values: FormValues): Record<string, string> {
  const errors: Record<string, string> = {};
  spec.fields.forEach((field) => {
    const raw = (values[field.id] ?? '').trim();
    if (field.required && !raw) {
      errors[field.id] = `${field.label} is required.`;
      return;
    }
    if (!raw) return;
    if (field.type === 'email' && !EMAIL_RE.test(raw)) {
      errors[field.id] = 'Enter a valid email address.';
    }
    if (field.type === 'tel' && !PHONE_RE.test(raw)) {
      errors[field.id] = 'Enter a valid phone number.';
    }
    if (field.type === 'number' && Number.isNaN(Number(raw))) {
      errors[field.id] = 'Enter a number.';
    }
  });
  return errors;
}

/** The select field whose options represent the catalog items (session, box, plan…). */
export function primaryItemField(spec: AppSpec): FieldSpec | undefined {
  const titles = new Set(spec.items.map((item) => item.title));
  let best: FieldSpec | undefined;
  let bestOverlap = 0;
  spec.fields.forEach((field) => {
    if (field.type !== 'select' || !field.options?.length) return;
    const overlap = field.options.filter((option) => titles.has(option)).length;
    if (overlap > bestOverlap) {
      best = field;
      bestOverlap = overlap;
    }
  });
  return best;
}

export function initialValues(spec: AppSpec): FormValues {
  const values: FormValues = {};
  const itemField = primaryItemField(spec);
  spec.fields.forEach((field) => {
    if (field.type === 'select') {
      if (itemField && field.id === itemField.id) values[field.id] = spec.items[0]?.title ?? '';
      else values[field.id] = field.options?.[0] ?? '';
    } else {
      values[field.id] = '';
    }
  });
  return values;
}

export function sampleValues(spec: AppSpec, items: ItemSpec[] = spec.items): FormValues {
  const values: FormValues = {};
  const itemField = primaryItemField(spec);
  spec.fields.forEach((field) => {
    if (itemField && field.id === itemField.id) {
      values[field.id] = items[0]?.title ?? field.options?.[0] ?? '';
      return;
    }
    if (field.type === 'select') {
      values[field.id] = field.options?.[0] ?? '';
      return;
    }
    if (field.type === 'email') {
      if (/buddy|friend|partner|plus/i.test(field.label + field.id)) values[field.id] = 'sam.friend@example.com';
      else values[field.id] = 'test@example.com';
      return;
    }
    if (field.type === 'tel') {
      values[field.id] = '+1 555 0142';
      return;
    }
    if (field.type === 'number') {
      values[field.id] = '2';
      return;
    }
    if (field.type === 'date') {
      values[field.id] = '2027-01-15';
      return;
    }
    if (field.type === 'textarea') {
      values[field.id] = 'A short note for the test run.';
      return;
    }
    const hay = `${field.id} ${field.label}`.toLowerCase();
    if (/company|organi[sz]ation|studio|team/.test(hay)) values[field.id] = 'Test Studio';
    else if (/plus|buddy|friend|partner/.test(hay)) values[field.id] = 'Sam Friend';
    else if (/name/.test(hay)) values[field.id] = 'Alex Rivera';
    else values[field.id] = 'Sample answer';
  });
  return values;
}

export function makeReference(prefix: string, seed: number): string {
  let n = Math.abs(Math.floor(seed)) % 0xffffff;
  let code = '';
  for (let i = 0; i < 4; i += 1) {
    code += REF_ALPHABET[n % REF_ALPHABET.length];
    n = Math.floor(n / REF_ALPHABET.length);
  }
  return `${prefix}-${code}`;
}

export function resolveTemplate(template: string, ctx: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in ctx ? ctx[key] : match));
}

function nameFromValues(spec: AppSpec, values: FormValues): string {
  const nameField =
    spec.fields.find((field) => field.type === 'text' && /name/i.test(`${field.id} ${field.label}`) && !/plus|buddy|friend|company/i.test(field.id)) ??
    spec.fields.find((field) => field.type === 'text' && /name/i.test(field.label));
  const raw = nameField ? (values[nameField.id] ?? '').trim() : '';
  return raw || 'there';
}

function emailFromValues(spec: AppSpec, values: FormValues): string {
  const emailField = spec.fields.find((field) => field.type === 'email' && !/buddy|friend|partner|plus/i.test(`${field.id} ${field.label}`));
  return emailField ? (values[emailField.id] ?? '').trim() : '';
}

export function chosenItemFor(spec: AppSpec, values: FormValues, items: ItemSpec[], chosenItemId?: string): ItemSpec {
  const byId = chosenItemId ? items.find((item) => item.id === chosenItemId) : undefined;
  if (byId) return byId;
  const itemField = primaryItemField(spec);
  if (itemField) {
    const selected = (values[itemField.id] ?? '').trim();
    const byTitle = items.find((item) => item.title === selected);
    if (byTitle) return byTitle;
  }
  return items[0];
}

/**
 * The single processing path shared by the live preview and the test bench.
 * `active` lets blocks be removed and re-added without changing the rules here.
 */
export function processSubmission(
  spec: AppSpec,
  values: FormValues,
  items: ItemSpec[],
  options: ProcessOptions = {},
): ProcessResult {
  const active: ActiveBlocks = {
    processing: true,
    storage: true,
    io: true,
    ui: true,
    ...options.active,
  };
  const seed = options.seed ?? Date.now();
  const errors = validateValues(spec, values);
  if (Object.keys(errors).length) {
    return { ok: false, errors };
  }

  const item = chosenItemFor(spec, values, items, options.chosenItemId);
  if (!item) {
    return { ok: false, errors: {}, generalError: 'Nothing is available to choose right now.' };
  }

  if (active.processing && spec.processing.capacityFromItem && item.capacity !== undefined && item.capacity <= 0) {
    return { ok: false, errors: {}, generalError: `${item.title} is fully booked. Pick another option.` };
  }

  const total = active.processing && spec.processing.priceFromItem ? item.price ?? 0 : 0;
  const reference = makeReference(spec.processing.referencePrefix, seed);
  const name = nameFromValues(spec, values);
  const email = emailFromValues(spec, values);
  const record: ReservationRecord = {
    reference,
    createdAt: seed,
    values: { ...values },
    itemId: item.id,
    itemTitle: item.title,
    name,
    email,
    total,
  };

  const stored = Boolean(active.storage);
  const nextItems =
    stored && active.processing && spec.processing.capacityFromItem && item.capacity !== undefined
      ? items.map((entry) => (entry.id === item.id ? { ...entry, capacity: Math.max(0, (entry.capacity ?? 0) - 1) } : entry))
      : items.map((entry) => ({ ...entry }));

  const ctx: Record<string, string> = {
    name,
    item: item.title,
    reference,
    total: formatMoney(total),
    email,
  };

  const confirmation: Confirmation | undefined = active.ui
    ? {
        title: resolveTemplate(spec.successTitle, ctx),
        body: resolveTemplate(spec.successBody, ctx),
      }
    : undefined;

  const outbound: Outbound | undefined = active.io
    ? {
        to: email || 'you@example.com',
        subject: `${spec.output.label}: ${reference}`,
        body: [
          `Hi ${name},`,
          '',
          confirmation?.body ?? resolveTemplate(spec.successBody, ctx),
          '',
          `Option: ${item.title}`,
          ...(total > 0 ? [`Total: ${formatMoney(total)}`] : []),
          `Reference: ${reference}`,
          '',
          spec.io.outboundDetail,
        ].join('\n'),
      }
    : undefined;

  return {
    ok: true,
    errors: {},
    record,
    items: nextItems,
    total,
    confirmation,
    outbound,
    stored,
  };
}

/** Trim a trailing "· 6 seats left" fragment from item meta when capacity is shown dynamically. */
export function displayMeta(item: ItemSpec): string {
  if (item.capacity === undefined) return item.meta;
  const parts = item.meta.split('·').map((part) => part.trim());
  if (parts.length > 1) {
    const last = parts[parts.length - 1];
    const isCount =
      /^\d+\s+left$/i.test(last) ||
      /^\d+\s+[a-z-]+\s+left$/i.test(last) ||
      /^\d+\s+(seats?|spots?|benches?|boxes?|pairs?|places?|loaves?)$/i.test(last);
    if (isCount) parts.pop();
  }
  return parts.join(' · ');
}
