import { THEMES } from '../data/config';
import type {
  Attachment,
  DesignDensity,
  DesignDirection,
  DesignHints,
  DesignId,
  DesignLayout,
  DesignRadius,
  PrototypeBlueprint,
  PrototypeSection,
  PrototypeSectionKind,
  SiteReference,
} from '../types';

export type { DesignDensity, DesignLayout, DesignRadius };

export interface DesignTheme extends DesignDirection {
  /** True when at least one colour hint, reference site or reference image shaped this design. */
  customized: boolean;
}

export interface InspirationCue {
  label: string;
  host: string;
  accent?: string;
  background?: string;
  ink?: string;
  card?: string;
  layout?: DesignLayout;
  display?: 'serif' | 'sans';
  radius?: DesignRadius;
  density?: DesignDensity;
  feel?: string;
  typography?: string;
  surfaces?: string;
  motion?: string;
  principles?: string[];
  notes?: string[];
}

export interface ImageCue {
  id: string;
  name: string;
  background: string;
  card: string;
  ink: string;
  accent: string;
}

export interface ReferenceCue {
  source: string;
  kind: 'link' | 'image';
  palette?: {
    background?: string;
    card?: string;
    ink?: string;
    accent?: string;
  };
  profile?: {
    feel?: string;
    typography?: string;
    layout?: string;
    surfaces?: string;
    motion?: string;
    density?: DesignDensity;
    radius?: DesignRadius;
    display?: 'serif' | 'sans';
    principles?: string[];
  };
  notes?: string[];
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

const HEX_RE = /^#[0-9a-f]{6}$/i;

export function normalizeHex(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().toLowerCase();
  if (HEX_RE.test(trimmed)) return trimmed;
  if (/^#[0-9a-f]{3}$/i.test(trimmed)) {
    return `#${trimmed
      .slice(1)
      .split('')
      .map((char) => char + char)
      .join('')}`;
  }
  return null;
}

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

function saturation(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => v / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max === 0) return 0;
  return (max - min) / max;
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

function deriveCard(bg: string): string {
  return isDark(bg) ? mixHex('#ffffff', bg, 0.08) : mixHex('#ffffff', bg, 0.86);
}

/* ------------------------------------------------------------------ */
/* Inspiration links + reference sites                                 */
/* ------------------------------------------------------------------ */

const KNOWN_CUES: {
  match: RegExp;
  label: string;
  cue: Omit<InspirationCue, 'label' | 'host'>;
}[] = [
  {
    match: /(^|\.)linear\.app$/i,
    label: 'Linear',
    cue: {
      accent: '#5e6ad2',
      background: '#0f1011',
      ink: '#f7f8f8',
      card: '#17191c',
      layout: 'split',
      display: 'sans',
      density: 'compact',
      notes: ['Linear: dark compact product surface, one cool indigo signal'],
    },
  },
  {
    match: /(^|\.)stripe\.com$/i,
    label: 'Stripe',
    cue: {
      accent: '#635bff',
      background: '#f6f9fc',
      ink: '#0a2540',
      card: '#ffffff',
      layout: 'split',
      display: 'sans',
      density: 'airy',
      notes: ['Stripe: bright airy canvas, indigo accent, crisp developer-trust layout'],
    },
  },
  {
    match: /(^|\.)notion\.(so|com|site)$/i,
    label: 'Notion',
    cue: {
      accent: '#e05a2b',
      background: '#ffffff',
      ink: '#191918',
      card: '#fbfbfa',
      layout: 'paper',
      display: 'serif',
      density: 'airy',
      notes: ['Notion: paper-quiet workspace, warm ink, room to breathe'],
    },
  },
  {
    match: /(^|\.)airbnb\.[a-z.]+$/i,
    label: 'Airbnb',
    cue: {
      accent: '#ff385c',
      background: '#ffffff',
      ink: '#222222',
      card: '#ffffff',
      layout: 'grid',
      display: 'sans',
      radius: 'round',
      density: 'airy',
      notes: ['Airbnb: friendly rounded cards, coral signal, photography-first tiles'],
    },
  },
  {
    match: /(^|\.)apple\.com$/i,
    label: 'Apple',
    cue: {
      accent: '#0071e3',
      background: '#f5f5f7',
      ink: '#1d1d1f',
      card: '#ffffff',
      layout: 'showcase',
      display: 'sans',
      radius: 'round',
      density: 'airy',
      notes: ['Apple: centred product spotlight, generous whitespace, one blue action'],
    },
  },
  {
    match: /(^|\.)github\.com$/i,
    label: 'GitHub',
    cue: {
      accent: '#0969da',
      background: '#f6f8fa',
      ink: '#1f2328',
      card: '#ffffff',
      layout: 'split',
      display: 'sans',
      radius: 'sharp',
      density: 'compact',
      notes: ['GitHub: dense developer tool, hairline borders, functional blue links'],
    },
  },
  {
    match: /(^|\.)vercel\.com$/i,
    label: 'Vercel',
    cue: {
      accent: '#ff5a2a',
      background: '#050505',
      ink: '#fafafa',
      card: '#111111',
      layout: 'showcase',
      display: 'sans',
      radius: 'sharp',
      density: 'compact',
      notes: ['Vercel: black stage, sharp geometry, one hot accent'],
    },
  },
  {
    match: /(^|\.)figma\.com$/i,
    label: 'Figma',
    cue: {
      accent: '#0d99ff',
      background: '#f5f5f5',
      ink: '#1e1e1e',
      card: '#ffffff',
      layout: 'grid',
      display: 'sans',
      density: 'compact',
      notes: ['Figma: playful tool UI, grid of options, bright blue affordances'],
    },
  },
  {
    match: /(^|\.)spotify\.com$/i,
    label: 'Spotify',
    cue: {
      accent: '#1db954',
      background: '#121212',
      ink: '#ffffff',
      card: '#181818',
      layout: 'grid',
      display: 'sans',
      radius: 'round',
      density: 'compact',
      notes: ['Spotify: dark media tiles, one electric green, bold hierarchy'],
    },
  },
  {
    match: /(^|\.)discord\.(com|gg)$/i,
    label: 'Discord',
    cue: {
      accent: '#5865f2',
      background: '#313338',
      ink: '#f2f3f5',
      card: '#2b2d31',
      layout: 'split',
      display: 'sans',
      density: 'compact',
      notes: ['Discord: dark utility surface, blurple action, compact panels'],
    },
  },
  {
    match: /(^|\.)shopify\.com$/i,
    label: 'Shopify',
    cue: {
      accent: '#008060',
      background: '#f6f6f7',
      ink: '#1a1a1a',
      card: '#ffffff',
      layout: 'split',
      display: 'sans',
      density: 'compact',
      notes: ['Shopify: operational commerce UI, forest green, clear data rows'],
    },
  },
  {
    match: /(^|\.)supabase\.com$/i,
    label: 'Supabase',
    cue: {
      accent: '#3ecf8e',
      background: '#121212',
      ink: '#ededed',
      card: '#1c1c1c',
      layout: 'split',
      display: 'sans',
      radius: 'sharp',
      density: 'compact',
      notes: ['Supabase: dark developer console, mint signal, tight code-like density'],
    },
  },
  {
    match: /(^|\.)raycast\.com$/i,
    label: 'Raycast',
    cue: {
      accent: '#ff6363',
      background: '#111114',
      ink: '#f5f5f7',
      card: '#1a1a1f',
      layout: 'split',
      display: 'sans',
      radius: 'round',
      density: 'compact',
      notes: ['Raycast: dark launcher, coral glow, keyboard-first density'],
    },
  },
  {
    match: /(^|\.)framer\.com$/i,
    label: 'Framer',
    cue: {
      accent: '#0055ff',
      background: '#ffffff',
      ink: '#111111',
      card: '#f5f5f5',
      layout: 'showcase',
      display: 'sans',
      radius: 'round',
      density: 'airy',
      notes: ['Framer: gallery-like showcase, bold blue, large confident type'],
    },
  },
  {
    match: /(^|\.)resend\.com$/i,
    label: 'Resend',
    cue: {
      accent: '#ff6b4a',
      background: '#0a0a0a',
      ink: '#fafafa',
      card: '#141414',
      layout: 'split',
      display: 'sans',
      radius: 'sharp',
      density: 'airy',
      notes: ['Resend: minimal dark developer page, warm signal, precise spacing'],
    },
  },
  {
    match: /(^|\.)tailwindcss\.com$/i,
    label: 'Tailwind',
    cue: {
      accent: '#38bdf8',
      background: '#0f172a',
      ink: '#f8fafc',
      card: '#1e293b',
      layout: 'split',
      display: 'sans',
      radius: 'soft',
      density: 'airy',
      notes: ['Tailwind: deep slate canvas, sky-blue signal, code-sample hero'],
    },
  },
];

/** Whole-design feel notes for the known reference sites (principles, never copies). */
const KNOWN_FEEL: Record<
  string,
  { feel: string; typography?: string; surfaces?: string; motion?: string; principles: string[] }
> = {
  Linear: {
    feel: 'dark, quiet, high-craft developer tool',
    typography: 'crisp grotesque, tight tracking, compact labels',
    surfaces: 'flat panels with hairline dividers and soft glow',
    motion: 'restrained micro-transitions',
    principles: ['keep the canvas dark and calm, one indigo signal', 'compact, keyboard-first density'],
  },
  Stripe: {
    feel: 'bright, trustworthy developer-finance platform',
    typography: 'clean geometric sans, strong size contrast, tight display',
    surfaces: 'white cards, soft gradients, subtle elevation',
    motion: 'gentle fades and hover lifts',
    principles: ['airy split layout with crisp indigo accent', 'technical clarity without coldness'],
  },
  Notion: {
    feel: 'paper-quiet workspace, calm and human',
    typography: 'editorial serif headlines, readable body, generous line height',
    surfaces: 'flat paper cards, almost no borders',
    motion: 'almost static, content-first',
    principles: ['paper-like calm, generous air, warm ink', 'let text hierarchy carry the page'],
  },
  Airbnb: {
    feel: 'friendly, warm, travel-retail',
    typography: 'rounded sans, medium weight, clear prices',
    surfaces: 'soft rounded cards with light elevation',
    motion: 'playful hover and carousel motion',
    principles: ['rounded, welcoming cards and coral signal', 'photography/tile-first browsing rhythm'],
  },
  Apple: {
    feel: 'premium, restrained, product-obsessed',
    typography: 'tight display sans, huge hero, minimal copy',
    surfaces: 'large white space, subtle grey surfaces',
    motion: 'smooth cinematic transitions',
    principles: ['one centred product spotlight, lots of whitespace', 'one clear blue action per screen'],
  },
  GitHub: {
    feel: 'dense, functional developer tool',
    typography: 'utilitarian sans, small labels, monospace accents',
    surfaces: 'hairline borders, flat grey panels',
    motion: 'minimal, functional feedback',
    principles: ['dense information layout with hairline structure', 'functional blue links, zero decoration'],
  },
  Vercel: {
    feel: 'black-stage, sharp, engineering confidence',
    typography: 'bold geometric sans, tight headline, mono labels',
    surfaces: 'flat black panels, thin grey borders',
    motion: 'crisp, minimal transitions',
    principles: ['black canvas, sharp geometry, one hot accent', 'high-contrast typography as the hero'],
  },
  Figma: {
    feel: 'playful, collaborative design tool',
    typography: 'friendly geometric sans, compact labels',
    surfaces: 'white tool panels, soft cards, bright borders',
    motion: 'springy, responsive interactions',
    principles: ['grid of options with bright blue affordances', 'tool-like density with playful color'],
  },
  Spotify: {
    feel: 'dark media playground, energetic',
    typography: 'bold heavy sans, oversized headings',
    surfaces: 'dark rounded tiles, saturated covers',
    motion: 'lively hover and playback motion',
    principles: ['dark tile grid with one electric green signal', 'bold hierarchy, image-led cards'],
  },
  Discord: {
    feel: 'dark community utility, compact',
    typography: 'friendly sans, small dense labels',
    surfaces: 'layered dark panels, soft separation',
    motion: 'quick micro-interactions',
    principles: ['compact dark panels with blurple action', 'dense, social-tool layout'],
  },
  Shopify: {
    feel: 'operational commerce dashboard, practical',
    typography: 'clean sans, clear numbers and labels',
    surfaces: 'white cards on soft grey, light borders',
    motion: 'subtle, purposeful feedback',
    principles: ['data-clear commerce rows with forest-green action', 'compact operational layout'],
  },
  Supabase: {
    feel: 'dark developer console, precise and open',
    typography: 'crisp sans, monospace code accents',
    surfaces: 'flat dark panels, sharp thin borders',
    motion: 'restrained transitions',
    principles: ['dark console with mint signal and tight density', 'code-like clarity and sharp corners'],
  },
  Raycast: {
    feel: 'dark launcher, fast and tactile',
    typography: 'compact sans, small labels, strong hierarchy',
    surfaces: 'layered dark cards with soft glow',
    motion: 'snappy, keyboard-driven transitions',
    principles: ['keyboard-first compact density with coral glow', 'dark layered panels, rounded corners'],
  },
  Framer: {
    feel: 'bold creative showcase, gallery-like',
    typography: 'oversized sans display, confident spacing',
    surfaces: 'clean white canvas, rounded media cards',
    motion: 'expressive, polished motion',
    principles: ['gallery showcase with large confident type and bold blue', 'airy spacing, portfolio rhythm'],
  },
  Resend: {
    feel: 'minimal dark developer page, precise',
    typography: 'clean sans with mono code labels',
    surfaces: 'flat near-black panels, thin borders',
    motion: 'subtle reveals',
    principles: ['minimal dark canvas with warm signal and precise spacing', 'developer-first clarity'],
  },
  Tailwind: {
    feel: 'deep-slate technical canvas, practical',
    typography: 'clean sans, code-sample mono, strong scale',
    surfaces: 'slate panels with soft borders',
    motion: 'subtle transitions',
    principles: ['deep slate canvas, sky-blue signal, code-sample hero', 'airy developer-doc rhythm'],
  },
};

function layoutFromText(text: string): DesignLayout {
  const value = text.toLowerCase();
  if (/poster|magazine|centred poster|editorial column/.test(value)) return 'poster';
  if (/paper|long-form|reading|editorial paper/.test(value)) return 'paper';
  if (/grid|tile|card grid/.test(value)) return 'grid';
  if (/centre|center|spotlight|hero/.test(value)) return 'showcase';
  return 'split';
}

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

/** Turn a fetched site reference into a usable palette cue. */
export function cueFromSiteReference(ref: SiteReference): InspirationCue {
  const colors = (ref.colors ?? []).map((color) => normalizeHex(color)).filter((color): color is string => Boolean(color));
  const theme = normalizeHex(ref.themeColor);
  const all = [...new Set([...(theme ? [theme] : []), ...colors])];
  const background =
    colors.find((color) => {
      const lum = luminance(color);
      return lum < 0.16 || lum > 0.82;
    }) ??
    all[0] ??
    '#f6f7f9';
  let accent = theme ?? null;
  if (!accent || saturation(accent) < 0.18) {
    let best: { color: string; score: number } | null = null;
    for (const color of all) {
      const sat = saturation(color);
      if (sat < 0.18) continue;
      const lum = luminance(color);
      const score = sat * (lum > 0.04 && lum < 0.92 ? 1 : 0.4);
      if (!best || score > best.score) best = { color, score };
    }
    accent = best?.color ?? null;
  }
  const bg = background;
  const profile = ref.profile;
  const layout = ref.layoutGuess ?? (profile?.layout ? layoutFromText(profile.layout) : undefined);
  const cue: InspirationCue = {
    label: (ref.title ?? '').trim().slice(0, 28) || ref.host,
    host: ref.host,
    background: bg,
    accent: accent ?? undefined,
    ink: isDark(bg) ? '#f5f4ef' : '#15181c',
    card: deriveCard(bg),
    ...(layout ? { layout } : {}),
    ...(profile?.display ? { display: profile.display } : {}),
    ...(profile?.radius ? { radius: profile.radius } : {}),
    ...(profile?.density ? { density: profile.density } : {}),
    ...(profile?.feel ? { feel: profile.feel } : {}),
    ...(profile?.typography ? { typography: profile.typography } : {}),
    ...(profile?.surfaces ? { surfaces: profile.surfaces } : {}),
    ...(profile?.motion ? { motion: profile.motion } : {}),
    ...(profile?.principles?.length ? { principles: profile.principles } : {}),
    notes: [
      `read from ${ref.host}${ref.title ? ` — “${ref.title.slice(0, 60)}”` : ''}`,
      ...(profile
        ? [
            `profile: ${[profile.feel, profile.typography, profile.layout, profile.density, profile.radius]
              .filter(Boolean)
              .join(' · ')}`,
          ]
        : []),
      ...(ref.fonts?.length ? [`type hints: ${ref.fonts.slice(0, 3).join(', ')}`] : []),
    ],
  };
  return cue;
}

export function cueForLink(url: string, siteReference?: SiteReference | null): InspirationCue | null {
  const parsed = parseInspiration(url);
  if (!parsed) return null;
  if (siteReference && (siteReference.colors?.length || siteReference.themeColor || siteReference.profile)) {
    return cueFromSiteReference(siteReference);
  }
  const known = KNOWN_CUES.find((entry) => entry.match.test(parsed.host));
  if (known) {
    const feel = KNOWN_FEEL[known.label];
    return {
      label: known.label,
      host: parsed.host,
      ...known.cue,
      ...(feel ?? {}),
      notes: [...(known.cue.notes ?? []), ...(feel?.feel ? [`feel: ${feel.feel}`] : [])],
    };
  }
  // Unknown inspiration: derive one accent hue from the domain so the gallery still reacts.
  const hue = 10 + (hashString(parsed.host) % 350);
  return {
    label: parsed.host,
    host: parsed.host,
    accent: hslToHex(hue, 58, 46),
    notes: [`link noted (${parsed.host}) — palette cue derived from the domain; the designer agent can read the page when the orchestrator is online`],
  };
}

/** The first inspiration link (with its fetched/known cues) shapes the scripted directions. */
export function getInspirationCue(hints: DesignHints, siteReferences: SiteReference[] = []): InspirationCue | null {
  for (const link of hints.inspiration) {
    const parsed = parseInspiration(link);
    const ref =
      siteReferences.find((entry) => entry.url === link) ??
      siteReferences.find((entry) => parsed && entry.host === parsed.host) ??
      null;
    const cue = cueForLink(link, ref);
    if (cue) return cue;
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Reference images → palette cues (browser canvas)                    */
/* ------------------------------------------------------------------ */

function loadImage(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('image failed to load'));
    image.src = dataUrl;
  });
}

function paletteFromPixels(data: Uint8ClampedArray): Omit<ImageCue, 'id' | 'name'> {
  const buckets = new Map<string, { r: number; g: number; b: number; count: number }>();
  let total = 0;
  for (let index = 0; index < data.length; index += 4) {
    const alpha = data[index + 3];
    if (alpha < 128) continue;
    const r = data[index];
    const g = data[index + 1];
    const b = data[index + 2];
    const key = `${r >> 4}-${g >> 4}-${b >> 4}`;
    const bucket = buckets.get(key);
    if (bucket) {
      bucket.r += r;
      bucket.g += g;
      bucket.b += b;
      bucket.count += 1;
    } else {
      buckets.set(key, { r, g, b, count: 1 });
    }
    total += 1;
  }
  if (!buckets.size || !total) {
    return { background: '#f4f4f5', card: '#ffffff', ink: '#18181b', accent: '#635bff' };
  }
  const entries = [...buckets.values()]
    .map((bucket) => ({
      hex: rgbToHex(bucket.r / bucket.count, bucket.g / bucket.count, bucket.b / bucket.count),
      count: bucket.count,
    }))
    .sort((a, b) => b.count - a.count);
  const background = entries[0].hex;
  let accent = entries[0].hex;
  let bestScore = -1;
  for (const entry of entries) {
    const sat = saturation(entry.hex);
    const lum = luminance(entry.hex);
    const score = sat * (0.35 + entry.count / total) * (lum > 0.03 && lum < 0.94 ? 1 : 0.5);
    if (sat > 0.14 && score > bestScore) {
      bestScore = score;
      accent = entry.hex;
    }
  }
  if (saturation(accent) < 0.14) accent = '#635bff';
  const dark = isDark(background);
  return {
    background,
    card: deriveCard(background),
    ink: dark ? '#f5f4ef' : '#15181c',
    accent,
  };
}

/** Read the dominant palette from uploaded design reference images. */
export async function extractImageCues(attachments: Attachment[]): Promise<ImageCue[]> {
  if (typeof document === 'undefined') return [];
  const images = attachments.filter((entry) => entry.role === 'design' && entry.dataUrl).slice(0, 3);
  const cues: ImageCue[] = [];
  for (const entry of images) {
    try {
      // eslint-disable-next-line no-await-in-loop
      const image = await loadImage(entry.dataUrl as string);
      const canvas = document.createElement('canvas');
      canvas.width = 40;
      canvas.height = 40;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) continue;
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
      cues.push({ id: entry.id, name: entry.name, ...paletteFromPixels(pixels) });
    } catch {
      // Unreadable image — skip the cue rather than breaking the gallery.
    }
  }
  return cues;
}

/* ------------------------------------------------------------------ */
/* Reference cues recorded in the contract                             */
/* ------------------------------------------------------------------ */

export function buildReferenceCues(
  hints: DesignHints,
  imageCues: ImageCue[] = [],
  siteReferences: SiteReference[] = [],
): ReferenceCue[] {
  const cues: ReferenceCue[] = [];
  for (const link of hints.inspiration.slice(0, 5)) {
    const parsed = parseInspiration(link);
    const ref =
      siteReferences.find((entry) => entry.url === link) ??
      siteReferences.find((entry) => parsed && entry.host === parsed.host) ??
      null;
    const cue = cueForLink(link, ref);
    if (!cue) continue;
    const profile =
      cue.feel || cue.typography || cue.layout || cue.principles?.length
        ? {
            ...(cue.feel ? { feel: cue.feel } : {}),
            ...(cue.typography ? { typography: cue.typography } : {}),
            ...(cue.layout ? { layout: cue.layout } : {}),
            ...(cue.surfaces ? { surfaces: cue.surfaces } : {}),
            ...(cue.motion ? { motion: cue.motion } : {}),
            ...(cue.density ? { density: cue.density } : {}),
            ...(cue.radius ? { radius: cue.radius } : {}),
            ...(cue.display ? { display: cue.display } : {}),
            ...(cue.principles?.length ? { principles: cue.principles } : {}),
          }
        : undefined;
    cues.push({
      source: cue.host,
      kind: 'link',
      palette: {
        ...(cue.background ? { background: cue.background } : {}),
        ...(cue.card ? { card: cue.card } : {}),
        ...(cue.ink ? { ink: cue.ink } : {}),
        ...(cue.accent ? { accent: cue.accent } : {}),
      },
      ...(profile ? { profile } : {}),
      ...(cue.notes?.length ? { notes: cue.notes } : {}),
    });
  }
  for (const image of imageCues.slice(0, 3)) {
    cues.push({
      source: image.name,
      kind: 'image',
      palette: { background: image.background, card: image.card, ink: image.ink, accent: image.accent },
      notes: [`palette extracted from reference image “${image.name}”`],
    });
  }
  return cues.slice(0, 12);
}

/* ------------------------------------------------------------------ */
/* Scripted direction blueprints                                       */
/* ------------------------------------------------------------------ */

interface Palette {
  bg: string;
  card: string;
  ink: string;
  accent: string;
  soft: string;
  muted: string;
  danger: string;
  dark?: boolean;
}

type HintMode = 'literal' | 'background' | 'accent' | 'contrast';

interface Blueprint {
  id: string;
  name: string;
  essence: string;
  tags: string[];
  layout: DesignLayout;
  radius: DesignRadius;
  display: 'serif' | 'sans';
  density: DesignDensity;
  palette: Palette;
  hintMode: HintMode;
}

export const SCRIPTED_DESIGN_IDS = ['workbench', 'story', 'market', 'spotlight'] as const;

const LEGACY_DESIGN_IDS: Record<string, string> = {
  signature: 'workbench',
  swiss: 'market',
  midnight: 'spotlight',
  gallery: 'story',
};

const BLUEPRINTS: Blueprint[] = [
  {
    id: 'workbench',
    name: 'Workbench',
    essence:
      'A tool, not a brochure: the catalogue leads and the form sits beside it, so a returning visitor can act in one scan.',
    tags: ['Tool-first', 'Cool neutral', 'Dense catalogue'],
    layout: 'split',
    radius: 'sharp',
    display: 'sans',
    density: 'compact',
    hintMode: 'literal',
    palette: {
      bg: '#f2f5f8',
      card: '#ffffff',
      ink: '#0d1b2a',
      accent: '#1f5eff',
      soft: '#dde5ef',
      muted: '#5a6b80',
      danger: '#b42318',
    },
  },
  {
    id: 'story',
    name: 'Story Paper',
    essence:
      'Lead with the point of view: an editorial hero, generous air and a curated index that reads like a small magazine.',
    tags: ['Editorial', 'Serif', 'Generous air'],
    layout: 'paper',
    radius: 'round',
    display: 'serif',
    density: 'airy',
    hintMode: 'background',
    palette: {
      bg: '#f7f0e4',
      card: '#fffaf0',
      ink: '#2c1c15',
      accent: '#8c2f24',
      soft: '#eadbc6',
      muted: '#7a6657',
      danger: '#a83224',
    },
  },
  {
    id: 'market',
    name: 'Night Market',
    essence:
      'Make choosing the hero: high-contrast tiles, loud price tags and an acid accent that turns browsing into picking.',
    tags: ['High contrast', 'Tiles', 'Loud accent'],
    layout: 'grid',
    radius: 'sharp',
    display: 'sans',
    density: 'compact',
    hintMode: 'accent',
    palette: {
      bg: '#0e120c',
      card: '#1a2016',
      ink: '#f2f7e8',
      accent: '#c6f432',
      soft: '#26301f',
      muted: '#a1b08c',
      danger: '#ff8f7a',
      dark: true,
    },
  },
  {
    id: 'spotlight',
    name: 'Spotlight',
    essence:
      'After-hours focus: one oversized spotlight hero and a quiet ticket-like form that make the action feel considered.',
    tags: ['Dark stage', 'Centred hero', 'Quiet form'],
    layout: 'showcase',
    radius: 'soft',
    display: 'serif',
    density: 'airy',
    hintMode: 'contrast',
    palette: {
      bg: '#0e1024',
      card: '#181c3a',
      ink: '#f4f1ea',
      accent: '#ff8a5b',
      soft: '#232852',
      muted: '#a3a8cc',
      danger: '#ff9b8c',
      dark: true,
    },
  },
];

/** The brief's theme is still available for the preview's default tokens. */
function signatureFromTheme(spec: { theme?: keyof typeof THEMES }): Palette | null {
  const theme = spec.theme ? THEMES[spec.theme] : undefined;
  if (!theme) return null;
  return {
    bg: theme.bg,
    card: theme.card,
    ink: theme.ink,
    accent: theme.accent,
    soft: theme.soft,
    muted: theme.muted,
    danger: theme.danger,
  };
}

function buildFromBlueprint(
  blueprint: Blueprint,
  hints: DesignHints,
  siteCue: InspirationCue | null,
  imageCue: ImageCue | null,
  spec: { theme?: keyof typeof THEMES },
): DesignTheme {
  const base = blueprint.palette;
  const themePalette = blueprint.id === 'workbench' ? signatureFromTheme(spec) : null;
  // Workbench starts from the brief's theme only when the brief has a cool/neutral theme;
  // the other directions keep their own distinct palette so no two share a look.
  const start =
    themePalette && !hints.background && !siteCue && !imageCue && ['ocean', 'ink'].includes(String(spec.theme))
      ? { ...base, ...themePalette }
      : base;

  let bg = start.bg;
  let card = start.card;
  let ink = start.ink;
  let accent = start.accent;
  let cueFrom: string | undefined;
  const referenceNotes: string[] = [];
  const siteLabel = siteCue?.label;
  const imageLabel = imageCue ? `reference image “${imageCue.name}”` : null;
  // One direction translates the reference's whole feel (layout rhythm + type voice + density + shape);
  // the other three stay contrasting territories and borrow at most the palette or one trait.
  const referenceLed = Boolean(siteCue && siteCue.layout && siteCue.layout === blueprint.layout);
  const display = referenceLed && siteCue?.display ? siteCue.display : blueprint.display;
  const radius = referenceLed && siteCue?.radius ? siteCue.radius : blueprint.radius;
  const density = referenceLed && siteCue?.density ? siteCue.density : blueprint.density;

  switch (blueprint.hintMode) {
    case 'literal': {
      if (hints.background) bg = hints.background;
      else if (siteCue?.background) {
        bg = siteCue.background;
        cueFrom = siteLabel;
      } else if (imageCue) {
        bg = imageCue.background;
        cueFrom = imageLabel ?? undefined;
      }

      if (hints.accent) accent = hints.accent;
      else if (siteCue?.accent) {
        accent = siteCue.accent;
        cueFrom = cueFrom ?? siteLabel;
      } else if (imageCue) {
        accent = imageCue.accent;
        cueFrom = cueFrom ?? imageLabel ?? undefined;
      }

      if (hints.text) ink = hints.text;
      else if (!hints.background && siteCue?.ink) ink = siteCue.ink;
      else if (!hints.background && imageCue?.ink) ink = imageCue.ink;
      else ink = isDark(bg) ? '#f4f1ea' : '#101820';

      if (hints.surface) card = hints.surface;
      else if (!hints.background && siteCue?.card) card = siteCue.card;
      else if (!hints.background && imageCue?.card) card = imageCue.card;
      else card = deriveCard(bg);
      break;
    }
    case 'background': {
      if (hints.background) bg = hints.background;
      else if (siteCue?.background) {
        bg = mixHex(siteCue.background, start.bg, 0.72);
        cueFrom = siteLabel;
      } else if (imageCue) {
        bg = mixHex(imageCue.background, start.bg, 0.78);
        cueFrom = imageLabel ?? undefined;
      }

      if (hints.text) ink = hints.text;
      else ink = isDark(bg) ? '#f4f1ea' : start.ink;

      if (hints.accent) accent = mixHex(hints.accent, start.accent, 0.55);
      else if (siteCue?.accent) {
        accent = mixHex(siteCue.accent, start.accent, 0.3);
        cueFrom = cueFrom ?? siteLabel;
      } else if (imageCue) {
        accent = mixHex(imageCue.accent, start.accent, 0.3);
        cueFrom = cueFrom ?? imageLabel ?? undefined;
      }

      if (hints.surface) card = hints.surface;
      else card = deriveCard(bg);
      break;
    }
    case 'accent': {
      // High-contrast tile direction: only a dark background hint applies (light hints would break the tiles).
      if (hints.background && isDark(hints.background)) bg = hints.background;
      if (hints.accent) accent = hints.accent;
      else if (siteCue?.accent) {
        accent = siteCue.accent;
        cueFrom = siteLabel;
      } else if (imageCue) {
        accent = imageCue.accent;
        cueFrom = imageLabel ?? undefined;
      }

      if (hints.text) ink = hints.text;
      else ink = isDark(bg) ? '#f4f7ec' : start.ink;
      if (hints.surface) card = hints.surface;
      else card = deriveCard(bg);
      break;
    }
    case 'contrast': {
      // Dark stage: background hints tint the canvas, never turn it light.
      if (hints.background) {
        bg = isDark(hints.background) ? hints.background : mixHex(start.bg, hints.background, 0.88);
      } else if (siteCue?.background && isDark(siteCue.background)) {
        bg = mixHex(siteCue.background, start.bg, 0.55);
        cueFrom = siteLabel;
      } else if (imageCue && isDark(imageCue.background)) {
        bg = mixHex(imageCue.background, start.bg, 0.6);
        cueFrom = imageLabel ?? undefined;
      }

      if (hints.accent) accent = mixHex(hints.accent, start.accent, 0.5);
      else if (siteCue?.accent) {
        accent = mixHex(siteCue.accent, start.accent, 0.4);
        cueFrom = cueFrom ?? siteLabel;
      } else if (imageCue) {
        accent = mixHex(imageCue.accent, start.accent, 0.4);
        cueFrom = cueFrom ?? imageLabel ?? undefined;
      }

      if (hints.text) ink = hints.text;
      else ink = isDark(bg) ? '#f4f1ea' : '#16181a';
      if (hints.surface) card = hints.surface;
      else card = deriveCard(bg);
      break;
    }
  }

  if (referenceLed && siteCue) {
    cueFrom = cueFrom ?? siteLabel;
    referenceNotes.push(
      `reference-led: translates ${siteCue.label}’s whole feel${siteCue.feel ? ` (${siteCue.feel})` : ''} — ${blueprint.layout} layout rhythm, ${display} display voice, ${density} density, ${radius} shape`,
    );
    if (siteCue.typography) referenceNotes.push(`typography: ${siteCue.typography}`);
    if (siteCue.surfaces) referenceNotes.push(`surfaces: ${siteCue.surfaces}`);
    if (siteCue.motion) referenceNotes.push(`motion: ${siteCue.motion}`);
    if (siteCue.principles?.length) referenceNotes.push(...siteCue.principles.map((principle) => `principle: ${principle}`));
  }
  if (siteCue?.notes?.length) referenceNotes.push(...siteCue.notes);
  if (imageCue) referenceNotes.push(`palette extracted from reference image “${imageCue.name}”`);

  const dark = isDark(bg);
  return {
    id: blueprint.id,
    name: blueprint.name,
    essence: blueprint.essence,
    tags: referenceLed ? ['Reference-led', ...blueprint.tags.slice(0, 2)] : blueprint.tags,
    layout: blueprint.layout,
    radius,
    display,
    density,
    bg,
    card,
    ink,
    accent,
    soft: mixHex(accent, bg, 0.16),
    muted: mixHex(ink, bg, 0.56),
    danger: dark ? '#ff9a8c' : start.danger,
    dark,
    customized: Boolean(hasAnyHints(hints) || siteCue || imageCue),
    ...(cueFrom ? { cueFrom } : {}),
    ...(referenceNotes.length ? { references: referenceNotes } : {}),
    source: 'scripted',
  };
}

/* ------------------------------------------------------------------ */
/* Normalising stored/agent-authored directions                        */
/* ------------------------------------------------------------------ */

const LAYOUTS: DesignLayout[] = ['split', 'paper', 'grid', 'showcase', 'poster'];
const RADII: DesignRadius[] = ['soft', 'sharp', 'round'];
const DENSITIES: DesignDensity[] = ['airy', 'compact'];

function slugId(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'direction'
  );
}

const PROTOTYPE_KINDS: PrototypeSectionKind[] = [
  'hero',
  'board',
  'cards',
  'list',
  'form',
  'stats',
  'steps',
  'tabs',
  'text',
  'result',
];

function text(value: unknown, max: number): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : undefined;
}

function normalizePrototype(value: unknown): PrototypeBlueprint | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const raw = value as Partial<PrototypeBlueprint>;
  const summary = text(raw.summary, 400);
  if (!summary) return undefined;
  const primaryKind = [
    'game',
    'catalog',
    'form',
    'calculator',
    'editor',
    'dashboard',
    'chat',
    'other',
  ].includes(raw.primaryKind as string)
    ? (raw.primaryKind as PrototypeBlueprint['primaryKind'])
    : 'other';
  const sections: PrototypeSection[] = [];
  for (const entry of Array.isArray(raw.sections) ? raw.sections.slice(0, 10) : []) {
    if (!entry || typeof entry !== 'object') continue;
    const section = entry as Partial<PrototypeSection>;
    if (!PROTOTYPE_KINDS.includes(section.kind as PrototypeSectionKind)) continue;
    const id = text(section.id, 48) ?? `section-${sections.length + 1}`;
    const items = Array.isArray(section.items)
      ? section.items
          .filter((item) => item && typeof item === 'object' && typeof item.label === 'string' && item.label.trim())
          .slice(0, 12)
          .map((item) => ({
            label: String(item.label).trim().slice(0, 80),
            ...(text(item.value, 80) ? { value: text(item.value, 80) } : {}),
            ...(text(item.hint, 160) ? { hint: text(item.hint, 160) } : {}),
          }))
      : undefined;
    sections.push({
      id,
      kind: section.kind as PrototypeSectionKind,
      ...(text(section.title, 100) ? { title: text(section.title, 100) } : {}),
      ...(text(section.copy, 320) ? { copy: text(section.copy, 320) } : {}),
      ...(text(section.variant, 40) ? { variant: text(section.variant, 40) } : {}),
      ...(typeof section.columns === 'number' && Number.isFinite(section.columns)
        ? { columns: Math.max(1, Math.min(6, Math.round(section.columns))) }
        : {}),
      ...(items && items.length ? { items } : {}),
      ...(Array.isArray(section.fieldIds)
        ? {
            fieldIds: section.fieldIds
              .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
              .slice(0, 12),
          }
        : {}),
      ...(text(section.actionLabel, 40) ? { actionLabel: text(section.actionLabel, 40) } : {}),
    });
  }
  if (!sections.length) return undefined;
  return {
    summary,
    primaryKind,
    interaction: Array.isArray(raw.interaction)
      ? raw.interaction
          .filter((step): step is string => typeof step === 'string' && step.trim().length > 0)
          .map((step) => step.trim().slice(0, 180))
          .slice(0, 10)
      : [],
    sections,
  };
}

/** Validate/normalise directions coming from a contract, snapshot, or agent. */
export function normalizeDesignDirections(value: unknown): DesignDirection[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const directions: DesignDirection[] = [];
  for (const raw of value.slice(0, 6)) {
    if (!raw || typeof raw !== 'object') continue;
    const entry = raw as Partial<DesignDirection>;
    const bg = normalizeHex(entry.bg);
    const card = normalizeHex(entry.card);
    const ink = normalizeHex(entry.ink);
    const accent = normalizeHex(entry.accent);
    if (!bg || !card || !ink || !accent) continue;
    const name = typeof entry.name === 'string' && entry.name.trim() ? entry.name.trim().slice(0, 60) : 'Untitled direction';
    let id = typeof entry.id === 'string' && entry.id.trim() ? slugId(entry.id) : slugId(name);
    if (seen.has(id)) id = `${id}-${directions.length + 1}`;
    seen.add(id);
    const soft = normalizeHex(entry.soft) ?? mixHex(accent, bg, 0.16);
    const muted = normalizeHex(entry.muted) ?? mixHex(ink, bg, 0.56);
    const danger = normalizeHex(entry.danger) ?? (isDark(bg) ? '#ff9a8c' : '#a83224');
    const layout = LAYOUTS.includes(entry.layout as DesignLayout) ? (entry.layout as DesignLayout) : 'split';
    const radius = RADII.includes(entry.radius as DesignRadius) ? (entry.radius as DesignRadius) : 'soft';
    const density = DENSITIES.includes(entry.density as DesignDensity) ? (entry.density as DesignDensity) : 'airy';
    const prototype = normalizePrototype(entry.prototype);
    directions.push({
      id,
      name,
      essence:
        typeof entry.essence === 'string' && entry.essence.trim()
          ? entry.essence.trim().slice(0, 280)
          : `${name} direction`,
      tags: Array.isArray(entry.tags)
        ? entry.tags.filter((tag): tag is string => typeof tag === 'string' && tag.trim().length > 0).slice(0, 6)
        : [],
      layout,
      radius,
      display: entry.display === 'serif' ? 'serif' : 'sans',
      density,
      bg,
      card,
      ink,
      accent,
      soft,
      muted,
      danger,
      dark: typeof entry.dark === 'boolean' ? entry.dark : isDark(bg),
      ...(entry.source === 'scripted' || entry.source === 'agent' ? { source: entry.source } : {}),
      ...(typeof entry.cueFrom === 'string' && entry.cueFrom.trim() ? { cueFrom: entry.cueFrom.trim().slice(0, 80) } : {}),
      ...(Array.isArray(entry.references)
        ? {
            references: entry.references
              .filter((note): note is string => typeof note === 'string' && note.trim().length > 0)
              .slice(0, 8),
          }
        : {}),
      ...(prototype ? { prototype } : {}),
    });
  }
  return directions;
}

/** Resolve legacy ids (signature/swiss/midnight/gallery) and keep a valid selection. */
export function normalizeDesignId(id: unknown, available: { id: string }[] = []): string {
  const candidate = typeof id === 'string' ? id : '';
  const mapped = LEGACY_DESIGN_IDS[candidate] ?? candidate;
  if (available.length) {
    if (available.some((entry) => entry.id === mapped)) return mapped;
    if (available.some((entry) => entry.id === candidate)) return candidate;
    return available[0].id;
  }
  return mapped || 'workbench';
}

/* ------------------------------------------------------------------ */
/* Public API                                                          */
/* ------------------------------------------------------------------ */

export interface BuildDesignsOptions {
  directions?: DesignDirection[];
  imageCues?: ImageCue[];
  siteReferences?: SiteReference[];
}

/** Four live design directions for the current app, shaped by the developer's hints and references. */
export function buildDesigns(
  spec: { theme?: keyof typeof THEMES },
  hints: DesignHints,
  options: BuildDesignsOptions = {},
): DesignTheme[] {
  const authored = normalizeDesignDirections(options.directions);
  if (authored.length) {
    return authored.map((direction) => ({
      ...direction,
      source: direction.source ?? 'agent',
      customized: hasAnyHints(hints) || Boolean(direction.references?.length) || Boolean(direction.cueFrom),
    }));
  }

  const siteCue = getInspirationCue(hints, options.siteReferences ?? []);
  const imageCue = options.imageCues?.[0] ?? null;
  return BLUEPRINTS.map((blueprint) => buildFromBlueprint(blueprint, hints, siteCue, imageCue, spec));
}

export function designById(designs: DesignTheme[], id: DesignId): DesignTheme {
  const mapped = LEGACY_DESIGN_IDS[id] ?? id;
  return designs.find((design) => design.id === id) ?? designs.find((design) => design.id === mapped) ?? designs[0];
}

export const DESIGN_ACCENT_PRESETS: { label: string; value: string }[] = [
  { label: 'Signal orange', value: '#e8481c' },
  { label: 'Indigo', value: '#635bff' },
  { label: 'Sea glass', value: '#0d7088' },
  { label: 'Forest', value: '#3c6a3a' },
  { label: 'Plum', value: '#7a3e8f' },
  { label: 'Onyx', value: '#1c2422' },
];
