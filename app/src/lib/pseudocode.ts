/**
 * On-demand pseudocode for generated app code.
 *
 * - `pseudocodeFromCode` is the deterministic offline/scripted translator: a tiny
 *   structure scanner (no AI, no dependencies) that turns source lines into short steps.
 * - `hashSource` fingerprints a file so cached pseudocode can be marked outdated when
 *   the code changes (never auto-regenerated).
 */

export type PseudocodeEngine = 'ai' | 'scripted';

export interface PseudocodeEntry {
  text: string;
  sourceHash: string;
  generatedAt: number;
  engine: PseudocodeEngine;
}

export type PseudocodeMap = Record<string, PseudocodeEntry>;

const MAX_STEPS = 140;

/** FNV-1a content hash (same shape as the other fingerprints in Studio). */
export function hashSource(text: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(36).padStart(7, '0');
}

function extensionOf(file: string): string {
  const base = file.split('/').pop() ?? file;
  const dot = base.lastIndexOf('.');
  return dot >= 0 ? base.slice(dot + 1).toLowerCase() : '';
}

function trimStep(text: string, max = 110): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

function humanize(expr: string): string {
  let out = expr.trim().replace(/;$/, '').replace(/^await\s+/, '');
  out = out.replace(/crypto\.randomUUID\(\)/g, 'a new id');
  out = out.replace(/Date\.now\(\)/g, 'the current time');
  out = out.replace(/new Date\([^)]*\)/g, 'a date');
  out = out.replace(/request\.json\(\)/g, 'the request body (JSON)');
  out = out.replace(/request\.text\(\)/g, 'the request body (text)');
  out = out.replace(/new URL\(request\.url\)/g, 'the request URL');
  out = out.replace(/\s*===\s*/g, ' is ');
  out = out.replace(/\s*!==\s*/g, ' is not ');
  out = out.replace(/\s*&&\s*/g, ' and ');
  out = out.replace(/\s*\|\|\s*/g, ' or ');
  out = out.replace(/!([A-Za-z_$][\w$]*)/g, 'not $1');
  out = out.replace(/\.length\b/g, '.length');
  out = out.replace(/['"`]([^'"`]{1,40})['"`]/g, '$1');
  return trimStep(out);
}

function sqlStep(sql: string): string | null {
  const clean = sql.replace(/\s+/g, ' ').trim();
  const create = clean.match(/^CREATE\s+(TABLE|INDEX|UNIQUE\s+INDEX)\s+(?:IF\s+NOT\s+EXISTS\s+)?([A-Za-z_][\w]*)/i);
  if (create) {
    const kind = create[1].toUpperCase().includes('INDEX') ? 'index' : 'table';
    return `Create ${kind} ${create[2]}`;
  }
  const select = clean.match(/^SELECT\s+.+?\s+FROM\s+([A-Za-z_][\w]*)/i);
  if (select) return `Read from ${select[1]} (SELECT)`;
  const insert = clean.match(/^INSERT\s+INTO\s+([A-Za-z_][\w]*)/i);
  if (insert) return `Write to ${insert[1]} (INSERT)`;
  const update = clean.match(/^UPDATE\s+([A-Za-z_][\w]*)/i);
  if (update) return `Update ${update[1]}`;
  const del = clean.match(/^DELETE\s+FROM\s+([A-Za-z_][\w]*)/i);
  if (del) return `Delete from ${del[1]}`;
  const alter = clean.match(/^ALTER\s+TABLE\s+([A-Za-z_][\w]*)/i);
  if (alter) return `Change table ${alter[1]}`;
  return null;
}

function responseStep(expr: string): string | null {
  const call = expr.match(/^(?:return\s+)?(?:Response\.json|json|ctx\.json|res\.json|NextResponse\.json)\s*\((.+)\)\s*;?$/);
  if (call) {
    const args = call[1];
    const status =
      args.match(/,\s*(\d{3})\s*$/) ??
      args.match(/status\s*:\s*(\d{3})/) ??
      args.match(/new Response\([^,]+,\s*\{\s*status\s*:\s*(\d{3})/);
    const error = args.match(/error\s*:\s*['"`]([^'"`]+)['"`]/);
    const message = error ? `error "${trimStep(error[1], 50)}"` : 'data';
    return status ? `Respond ${status[1]} with ${message}` : `Respond with ${message}`;
  }
  if (/^return\s+new Response\s*\(/.test(expr)) {
    const status = expr.match(/status\s*:\s*(\d{3})/);
    return status ? `Respond ${status[1]}` : 'Respond';
  }
  if (/^(?:res|ctx)\.(?:end|send)\s*\(/.test(expr)) return 'Send response';
  return null;
}

function translateCode(content: string, jsx: boolean): string[] {
  const lines = content.replace(/\r\n?/g, '\n').split('\n');
  const steps: { depth: number; text: string }[] = [];
  const imports: string[] = [];
  const stack: string[] = [];
  let inBlockComment = false;
  let truncated = 0;
  let lastDbStep = -1;

  const emit = (text: string, depth = stack.length) => {
    const step = trimStep(text);
    if (!step) return;
    if (steps.length >= MAX_STEPS) {
      truncated += 1;
      return;
    }
    steps.push({ depth: Math.max(0, depth), text: step });
  };
  const pushBlock = (kind: string, label: string) => {
    emit(label, stack.length);
    stack.push(kind);
  };
  const pop = (count = 1) => {
    for (let index = 0; index < count; index += 1) stack.pop();
  };

  for (let index = 0; index < lines.length; index += 1) {
    let line = lines[index].trim();
    if (!line) continue;

    if (inBlockComment) {
      if (line.includes('*/')) inBlockComment = false;
      continue;
    }
    if (line.startsWith('/*')) {
      if (!line.includes('*/')) inBlockComment = true;
      continue;
    }
    if (line.startsWith('//') || line.startsWith('*')) continue;
    // strip simple trailing comments outside quotes
    line = line.replace(/\s+\/\/\s.*$/, '').trim();
    if (!line) continue;

    // Close blocks and handle else / catch / finally on the same line.
    if (line.startsWith('}')) {
      const elseIf = line.match(/^\}\s*else\s+if\s*\((.+?)\)\s*\{?/);
      if (elseIf) {
        pop();
        pushBlock('if', `Else if ${humanize(elseIf[1])}:`);
        continue;
      }
      if (/^\}\s*else\s*\{?/.test(line)) {
        pop();
        pushBlock('if', 'Else:');
        continue;
      }
      if (/^\}\s*catch\b/.test(line)) {
        pop();
        pushBlock('try', 'On error:');
        continue;
      }
      if (/^\}\s*finally\s*\{?/.test(line)) {
        pop();
        pushBlock('try', 'Finally:');
        continue;
      }
      let closeCount = 0;
      while (closeCount < line.length && line[closeCount] === '}') closeCount += 1;
      pop(Math.max(1, closeCount));
      const rest = line.replace(/^[}\)]+[,;]?\s*/, '').trim();
      if (!rest || rest === ';' || rest === ',' || rest === ');' || rest === '],') continue;
      line = rest;
    }

    // Imports.
    const importMatch = line.match(/^import\s+(?:type\s+)?(.+?)\s+from\s+['"]([^'"]+)['"]/);
    if (importMatch) {
      imports.push(importMatch[2]);
      continue;
    }
    const requireMatch = line.match(/(?:const|let|var)\s+\w+\s*=\s*require\(\s*['"]([^'"]+)['"]\s*\)/);
    if (requireMatch) {
      imports.push(requireMatch[1]);
      continue;
    }

    // Comments inside JSX.
    if (jsx && /^\{?\/\*/.test(line)) continue;

    // Classes.
    const classMatch = line.match(/^(?:export\s+)?(?:default\s+)?class\s+([A-Za-z_$][\w$]*)/);
    if (classMatch) {
      pushBlock('class', `Class ${classMatch[1]}`);
      continue;
    }

    // Components / functions / methods.
    const componentMatch = jsx
      ? line.match(/^(?:export\s+)?(?:default\s+)?function\s+([A-Z][\w$]*)\s*\(([^)]*)\)/)
      : null;
    if (componentMatch) {
      pushBlock('fn', `Component ${componentMatch[1]}(${componentMatch[2].trim()})`);
      continue;
    }
    const functionMatch = line.match(/^(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(([^)]*)\)/);
    if (functionMatch) {
      const label = `${functionMatch[1]}(${functionMatch[2].trim()})`;
      if (line.includes('{')) pushBlock('fn', `${label}:`);
      else emit(label);
      continue;
    }
    const arrowMatch = line.match(
      /^(?:export\s+)?const\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?\(([^)]*)\)\s*=>\s*(.*)$/,
    );
    if (arrowMatch) {
      const label = `${arrowMatch[1]}(${arrowMatch[2].trim()})`;
      const rest = arrowMatch[3].trim();
      if (rest.startsWith('{')) pushBlock('fn', `${label}:`);
      else emit(`${label} → ${humanize(rest)}`);
      continue;
    }
    const methodMatch =
      stack.length > 0 && !/^(if|for|while|switch|catch|function|return|await|new)\b/.test(line)
        ? line.match(/^(?:async\s+|static\s+|get\s+|set\s+)?([A-Za-z_$][\w$]*)\s*\(([^)]*)\)\s*\{/)
        : null;
    if (methodMatch) {
      pushBlock('fn', `${methodMatch[1]}(${methodMatch[2].trim()}):`);
      continue;
    }

    // Control flow.
    const ifMatch = line.match(/^if\s*\((.+?)\)\s*(\{)?\s*(.*)$/);
    if (ifMatch) {
      const [, condition, brace, tail] = ifMatch;
      const cond = humanize(condition);
      if (brace) {
        pushBlock('if', `If ${cond}:`);
      } else if (tail) {
        const action = responseStep(tail) ?? (/^throw\b/.test(tail) ? humanize(tail).replace(/^throw new Error\((.*)\)/, 'stop with error $1') : humanize(tail).replace(/^return\s+/, 'return '));
        emit(`If ${cond} → ${action}`);
      } else {
        pushBlock('if', `If ${cond}:`);
      }
      continue;
    }
    const forOf = line.match(/^for\s*\(\s*(?:const|let|var)\s+([\w$]+)\s+of\s+(.+?)\)\s*\{?/);
    if (forOf) {
      pushBlock('loop', `For each ${forOf[1]} in ${humanize(forOf[2])}:`);
      continue;
    }
    const forLoop = line.match(/^(?:for|while)\s*\((.+?)\)\s*\{?/);
    if (forLoop) {
      pushBlock('loop', `${line.startsWith('while') ? 'While' : 'Repeat'} ${humanize(forLoop[1])}:`);
      continue;
    }
    const forEach = line.match(/^\{?(.+?)\.(?:forEach|map)\s*\(\s*(?:async\s*)?\(?([\w$]*)\)?\s*=>\s*[({]?/);
    if (forEach) {
      pushBlock('loop', `For each ${forEach[2] || 'item'} in ${humanize(forEach[1].replace(/^\{/, ''))}:`);
      continue;
    }
    const switchMatch = line.match(/^switch\s*\((.+?)\)\s*\{?/);
    if (switchMatch) {
      pushBlock('switch', `Choose on ${humanize(switchMatch[1])}:`);
      continue;
    }
    const caseMatch = line.match(/^case\s+(.+?):/);
    if (caseMatch) {
      emit(`Case ${humanize(caseMatch[1])}:`, stack.length);
      continue;
    }
    if (/^default\s*:/.test(line)) {
      emit('Otherwise:', stack.length);
      continue;
    }
    if (/^try\s*\{/.test(line)) {
      pushBlock('try', 'Try:');
      continue;
    }
    if (/^catch\b/.test(line)) {
      pushBlock('try', 'On error:');
      continue;
    }
    if (/^finally\s*\{/.test(line)) {
      pushBlock('try', 'Finally:');
      continue;
    }

    // Routes + HTTP.
    const routeMatch = line.match(/(?:url\.)?pathname\s*===\s*['"`]([^'"`]+)['"`]/);
    if (routeMatch) {
      emit(`Route ${routeMatch[1]}`);
      continue;
    }
    const methodMatch2 = line.match(/\bmethod\s*===\s*['"`](GET|POST|PUT|PATCH|DELETE)['"`]/);
    if (methodMatch2) {
      if (line.endsWith('{') || line.startsWith('if')) pushBlock('if', `If method is ${methodMatch2[1]}:`);
      else emit(`Method ${methodMatch2[1]}`);
      continue;
    }

    // Database calls.
    const prepareMatch = line.match(/\.prepare\s*\(\s*(['"`])([\s\S]*?)\1/);
    if (prepareMatch) {
      const step = sqlStep(prepareMatch[2]);
      if (step) {
        emit(step);
        lastDbStep = steps.length;
      } else {
        emit(`Run query ${trimStep(prepareMatch[2], 60)}`);
        lastDbStep = steps.length;
      }
      continue;
    }
    if (/^\.(?:bind|run|all|first|raw)\s*\(/.test(line) && lastDbStep >= 0) continue;

    // External calls.
    const fetchMatch = line.match(/(?:await\s+)?fetch\s*\(\s*[`'"]([^`'"]+)/);
    if (fetchMatch) {
      emit(`Call ${trimStep(fetchMatch[1], 70)}`);
      continue;
    }

    // Errors + responses + returns.
    const throwMatch = line.match(/^throw\s+new\s+\w+\s*\(\s*(['"`])(.*?)\1/);
    if (throwMatch) {
      emit(`Stop with error "${trimStep(throwMatch[2], 70)}"`);
      continue;
    }
    const response = responseStep(line);
    if (response) {
      emit(response);
      continue;
    }
    const returnMatch = line.match(/^return\s+(.+?);?$/);
    if (returnMatch) {
      if (jsx && returnMatch[1].trim() === '(') continue;
      emit(`Return ${humanize(returnMatch[1])}`);
      continue;
    }
    if (/^return\s*;?$/.test(line)) {
      emit('Return');
      continue;
    }

    // Assignments.
    const destructure = line.match(/^(?:const|let|var)\s*\{[^}]*\}\s*=\s*(.+)$/);
    if (destructure) {
      emit(`Read ${humanize(destructure[1])}`);
      continue;
    }
    const assignMatch = line.match(/^(?:const|let|var)\s+([\w$]+)\s*=\s*(.+)$/) ?? line.match(/^([\w$.]+)\s*=\s*(.+)$/);
    if (assignMatch && !/[=!<>]=/.test(line)) {
      const [, name, expr] = assignMatch;
      const clean = expr.trim().replace(/;$/, '');
      if (/^await\s+request\.json\(\)$/.test(clean)) {
        emit('Read request body as JSON');
      } else if (/^await\s+request\.text\(\)$/.test(clean)) {
        emit('Read request body as text');
      } else if (/^new URL\(request\.url\)$/.test(clean)) {
        emit('Parse the request URL');
      } else if (/^crypto\.randomUUID\(\)$/.test(clean)) {
        emit(`Generate ${name === 'id' ? 'a new id' : `a new ${name}`}`);
      } else if (/^JSON\.stringify\((.+)\)$/.test(clean)) {
        emit(`Serialize ${humanize(clean.replace(/^JSON\.stringify\((.*)\)$/, '$1'))} as JSON`);
      } else if (/^\{$/.test(clean)) {
        pushBlock('block', `Set ${name} = object:`);
      } else if (/^\[$/.test(clean)) {
        pushBlock('block', `Set ${name} = list:`);
      } else {
        emit(`Set ${name} = ${humanize(clean)}`);
      }
      continue;
    }

    // Console noise.
    if (/^console\.\w+\(/.test(line)) continue;

    // JSX tags.
    if (jsx) {
      if (/^return\s*\($/.test(line)) continue;
      const jsxTag = line.match(/^<([A-Za-z][\w.]*)\b([^>]*?)\/?>/);
      if (jsxTag && !line.startsWith('</')) {
        const tag = jsxTag[1];
        const props = jsxTag[2].trim();
        const hint = /\bon[A-Z]\w*=/.test(props) ? ' (interactive)' : '';
        emit(`Render <${tag}>${hint}`);
        continue;
      }
      if (/^<\/[A-Za-z]/.test(line)) continue;
    }

    // Closing JSX / callback lines.
    if (/^[)\]},;]+$/.test(line)) {
      pop(1);
      continue;
    }

    // Generic calls.
    const callMatch = line.match(/^([A-Za-z_$][\w$.]*)\s*\((.*)\)\s*;?$/);
    if (callMatch && !/^(if|for|while|switch|catch|function|return|typeof|await|new)$/.test(callMatch[1])) {
      emit(`Call ${callMatch[1]}(${trimStep(humanize(callMatch[2]), 60)})`);
      continue;
    }

    // Object / array literal openers keep brace balance.
    if (/[{([]$/.test(line)) {
      pushBlock('block', `Do ${humanize(line.replace(/[{([]$/, ''))}`);
      continue;
    }

    // Fallback: plain step.
    emit(`Do ${humanize(line)}`);
  }

  const rendered = steps.map((step) => `${'  '.repeat(step.depth)}${step.text}`);
  const output: string[] = [];
  if (imports.length) output.push(`Uses ${[...new Set(imports)].slice(0, 8).join(', ')}`);
  output.push(...rendered);
  if (truncated > 0) output.push(`… ${truncated} more lines in this file`);
  return output.length ? output : ['(No executable steps detected in this file.)'];
}

function translateSql(content: string): string[] {
  const statements = content
    .replace(/--.*$/gm, '')
    .split(';')
    .map((part) => part.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  const out: string[] = [];
  statements.slice(0, MAX_STEPS).forEach((statement) => {
    out.push(sqlStep(statement) ?? `Run ${trimStep(statement, 90)}`);
  });
  if (statements.length > MAX_STEPS) out.push(`… ${statements.length - MAX_STEPS} more statements`);
  return out.length ? out : ['(Empty SQL file.)'];
}

function translateCss(content: string): string[] {
  const out: string[] = [];
  const lines = content.replace(/\r\n?/g, '\n').split('\n');
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('/*') || line.startsWith('*') || line.startsWith('//')) continue;
    if (line.startsWith('@media')) {
      out.push(`Responsive: ${trimStep(line.replace(/\{$/, ''), 80)}`);
      continue;
    }
    if (line.startsWith('@keyframes')) {
      out.push(`Animate ${trimStep(line.replace(/@keyframes\s*/, '').replace(/\{$/, ''), 50)}`);
      continue;
    }
    if (line.endsWith('{')) {
      out.push(`Style ${trimStep(line.slice(0, -1), 80)}`);
    }
    if (out.length >= MAX_STEPS) break;
  }
  return out.length ? out : ['(No style rules detected.)'];
}

function translateJson(content: string): string[] {
  try {
    const parsed = JSON.parse(content) as unknown;
    if (Array.isArray(parsed)) {
      return [`List of ${parsed.length} item${parsed.length === 1 ? '' : 's'}`];
    }
    if (parsed && typeof parsed === 'object') {
      const keys = Object.keys(parsed as Record<string, unknown>);
      const out = keys.slice(0, 60).map((key) => {
        const value = (parsed as Record<string, unknown>)[key];
        if (Array.isArray(value)) return `Key ${key}: list of ${value.length}`;
        if (value && typeof value === 'object') return `Key ${key}: object (${Object.keys(value).slice(0, 6).join(', ')})`;
        return `Key ${key}: ${JSON.stringify(value)}`;
      });
      if (keys.length > 60) out.push(`… ${keys.length - 60} more keys`);
      return out.length ? out : ['(Empty object.)'];
    }
    return [`Value: ${JSON.stringify(parsed)}`];
  } catch {
    return ['(JSON file — could not parse structure.)'];
  }
}

function translateHtml(content: string): string[] {
  const out: string[] = [];
  const title = content.match(/<title>([^<]*)<\/title>/i);
  if (title) out.push(`Title: ${trimStep(title[1], 70)}`);
  const headings = [...content.matchAll(/<h[1-3][^>]*>([^<]+)<\/h[1-3]>/gi)].slice(0, 8);
  headings.forEach((match) => out.push(`Heading: ${trimStep(match[1], 70)}`));
  [...content.matchAll(/<script[^>]*src=["']([^"']+)["']/gi)].slice(0, 8).forEach((match) => out.push(`Load script ${match[1]}`));
  [...content.matchAll(/<link[^>]*href=["']([^"']+)["']/gi)].slice(0, 8).forEach((match) => out.push(`Link ${match[1]}`));
  const sections = (content.match(/<(section|main|form|header|nav|footer)\b/gi) ?? []).length;
  if (sections) out.push(`Page structure: ${sections} section${sections === 1 ? '' : 's'}`);
  if (!out.length) out.push(`HTML document (${content.split('\n').length} lines)`);
  return out;
}

function translateMarkdown(content: string): string[] {
  const out: string[] = [];
  for (const raw of content.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const heading = line.match(/^(#{1,4})\s+(.+)$/);
    if (heading) out.push(`Section: ${trimStep(heading[2], 70)}`);
    if (out.length >= 40) break;
  }
  return out.length ? out : [`Document (${content.split('\n').length} lines)`];
}

/** Deterministic offline/scripted pseudocode for a source file (no AI, no network). */
export function pseudocodeFromCode(file: string, content: string): string {
  const ext = extensionOf(file);
  let lines: string[];
  if (ext === 'sql') lines = translateSql(content);
  else if (ext === 'css' || ext === 'scss') lines = translateCss(content);
  else if (ext === 'json' || ext === 'jsonc') lines = translateJson(content);
  else if (ext === 'html' || ext === 'htm') lines = translateHtml(content);
  else if (ext === 'md' || ext === 'mdx') lines = translateMarkdown(content);
  else lines = translateCode(content, ext === 'tsx' || ext === 'jsx');
  return lines.join('\n');
}
