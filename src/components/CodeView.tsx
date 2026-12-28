import { useEffect, useMemo, useRef, useState } from 'react';
import { highlightLine } from '../lib/highlight';
import type { BlockKey, CompiledProgram } from '../types';
import { Icon } from './Icons';

interface CodeViewProps {
  program: CompiledProgram;
  previousProgram: CompiledProgram | null;
  selectedBlock: BlockKey | null;
  onCopied: () => void;
}

function blockCode(lines: { text: string; blockId?: BlockKey }[], blockId: BlockKey): string {
  return lines
    .filter((line) => line.blockId === blockId)
    .map((line) => line.text)
    .join('\n');
}

export function CodeView({ program, previousProgram, selectedBlock, onCopied }: CodeViewProps) {
  const [copied, setCopied] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<number | null>(null);

  const gitStatus = useMemo(() => {
    if (!previousProgram) return program.lines.map(() => 'committed' as const);
    const previousHeaders = new Set(previousProgram.lines.filter((line) => !line.blockId).map((line) => line.text));
    const previousBlocks = new Map(
      previousProgram.blocks.map((block) => [block.id, blockCode(previousProgram.lines, block.id)]),
    );
    return program.lines.map((line): 'committed' | 'uncommitted' => {
      if (line.blockId) {
        return previousBlocks.get(line.blockId) === blockCode(program.lines, line.blockId) ? 'committed' : 'uncommitted';
      }
      return previousHeaders.has(line.text) ? 'committed' : 'uncommitted';
    });
  }, [program, previousProgram]);
  const uncommittedCount = gitStatus.filter((status) => status === 'uncommitted').length;

  useEffect(() => {
    const container = scrollRef.current;
    if (!container || !selectedBlock) return;
    const row = container.querySelector<HTMLElement>('.code-row.is-highlighted');
    if (!row) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    container.scrollTo({
      top: Math.max(0, row.offsetTop - container.clientHeight / 2 + 24),
      behavior: reduce ? 'auto' : 'smooth',
    });
  }, [selectedBlock, program.revision]);

  useEffect(
    () => () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    },
    [],
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(program.code);
    } catch {
      const helper = document.createElement('textarea');
      helper.value = program.code;
      helper.style.position = 'fixed';
      helper.style.opacity = '0';
      document.body.appendChild(helper);
      helper.select();
      try {
        document.execCommand('copy');
      } catch {
        // Clipboard is unavailable in this browser; the code stays selectable.
      }
      helper.remove();
    }
    setCopied(true);
    onCopied();
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="code-view" data-testid="code-view">
      <div className="code-meta">
        <div className="code-file">
          <span className="file-dot" aria-hidden="true" />
          <span className="code-filename">tessera.tsr</span>
          <span className="code-stat">
            {program.blocks.length} block{program.blocks.length === 1 ? '' : 's'} · {program.lines.length} lines
          </span>
          <span className={`code-git-status${uncommittedCount ? ' is-dirty' : ''}`}>
            <span className={`code-git-dot${uncommittedCount ? ' is-dirty' : ''}`} aria-hidden="true" />
            {uncommittedCount ? `${uncommittedCount} uncommitted` : 'committed'}
          </span>
        </div>
        <button type="button" className="copy-btn" onClick={handleCopy} aria-label="Copy generated code">
          <Icon name={copied ? 'check' : 'copy'} size={14} />
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <div className="code-target">
        <span>target</span>
        <code>{program.target}</code>
      </div>
      <div className="code-scroll" ref={scrollRef}>
        <pre className="code-pre" aria-label="Generated Tessera program">
          <code>
            {program.lines.map((line, index) => {
              const highlighted = Boolean(line.blockId && line.blockId === selectedBlock);
              const status = gitStatus[index];
              return (
                <div
                  key={`${index}-${line.text}`}
                  className={`code-row${line.blockId ? ' has-block' : ''}${highlighted ? ' is-highlighted' : ''} is-${status}`}
                  data-code-block={line.blockId}
                >
                  <span className={`line-git ${status === 'committed' ? 'is-committed' : 'is-uncommitted'}`} aria-hidden="true" />
                  <span className="line-num" aria-hidden="true">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <span className="line-text">{highlightLine(line.text)}</span>
                </div>
              );
            })}
          </code>
        </pre>
      </div>
    </div>
  );
}
