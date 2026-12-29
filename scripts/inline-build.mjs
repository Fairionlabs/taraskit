/**
 * Post-build step: turn dist/index.html into one self-contained file so the
 * prototype also works when opened straight from disk (file://), where Chrome
 * refuses to load external module scripts, stylesheets and fonts (CORS).
 *
 * - JS bundle  -> inline <script type="module">
 * - CSS bundle -> inline <style>, with font URLs rewritten to data: URIs
 * - dist/assets -> removed once everything is embedded
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const htmlPath = path.join(dist, 'index.html');

if (!fs.existsSync(htmlPath)) {
  console.error('[inline-build] dist/index.html not found — run vite build first.');
  process.exit(1);
}

let html = fs.readFileSync(htmlPath, 'utf8');

// 0. Remove the dev-only file:// redirect (the built file is already self-contained).
html = html.replace(/<script\b[^>]*data-dev-redirect[^>]*>[\s\S]*?<\/script>\s*/i, '');

const MIME = {
  woff2: 'font/woff2',
  woff: 'font/woff',
  ttf: 'font/ttf',
  otf: 'font/otf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  svg: 'image/svg+xml',
  webp: 'image/webp',
};

function dataUri(filePath) {
  const ext = path.extname(filePath).slice(1).toLowerCase();
  const mime = MIME[ext] ?? 'application/octet-stream';
  return `data:${mime};base64,${fs.readFileSync(filePath).toString('base64')}`;
}

function resolveAsset(ref) {
  const clean = ref.replace(/^\.?\//, '');
  return path.join(dist, clean);
}

// 1. Inline every stylesheet, embedding fonts/images as data URIs.
let cssInlined = 0;
html = html.replace(/<link\b[^>]*rel=["']stylesheet["'][^>]*>/gi, (tag) => {
  const href = tag.match(/href=["']([^"']+)["']/i)?.[1];
  if (!href) return tag;
  const cssPath = resolveAsset(href);
  if (!fs.existsSync(cssPath)) {
    console.warn(`[inline-build] stylesheet not found: ${href}`);
    return tag;
  }
  let css = fs.readFileSync(cssPath, 'utf8');
  css = css.replace(/url\((['"]?)([^)'"]+\.(?:woff2?|ttf|otf|png|jpe?g|svg|webp))\1\)/gi, (match, _quote, ref) => {
    if (/^(data:|https?:|#)/i.test(ref)) return match;
    // Vite emits font URLs relative to the stylesheet itself (e.g. ./font.woff2),
    // so resolve against the CSS file's folder first and fall back to dist/.
    const candidates = [path.resolve(path.dirname(cssPath), ref), resolveAsset(ref)];
    const assetPath = candidates.find((candidate) => fs.existsSync(candidate));
    if (!assetPath) {
      console.warn(`[inline-build] asset not found for ${ref}`);
      return match;
    }
    return `url("${dataUri(assetPath)}")`;
  });
  cssInlined += 1;
  return `<style>${css.replace(/<\/style/gi, '<\\/style')}</style>`;
});

// 2. Inline the module script (Vite emits a single entry chunk for this app).
let jsInlined = 0;
html = html.replace(/<script\b[^>]*type=["']module["'][^>]*src=["']([^"']+)["'][^>]*>\s*<\/script>/gi, (_tag, src) => {
  const jsPath = resolveAsset(src);
  if (!fs.existsSync(jsPath)) {
    console.warn(`[inline-build] module script not found: ${src}`);
    return _tag;
  }
  const js = fs.readFileSync(jsPath, 'utf8').replace(/<\/script/gi, '<\\/script');
  jsInlined += 1;
  return `<script type="module">${js}</script>`;
});

// 2b. Inline favicons / touch icons as data URIs so dist/index.html stays self-contained.
html = html.replace(/<link\b[^>]*rel=["'](?:icon|apple-touch-icon|shortcut icon)["'][^>]*>/gi, (tag) => {
  const href = tag.match(/href=["']([^"']+)["']/i)?.[1];
  if (!href || /^data:/i.test(href)) return tag;
  const assetPath = resolveAsset(href);
  if (!fs.existsSync(assetPath)) return tag;
  return tag.replace(href, dataUri(assetPath));
});

// 3. Drop preload hints — everything they point at is already inline.
html = html.replace(/<link\b[^>]*rel=["']modulepreload["'][^>]*>\s*/gi, '');

if (!cssInlined || !jsInlined) {
  console.error(`[inline-build] expected 1 stylesheet + 1 module, inlined ${cssInlined} + ${jsInlined}`);
  process.exit(1);
}

fs.writeFileSync(htmlPath, html);

// 4. Clean up the now-unused asset folder.
const assetsDir = path.join(dist, 'assets');
if (fs.existsSync(assetsDir)) fs.rmSync(assetsDir, { recursive: true, force: true });

const sizeKb = (fs.statSync(htmlPath).size / 1024).toFixed(0);
console.log(`[inline-build] dist/index.html is self-contained (${sizeKb} kB) — double-click or serve it.`);
