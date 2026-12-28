import type { MotifName, SliderKey, Sliders, ThemeName } from '../types';

export {
  BLOCKS,
  BLOCK_BY_KEY,
  INTERFACE_KEYS,
  LANES,
  LOOP_KEYS,
  MODIFIER_KEYS,
  PALETTE,
  PALETTE_BY_KEY,
  TOGGLEABLE_INTERFACES,
  isKnownBlockKey,
  isLoopKey,
  isModifierKey,
  isOptionalKey,
  kindLabel,
  laneForKind,
} from './blocks';
export type { BlockGroup, BlockMeta, PaletteItem } from './blocks';

export interface SliderDef {
  key: SliderKey;
  label: string;
  group: 'core' | 'guardrail';
  hint: string;
}

export const SLIDERS: SliderDef[] = [
  { key: 'performance', label: 'Performance', group: 'core', hint: 'Raw throughput and work done per request' },
  { key: 'speed', label: 'Speed', group: 'core', hint: 'Latency from tap to response' },
  { key: 'reliability', label: 'Reliability', group: 'core', hint: 'Uptime, retries and graceful failure' },
  { key: 'concurrency', label: 'Concurrency', group: 'core', hint: 'Many people acting on the same data at once' },
  { key: 'cost', label: 'Cost efficiency', group: 'guardrail', hint: 'Spend less when nobody is using the app' },
  { key: 'security', label: 'Security', group: 'guardrail', hint: 'Validate, rate-limit and protect data' },
  { key: 'observability', label: 'Observability', group: 'guardrail', hint: 'Traces, logs and metrics you can act on' },
  { key: 'consistency', label: 'Consistency', group: 'guardrail', hint: 'Strong reads and no double-booking' },
];

export const SLIDER_BY_KEY = Object.fromEntries(SLIDERS.map((s) => [s.key, s])) as Record<SliderKey, SliderDef>;

export const DEFAULT_SLIDERS: Sliders = {
  performance: 58,
  speed: 62,
  reliability: 64,
  concurrency: 48,
  cost: 55,
  security: 52,
  observability: 44,
  consistency: 60,
};

export const DEFAULT_AUDIENCE = 'Local hobbyists and first-timers';
export const DEFAULT_PROBLEM =
  'Trying pottery feels like a big commitment, while small classes are hard to fill.';
export const DIRECTION_MIN = 0;
export const DIRECTION_MAX = 5;
export const DEFAULT_OPTION_COUNT = 3;

export function sliderLevel(value: number): string {
  if (value <= 25) return 'Low';
  if (value <= 45) return 'Light';
  if (value <= 65) return 'Balanced';
  if (value <= 82) return 'High';
  return 'Max';
}

export interface PreviewTheme {
  label: string;
  bg: string;
  card: string;
  ink: string;
  accent: string;
  soft: string;
  muted: string;
  danger: string;
  display: 'serif' | 'sans';
}

export const THEMES: Record<ThemeName, PreviewTheme> = {
  clay: {
    label: 'Clay',
    bg: '#f0e6d6',
    card: '#fbf6ec',
    ink: '#2a1d17',
    accent: '#c44d2c',
    soft: '#e6d4bd',
    muted: '#7c6a5c',
    danger: '#a83224',
    display: 'serif',
  },
  moss: {
    label: 'Moss',
    bg: '#ebeee0',
    card: '#f8f9f1',
    ink: '#1f2a1c',
    accent: '#3c6a3a',
    soft: '#d8dfc6',
    muted: '#66735f',
    danger: '#a13428',
    display: 'sans',
  },
  butter: {
    label: 'Butter',
    bg: '#f8ecc4',
    card: '#fffaf0',
    ink: '#2e2412',
    accent: '#b84512',
    soft: '#efd995',
    muted: '#806f4f',
    danger: '#a13428',
    display: 'sans',
  },
  ocean: {
    label: 'Ocean',
    bg: '#e2edef',
    card: '#f7fbfb',
    ink: '#12282e',
    accent: '#0d7088',
    soft: '#c5dde1',
    muted: '#587078',
    danger: '#a13428',
    display: 'serif',
  },
  ink: {
    label: 'Ink',
    bg: '#e9e6f2',
    card: '#fbfaff',
    ink: '#1d1930',
    accent: '#5a3fe0',
    soft: '#d4cdea',
    muted: '#6e6885',
    danger: '#a13428',
    display: 'serif',
  },
};

export const MOTIF_BY_THEME: Record<ThemeName, MotifName> = {
  clay: 'wheel',
  moss: 'leaf',
  butter: 'grain',
  ocean: 'wave',
  ink: 'spark',
};


