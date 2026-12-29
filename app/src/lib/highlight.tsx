import type { ReactNode } from 'react';

const KEYWORDS = new Set([
  'block',
  'program',
  'tune',
  'route',
  'hero',
  'options',
  'fields',
  'submit',
  'in',
  'out',
  'carries',
  'mode',
  'engine',
  'table',
  'columns',
  'seed',
  'guard',
  'input',
  'price',
  'capacity',
  'id',
  'emit',
  'kind',
  'result',
  'title',
  'body',
  'includes',
  'key',
  'ttl',
  'store',
  'policy',
  'purge',
  'topic',
  'consumer',
  'retries',
  'dead',
  'channel',
  'events',
  'clients',
  'gate',
  'method',
  'protect',
  'binds',
  'match',
  'index',
  'scope',
  'limit',
  'burst',
  'action',
  'traces',
  'metrics',
  'logs',
  'sample',
  'from',
  'on',
  'else',
  'reject',
  'true',
  'false',
]);

const TOKEN_RE =
  /("(?:[^"\\]|\\.)*")|(\/\/.*$)|\b(block|program|tune|route|hero|options|fields|submit|in|out|carries|mode|engine|table|columns|seed|guard|input|price|capacity|id|emit|kind|result|title|body|includes|key|ttl|store|policy|purge|topic|consumer|retries|dead|channel|events|clients|gate|method|protect|binds|match|index|scope|limit|burst|action|traces|metrics|logs|sample|from|on|else|reject|true|false)\b|(@[a-z]+)|\b([a-z][A-Za-z0-9_]*\.[A-Za-z_][A-Za-z0-9_]*)\b|\b(\d+(?:\.\d+)?(?:s|ms|m|h|%)?)\b/g;

/** Tokenises one line of TarasKit source into coloured spans. */
export function highlightLine(line: string): ReactNode {
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  TOKEN_RE.lastIndex = 0;
  let key = 0;
  while ((match = TOKEN_RE.exec(line)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(<span key={`plain-${key++}`}>{line.slice(lastIndex, match.index)}</span>);
    }
    const [full, str, comment, keyword, decorator, signature, num] = match;
    let cls = '';
    if (str) cls = 'tok-string';
    else if (comment) cls = 'tok-comment';
    else if (decorator) cls = 'tok-decorator';
    else if (signature) cls = 'tok-sig';
    else if (keyword) cls = KEYWORDS.has(keyword) ? 'tok-keyword' : '';
    else if (num) cls = 'tok-number';
    nodes.push(
      <span key={`tok-${key++}`} className={cls || undefined}>
        {full}
      </span>,
    );
    lastIndex = match.index + full.length;
  }
  if (lastIndex < line.length) {
    nodes.push(<span key={`tail-${key++}`}>{line.slice(lastIndex)}</span>);
  }
  return nodes.length ? nodes : '\u00a0';
}
