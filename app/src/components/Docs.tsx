import { useMemo, useState } from 'react';
import type { AppDoc } from '../types';
import { Icon } from './Icons';

interface DocsProps {
  docs: AppDoc[];
}

const KIND_LABEL: Record<AppDoc['kind'], string> = {
  research: 'Research',
  decision: 'Decision',
  strategy: 'Strategy',
  design: 'Design',
  config: 'Config',
  test: 'Test',
  reset: 'Reset',
};

interface DocSection {
  heading?: string;
  lines: string[];
}

function parseSections(doc: AppDoc): DocSection[] {
  const lines = doc.content.split('\n');
  const sections: DocSection[] = [];
  let current: DocSection = { lines: [] };
  lines.forEach((line) => {
    if (line.startsWith('## ')) {
      if (current.heading || current.lines.some((lineText) => lineText.trim())) sections.push(current);
      current = { heading: line.slice(3).trim(), lines: [] };
    } else {
      current.lines.push(line);
    }
  });
  if (current.heading || current.lines.some((lineText) => lineText.trim())) sections.push(current);
  return sections;
}

function SectionLines({ section }: { section: DocSection }) {
  return (
    <>
      {section.lines
        .filter((line) => line.trim())
        .map((line, lineIndex) =>
          line.startsWith('- ') ? (
            <p className="docs-bullet" key={lineIndex}>
              {line.slice(2).replace(/\*\*/g, '')}
            </p>
          ) : (
            <p key={lineIndex}>{line.replace(/\*\*/g, '')}</p>
          ),
        )}
    </>
  );
}

function DocBody({ doc }: { doc: AppDoc }) {
  const sections = useMemo(() => parseSections(doc), [doc]);

  if (sections.length === 0) return <div className="docs-body" />;

  return (
    <div className="docs-body">
      {sections.map((section, index) =>
        index === 0 ? (
          <section className="docs-section" key={index}>
            {section.heading && <h4>{section.heading}</h4>}
            <SectionLines section={section} />
          </section>
        ) : (
          <details className="docs-disclosure" key={index} open={false}>
            <summary>
              <Icon name="chevron-right" size={10} />
              {section.heading ?? 'More'}
            </summary>
            <div className="docs-disclosure-body">
              <SectionLines section={section} />
            </div>
          </details>
        ),
      )}
    </div>
  );
}

export function Docs({ docs }: DocsProps) {
  const [selectedId, setSelectedId] = useState<string | null>(docs[0]?.id ?? null);
  const selected = docs.find((entry) => entry.id === selectedId) ?? docs[0] ?? null;

  const exportDoc = () => {
    if (!selected) return;
    const blob = new Blob([`# ${selected.title}\n\n${selected.content}`], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${selected.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.md`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 500);
  };

  return (
    <div className="docs-tab" data-testid="docs">
      <div className="docs-head">
        <span className="docs-head-label">
          docs · {docs.length} entr{docs.length === 1 ? 'y' : 'ies'}
        </span>
      </div>

      {docs.length === 0 ? (
        <div className="docs-empty">
          <strong>No docs yet.</strong>
          <span>Generate directions or make a change and the AI writes the reasoning here.</span>
        </div>
      ) : (
        <div className="docs-layout">
          <ol className="docs-list" aria-label="AI docs">
            {docs.map((entry) => (
              <li key={entry.id}>
                <button
                  type="button"
                  className={`docs-item${entry.id === selected?.id ? ' is-selected' : ''}`}
                  onClick={() => setSelectedId(entry.id)}
                >
                  <span className={`docs-kind docs-kind--${entry.kind}`}>{KIND_LABEL[entry.kind]}</span>
                  <span className="docs-item-main">
                    <span className="docs-item-title">{entry.title}</span>
                    <span className="docs-item-summary">{entry.summary}</span>
                  </span>
                </button>
              </li>
            ))}
          </ol>

          {selected && (
            <article className="docs-reader">
              <header className="docs-reader-head">
                <div className="docs-reader-title">
                  <span className={`docs-kind docs-kind--${selected.kind}`}>{KIND_LABEL[selected.kind]}</span>
                  <h3>{selected.title}</h3>
                </div>
                <button type="button" className="docs-export" onClick={exportDoc}>
                  <Icon name="download" size={13} />
                  .md
                </button>
              </header>
              {selected.summary && <p className="docs-abstract">{selected.summary}</p>}
              <DocBody doc={selected} />
            </article>
          )}
        </div>
      )}
    </div>
  );
}
