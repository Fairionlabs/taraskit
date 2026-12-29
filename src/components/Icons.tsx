import type { CSSProperties, ReactNode } from 'react';
import type { BlockKey, MotifName } from '../types';

export type IconName =
  | 'sparkles'
  | 'plus'
  | 'minus'
  | 'x'
  | 'check'
  | 'arrow-right'
  | 'arrow-up-right'
  | 'copy'
  | 'download'
  | 'reset'
  | 'desktop'
  | 'phone'
  | 'play'
  | 'code'
  | 'book'
  | 'compass'
  | 'search'
  | 'lock'
  | 'info'
  | 'warn'
  | 'chevron-down'
  | 'chevron-right'
  | 'chevron-left'
  | 'drag'
  | 'sliders'
  | 'target'
  | 'layers'
  | 'expand'
  | 'collapse'
  | 'palette'
  | 'link'
  | 'history'
  | 'grid'
  | 'keyboard'
  | 'terminal'
  | 'refresh'
  | 'branch'
  | 'maximize'
  | 'minimize'
  | 'pin';

const PATHS: Record<IconName, ReactNode> = {
  sparkles: (
    <>
      <path d="m11 3 1.7 4.8L17.5 9.5l-4.8 1.7L11 16l-1.7-4.8L4.5 9.5l4.8-1.7L11 3Z" />
      <path d="m18.5 14 .9 2.6 2.6.9-2.6.9-.9 2.6-.9-2.6-2.6-.9 2.6-.9.9-2.6Z" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  x: <path d="m6 6 12 12M18 6 6 18" />,
  check: <path d="m5 12.5 4.2 4.2L19 7" />,
  'arrow-right': <path d="M4 12h16m0 0-6-6m6 6-6 6" />,
  'arrow-up-right': <path d="M7 17 17 7M9 7h8v8" />,
  copy: (
    <>
      <rect x="8" y="8" width="12" height="12" rx="2" />
      <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
    </>
  ),
  download: <path d="M12 3v12m0 0 4.5-4.5M12 15l-4.5-4.5M4 19h16" />,
  reset: (
    <>
      <path d="M4 4v6h6" />
      <path d="M4.5 10a8 8 0 1 1 1.7 8.3" />
    </>
  ),
  desktop: (
    <>
      <rect x="3" y="4" width="18" height="12" rx="2" />
      <path d="M8 20h8M12 16v4" />
    </>
  ),
  phone: (
    <>
      <rect x="7" y="2.5" width="10" height="19" rx="2.5" />
      <path d="M11 18.5h2" />
    </>
  ),
  play: <path d="M8 5.5v13l10-6.5-10-6.5Z" />,
  code: <path d="m8 7-5 5 5 5m8-10 5 5-5 5M14 4l-4 16" />,
  book: (
    <>
      <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5v-15Z" />
      <path d="M4 20.5A2.5 2.5 0 0 1 6.5 18H20v3H6.5A2.5 2.5 0 0 1 4 20.5Z" />
      <path d="M8 7.5h8M8 11h5" />
    </>
  ),
  compass: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m15.5 8.5-2.2 4.8-4.8 2.2 2.2-4.8 4.8-2.2Z" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="6" />
      <path d="m20 20-4.5-4.5" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5M12 7.5v.5" />
    </>
  ),
  warn: (
    <>
      <path d="M12 4 2.8 19.5h18.4L12 4Z" />
      <path d="M12 9.5v4.5M12 16.5v.5" />
    </>
  ),
  'chevron-down': <path d="m6 9 6 6 6-6" />,
  'chevron-right': <path d="m9 6 6 6-6 6" />,
  'chevron-left': <path d="m15 6-6 6 6 6" />,
  drag: (
    <>
      <circle cx="9" cy="6" r="1" fill="currentColor" stroke="none" />
      <circle cx="15" cy="6" r="1" fill="currentColor" stroke="none" />
      <circle cx="9" cy="12" r="1" fill="currentColor" stroke="none" />
      <circle cx="15" cy="12" r="1" fill="currentColor" stroke="none" />
      <circle cx="9" cy="18" r="1" fill="currentColor" stroke="none" />
      <circle cx="15" cy="18" r="1" fill="currentColor" stroke="none" />
    </>
  ),
  sliders: (
    <>
      <path d="M4 7h6m4 0h6M4 17h2m4 0h10" />
      <circle cx="12" cy="7" r="2" />
      <circle cx="8" cy="17" r="2" />
    </>
  ),
  target: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="4.5" />
      <circle cx="12" cy="12" r="1" fill="currentColor" stroke="none" />
    </>
  ),
  layers: <path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5" />,
  expand: <path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5" />,
  collapse: <path d="M4 9h5V4M20 9h-5V4M4 15h5v5M20 15h-5v5" />,
  palette: (
    <>
      <path d="M12 3a9 9 0 1 0 0 18h1.2a1.8 1.8 0 0 0 1.3-3.1 1.8 1.8 0 0 1 1.3-3.1H18a3 3 0 0 0 3-3A8.8 8.8 0 0 0 12 3Z" />
      <circle cx="7.8" cy="11" r="1" fill="currentColor" stroke="none" />
      <circle cx="10.2" cy="7.4" r="1" fill="currentColor" stroke="none" />
      <circle cx="14.6" cy="7.4" r="1" fill="currentColor" stroke="none" />
    </>
  ),
  link: (
    <>
      <path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1.2 1.2" />
      <path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2" />
    </>
  ),
  history: (
    <>
      <path d="M3.2 10.8a8.8 8.8 0 1 1 2.1 6.6" />
      <path d="M3.2 10.8 1 8.6m2.2 2.2 2.4-2" />
      <path d="M12 7.5V12l3.2 1.9" />
    </>
  ),
  grid: (
    <>
      <rect x="3.5" y="3.5" width="7" height="7" rx="1.8" />
      <rect x="13.5" y="3.5" width="7" height="7" rx="1.8" />
      <rect x="3.5" y="13.5" width="7" height="7" rx="1.8" />
      <rect x="13.5" y="13.5" width="7" height="7" rx="1.8" />
    </>
  ),
  keyboard: (
    <>
      <rect x="2.5" y="6" width="19" height="12" rx="2.4" />
      <path d="M6 10h.01M9.5 10h.01M13 10h.01M16.5 10h.01M6 13.5h.01M18 13.5h.01M9.5 14h5" />
    </>
  ),
  terminal: (
    <>
      <path d="m4.5 7 4.5 4.5L4.5 16" />
      <path d="M12 16h7.5" />
    </>
  ),
  refresh: (
    <>
      <path d="M20 11a8 8 0 0 0-14.5-4.5L4 8" />
      <path d="M4 4v4h4" />
      <path d="M4 13a8 8 0 0 0 14.5 4.5L20 16" />
      <path d="M20 20v-4h-4" />
    </>
  ),
  branch: (
    <>
      <circle cx="6" cy="5" r="2" />
      <circle cx="6" cy="19" r="2" />
      <circle cx="18" cy="8" r="2" />
      <path d="M6 7v10M18 10c0 4-12 2-12 7" />
    </>
  ),
  maximize: (
    <>
      <path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M8 21H5a2 2 0 0 1-2-2v-3M16 21h3a2 2 0 0 0 2-2v-3" />
    </>
  ),
  minimize: (
    <>
      <path d="M8 3v3a2 2 0 0 1-2 2H3M16 3v3a2 2 0 0 0 2 2h3M8 21v-3a2 2 0 0 0-2-2H3M16 21v-3a2 2 0 0 1 2-2h3" />
    </>
  ),
  pin: (
    <>
      <path d="M9 3h6l-1 6 4 3v2H6v-2l4-3-1-6Z" />
      <path d="M12 14v7" />
    </>
  ),
};

const BLOCK_ICONS: Record<BlockKey, ReactNode> = {
  ui: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2.5" />
      <path d="M3 9h18M9 9v11" />
    </>
  ),
  io: <path d="M4 8h14m0 0-3-3m3 3-3 3M20 16H6m0 0 3-3m-3 3 3 3" />,
  storage: (
    <>
      <ellipse cx="12" cy="6" rx="7" ry="3" />
      <path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6" />
    </>
  ),
  processing: (
    <>
      <path d="M4 7h6m4 0h6M4 17h2m4 0h10" />
      <circle cx="12" cy="7" r="2" />
      <circle cx="8" cy="17" r="2" />
    </>
  ),
  api: (
    <>
      <path d="M4 8h13m0 0-3-3m3 3-3 3M20 16H7m0 0 3-3m-3 3 3 3" />
      <path d="M3 4.5v15" strokeDasharray="2 3" />
    </>
  ),
  mcp: (
    <>
      <rect x="3" y="7" width="18" height="10" rx="3" />
      <path d="M7 7v10M12 7v10M17 7v10" strokeDasharray="2 3" />
    </>
  ),
  cache: <path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z" />,
  queue: <path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5" />,
  realtime: (
    <>
      <circle cx="12" cy="12" r="2" />
      <path d="M7.8 7.8a6 6 0 0 0 0 8.4M16.2 7.8a6 6 0 0 1 0 8.4M4.9 4.9a10 10 0 0 0 0 14.2M19.1 4.9a10 10 0 0 1 0 14.2" />
    </>
  ),
  auth: (
    <>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="6" />
      <path d="m20 20-4.5-4.5" />
    </>
  ),
  ratelimit: (
    <>
      <path d="M4 17a8 8 0 1 1 16 0" />
      <path d="m12 13 4-4" />
      <circle cx="12" cy="13" r="1" fill="currentColor" stroke="none" />
    </>
  ),
  telemetry: <path d="M3 12h4l2.5-7 5 14L17 12h4" />,
};

interface IconProps {
  name: IconName;
  size?: number;
  className?: string;
  strokeWidth?: number;
}

export function Icon({ name, size = 18, className, strokeWidth = 1.6 }: IconProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {PATHS[name]}
    </svg>
  );
}

export function BlockIcon({ blockKey, size = 18, className }: { blockKey: BlockKey; size?: number; className?: string }) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {BLOCK_ICONS[blockKey] ?? (
        <>
          <rect x="4" y="4" width="16" height="16" rx="4" />
          <path d="M9 12h6M12 9v6" />
        </>
      )}
    </svg>
  );
}

export function LogoMark({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <rect width="32" height="32" rx="8" fill="var(--ink-950)" />
      <rect x="6.5" y="6.5" width="8.5" height="8.5" rx="2.2" fill="var(--paper)" />
      <rect x="17" y="6.5" width="8.5" height="8.5" rx="2.2" fill="var(--orange)" />
      <rect x="6.5" y="17" width="8.5" height="8.5" rx="2.2" fill="var(--paper)" />
      <rect x="17" y="17" width="8.5" height="8.5" rx="2.2" fill="#566a64" />
    </svg>
  );
}

export function Motif({ name, className, style }: { name: MotifName; className?: string; style?: CSSProperties }) {
  let art: ReactNode;
  switch (name) {
    case 'wheel':
      art = (
        <>
          <circle cx="60" cy="60" r="46" />
          <circle cx="60" cy="60" r="30" />
          <circle cx="60" cy="60" r="11" />
          <path d="M60 14v92M14 60h92M27.5 27.5l65 65M92.5 27.5l-65 65" />
        </>
      );
      break;
    case 'leaf':
      art = (
        <>
          <path d="M100 16C52 16 20 42 20 80c0 11 4 19 11 25 31-2 65-28 69-89Z" />
          <path d="M24 102c18-28 42-48 68-64M42 82c0-12-1-20-4-27M58 68c1-12 0-20-3-28M70 56c2-10 2-18 0-25" />
        </>
      );
      break;
    case 'grain':
      art = (
        <>
          <path d="M60 110V26" />
          <path d="M60 44c-11-2-18-9-20-20 11 2 18 9 20 20Zm0 0c11-2 18-9 20-20-11 2-18 9-20 20ZM60 66c-11-2-18-9-20-20 11 2 18 9 20 20Zm0 0c11-2 18-9 20-20-11 2-18 9-20 20ZM60 88c-11-2-18-9-20-20 11 2 18 9 20 20Zm0 0c11-2 18-9 20-20-11 2-18 9-20 20Z" />
        </>
      );
      break;
    case 'wave':
      art = (
        <>
          <circle cx="88" cy="28" r="10" />
          <path d="M6 48c14-18 28-18 42 0s28 18 42 0 22-16 26-8M6 68c14-18 28-18 42 0s28 18 42 0 22-16 26-8M6 88c14-18 28-18 42 0s28 18 42 0 22-16 26-8" />
        </>
      );
      break;
    case 'spark':
      art = (
        <>
          <path d="M60 12v96M18 36l84 48M102 36 18 84" />
          <circle cx="60" cy="60" r="13" />
          <circle cx="60" cy="60" r="4" fill="currentColor" stroke="none" />
        </>
      );
      break;
    case 'grid':
    default:
      art = (
        <>
          <rect x="12" y="12" width="40" height="40" rx="9" />
          <rect x="68" y="12" width="40" height="40" rx="9" fill="currentColor" fillOpacity="0.16" />
          <rect x="12" y="68" width="40" height="40" rx="9" />
          <rect x="68" y="68" width="40" height="40" rx="9" />
          <path d="M32 32h0M88 88h0" strokeWidth="5" strokeLinecap="round" />
        </>
      );
  }
  return (
    <svg
      className={className}
      style={style}
      viewBox="0 0 120 120"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {art}
    </svg>
  );
}
