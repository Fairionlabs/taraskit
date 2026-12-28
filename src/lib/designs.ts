import { THEMES } from '../data/config';
import type { AppSpec, DesignHints, DesignId, ThemeName } from '../types';

export type DesignLayout = 'split' | 'paper' | 'grid' | 'showcase' | 'poster';
export type DesignRadius = 'soft' | 'sharp' | 'round';

export interface DesignTheme {
  id: DesignId;
  name: string;
  essence: string;
  tags: string[];
  layout: DesignLayout;
  radius: DesignRadius;
  display: 'serif' | 'sans';
  bg: string;
  card: string;
  ink: string;
  accent: string;
  soft: string;
  muted: string;
  danger: string;
  dark: boolean;
  /** True when at least one colour hint or inspiration cue shaped this design. */
  customized: boolean;
  /** Domain that supplied the palette cue, if any. */
  cueFrom?: string;
}

export interface InspirationCue {
  label: string;
  host: string;
  accent?: string;
  background?: string;
  ink?: string;
  card?: string;
}

export const EMPTY_HINTS: DesignHints = {
  accent: null,
  background: null,
  text: null,
  surface: null,
  inspiration: [],
};

export function hasColorHints(hints: DesignHints): boolean {
  return Boolean(hints.accent || hints.background || hints.text || hints.surface);
}

export function hasAnyHints(hints: DesignHints): boolean {
  return hasColorHints(hints) || hints.inspiration.length > 0;
}

/* ------------------------------------------------------------------ */
/* Colour helpers                                                      */
/* ------------------------------------------------------------------ */

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, '0').slice(0, 6);
  return [parseInt(full.slice(0, 2), 16) || 0, parseInt(full.slice(2, 4), 16) || 0, parseInt(full.slice(4, 6), 16) || 0];
}

function rgbToHex(r: number, g: number, b: number): string {
  return `#${[r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;
}

/** Mixes two hex colours; weightA is how much of `a` ends up in the result. */
export function mixHex(a: string, b: string, weightA: number): string {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  return rgbToHex(ar * weightA + br * (1 - weightA), ag * weightA + bg * (1 - weightA), ab * weightA + bb * (1 - weightA));
}

function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const channel = v / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function isDark(hex: string): boolean {
  return luminance(hex) < 0.36;
}

function hslToHex(h: number, s: number, l: number): string {
  const sat = s / 100;
  const light = l / 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = sat * Math.min(light, 1 - light);
  const f = (n: number) => light - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return rgbToHex(f(0) * 255, f(8) * 255, f(4) * 255);
}

function hashString(input: string): number {
  let hash = 0;
  for (let index = 0; index < input.length; index += 1) {
    hash = (hash * 31 + input.charCodeAt(index)) >>> 0;
  }
  return hash;
}

/* ------------------------------------------------------------------ */
/* Inspiration links                                                   */
/* ------------------------------------------------------------------ */

const KNOWN_CUES: { match: RegExp; label: string; cue: Omit<InspirationCue, 'label' | 'host'> }[] = [
  {
    match: /(^|\.)linear\.app$/i,
    label: 'Linear',
    cue: { accent: '#6e79e8', background: '#0f1011', ink: '#f7f8f8', card: '#17191c' },
  },
  {
    match: /(^|\.)stripe\.com$/i,
    label: 'Stripe',
    cue: { accent: '#635bff', background: '#f6f9fc', ink: '#0a2540', card: '#ffffff' },
  },
  {
    match: /(^|\.)notion\.(so|com|site)$/i,
    label: 'Notion',
    cue: { accent: '#e05a2b', background: '#ffffff', ink: '#191918', card: '#fbfbfa' },
  },
  {
    match: /(^|\.)airbnb\.[a-z.]+$/i,
    label: 'Airbnb',
    cue: { accent: '#ff385c', background: '#ffffff', ink: '#222222', card: '#ffffff' },
  },
  {
    match: /(^|\.)apple\.com$/i,
    label: 'Apple',
    cue: { accent: '#0071e3', background: '#f5f5f7', ink: '#1d1d1f', card: '#ffffff' },
  },
  {
    match: /(^|\.)github\.com$/i,
    label: 'GitHub',
    cue: { accent: '#0969da', background: '#f6f8fa', ink: '#1f2328', card: '#ffffff' },
  },
  {
    match: /(^|\.)vercel\.com$/i,
    label: 'Vercel',
    cue: { accent: '#ff5a2a', background: '#050505', ink: '#fafafa', card: '#111111' },
  },
  {
    match: /(^|\.)figma\.com$/i,
    label: 'Figma',
    cue: { accent: '#0d99ff', background: '#f5f5f5', ink: '#1e1e1e', card: '#ffffff' },
  },
];

export function parseInspiration(raw: string): { url: string; host: string } | null {
  let candidate = raw.trim();
  if (!candidate) return null;
  if (!/^https?:\/\//i.test(candidate)) candidate = `https://${candidate}`;
  try {
    const parsed = new URL(candidate);
    const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();
    if (!host.includes('.')) return null;
    return { url: parsed.toString(), host };
  } catch {
    return null;
  }
}

export function cueForLink(url: string): InspirationCue | null {
  const parsed = parseInspiration(url);
  if (!parsed) return null;
  const known = KNOWN_CUES.find((entry) => entry.match.test(parsed.host));
  if (known) return { label: known.label, host: parsed.host, ...known.cue };
  // Unknown inspiration: derive one accent hue from the domain so the gallery still reacts.
  const hue = 10 + (hashString(parsed.host) % 350);
  return { label: parsed.host, host: parsed.host, accent: hslToHex(hue, 58, 46) };
}

/** The first inspiration link supplies the palette cue; later links are simply noted. */
export function getInspirationCue(hints: DesignHints): InspirationCue | null {
  for (const link of hints.inspiration) {
    const cue = cueForLink(link);
    if (cue) return cue;
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Base designs                                                        */
/* ------------------------------------------------------------------ */

interface DesignSeed {
  id: DesignId;
  name: string;
  essence: string;
  tags: string[];
  layout: DesignLayout;
  radius: DesignRadius;
  display: 'serif' | 'sans';
  bg: string;
  card: string;
  ink: string;
  accent: string;
  soft: string;
  muted: string;
  danger: string;
  dark?: boolean;
}

const SIGNATURE_BY_THEME: Record<
  ThemeName,
  { name: string; essence: string; tags: string[]; layout: DesignLayout; radius: DesignRadius }
> = {
  clay: {
    name: 'Warm Workshop',
    essence: 'Hand-thrown warmth: editorial serif, clay tones and one clear next step.',
    tags: ['Editorial serif', 'Clay & cream', 'Split layout'],
    layout: 'split',
    radius: 'soft',
  },
  moss: {
    name: 'Garden Paper',
    essence: 'Calm and neighbourly: sage paper, soft cards and room to breathe.',
    tags: ['Soft sans', 'Sage paper', 'Rounded cards'],
    layout: 'paper',
    radius: 'round',
  },
  butter: {
    name: 'Morning Table',
    essence: 'Sunny and direct: butter-yellow paper, bold sans and a bakery-counter feel.',
    tags: ['Bold sans', 'Butter & ink', 'Split layout'],
    layout: 'split',
    radius: 'soft',
  },
  ocean: {
    name: 'Harbour Air',
    essence: 'Cool and clear: sea-glass blues, editorial serif and plenty of light.',
    tags: ['Editorial serif', 'Sea glass', 'Split layout'],
    layout: 'split',
    radius: 'soft',
  },
  ink: {
    name: 'After-Hours Ink',
    essence: 'Quiet and premium: soft violet paper, serif headlines and a considered pace.',
    tags: ['Editorial serif', 'Soft violet', 'Split layout'],
    layout: 'split',
    radius: 'soft',
  },
};

function signatureSeed(spec: AppSpec): DesignSeed {
  const theme = THEMES[spec.theme];
  const meta = SIGNATURE_BY_THEME[spec.theme];
  return {
    id: 'signature',
    name: meta.name,
    essence: meta.essence,
    tags: [...meta.tags, 'From your brief'],
    layout: meta.layout,
    radius: meta.radius,
    display: theme.display,
    bg: theme.bg,
    card: theme.card,
    ink: theme.ink,
    accent: theme.accent,
    soft: theme.soft,
    muted: theme.muted,
    danger: theme.danger,
  };
}

const SWISS_SEED: DesignSeed = {
  id: 'swiss',
  name: 'Swiss Signal',
  essence: 'Precise and quick to scan: grid logic, bold grotesque and one signal accent.',
  tags: ['Bold grotesque', 'Grid logic', 'Signal accent'],
  layout: 'grid',
  radius: 'sharp',
  display: 'sans',
  bg: '#f1efe8',
  card: '#ffffff',
  ink: '#141917',
  accent: '#e8481c',
  soft: '#e5e0d4',
  muted: '#6d726d',
  danger: '#a83224',
};

const MIDNIGHT_SEED: DesignSeed = {
  id: 'midnight',
  name: 'Midnight Studio',
  essence: 'After-hours focus: a deep ink canvas, spotlight hero and a ticket-like form.',
  tags: ['Dark canvas', 'Spotlight hero', 'Ticket form'],
  layout: 'showcase',
  radius: 'soft',
  display: 'serif',
  bg: '#101816',
  card: '#1a2824',
  ink: '#f3efe5',
  accent: '#ff7a4d',
  soft: '#22332e',
  muted: '#9db0a9',
  danger: '#ff9b8c',
  dark: true,
};

const GALLERY_SEED: DesignSeed = {
  id: 'gallery',
  name: 'Gallery Paper',
  essence: 'Museum white, thin rules and a large centred serif. Lets the work speak first.',
  tags: ['Museum white', 'Large serif', 'Centred poster'],
  layout: 'poster',
  radius: 'sharp',
  display: 'serif',
  bg: '#f4f2ec',
  card: '#fdfcf9',
  ink: '#171715',
  accent: '#b23a1f',
  soft: '#e8e4da',
  muted: '#77736b',
  danger: '#a83224',
};

/* ------------------------------------------------------------------ */
/* Applying hints                                                      */
/* ------------------------------------------------------------------ */

function resolveSeed(seed: DesignSeed, hints: DesignHints, cue: InspirationCue | null): DesignTheme {
  const bg = hints.background ?? cue?.background ?? seed.bg;
  const accent = hints.accent ?? cue?.accent ?? seed.accent;

  let ink: string;
  if (hints.text) ink = hints.text;
  else if (cue?.ink && !hints.background) ink = cue.ink;
  else if (hints.background || cue?.background) ink = isDark(bg) ? '#f3efe5' : '#18201e';
  else ink = seed.ink;

  let card: string;
  if (hints.surface) card = hints.surface;
  else if (hints.background) card = isDark(bg) ? mixHex('#ffffff', bg, 0.1) : mixHex('#ffffff', bg, 0.72);
  else if (cue?.card) card = cue.card;
  else card = seed.card;

  const bgChanged = Boolean(hints.background || cue?.background);
  const soft = bgChanged ? mixHex(accent, bg, 0.15) : seed.soft;
  const inkChanged = Boolean(hints.text || hints.background || cue?.ink || cue?.background);
  const muted = inkChanged ? mixHex(ink, bg, 0.56) : seed.muted;
  const dark = isDark(bg);
  const danger = dark ? '#ff9a8c' : seed.dark ? '#a83224' : seed.danger;
  const customized = Boolean(hints.accent || hints.background || hints.text || hints.surface || cue);

  return {
    id: seed.id,
    name: seed.name,
    essence: seed.essence,
    tags: seed.tags,
    layout: seed.layout,
    radius: seed.radius,
    display: seed.display,
    bg,
    card,
    ink,
    accent,
    soft,
    muted,
    danger,
    dark,
    customized,
    cueFrom: cue?.label,
  };
}

/** Four live design directions for the current app, shaped by the developer's hints. */
export function buildDesigns(spec: AppSpec, hints: DesignHints): DesignTheme[] {
  const cue = getInspirationCue(hints);
  return [signatureSeed(spec), SWISS_SEED, MIDNIGHT_SEED, GALLERY_SEED].map((seed) => resolveSeed(seed, hints, cue));
}

export function designById(designs: DesignTheme[], id: DesignId): DesignTheme {
  return designs.find((design) => design.id === id) ?? designs[0];
}

export const DESIGN_ACCENT_PRESETS: { label: string; value: string }[] = [
  { label: 'Signal orange', value: '#e8481c' },
  { label: 'Indigo', value: '#635bff' },
  { label: 'Sea glass', value: '#0d7088' },
  { label: 'Forest', value: '#3c6a3a' },
  { label: 'Plum', value: '#7a3e8f' },
  { label: 'Onyx', value: '#1c2422' },
];
