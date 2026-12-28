import { useEffect, useRef } from 'react';
import type { AppSpec, BlockKey, CompiledProgram, OptionalMap, Sliders, TestCase, TestSignal } from '../types';
import { Icon } from './Icons';
import { Palette } from './Palette';
import { ProgramCanvas } from './ProgramCanvas';

interface GraphFullscreenProps {
  spec: AppSpec;
  program: CompiledProgram;
  sliders: Sliders;
  optional: OptionalMap;
  present: Set<BlockKey>;
  selectedBlock: BlockKey | null;
  isGenerating: boolean;
  isStale: boolean;
  graphCollapsed: boolean;
  focusActive: boolean;
  onToggleGraphCollapse: (collapsed: boolean) => void;
  onToggleFocus: () => void;
  tests: TestCase[];
  testStatusMap: Record<string, TestSignal>;
  onOpenTest: (test: TestCase) => void;
  onSelect: (key: BlockKey | null) => void;
  onAdd: (key: BlockKey) => void;
  onRemove: (key: BlockKey) => void;
  onUpdateBlockRuntime?: (id: BlockKey, patch: { runtime?: string; hosting?: string }) => void;
  onOpenCode: () => void;
  onOpenBlueprint?: () => void;
  onOpenBrief: () => void;
  onClose: () => void;
}

export function GraphFullscreen({
  spec,
  program,
  sliders,
  optional,
  present,
  selectedBlock,
  isGenerating,
  isStale,
  graphCollapsed,
  focusActive,
  onToggleGraphCollapse,
  onToggleFocus,
  tests,
  testStatusMap,
  onOpenTest,
  onSelect,
  onAdd,
  onRemove,
  onUpdateBlockRuntime,
  onOpenCode,
  onOpenBlueprint,
  onOpenBrief,
  onClose,
}: GraphFullscreenProps) {
  const exitRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    exitRef.current?.focus();
    document.body.classList.add('has-overlay');
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.classList.remove('has-overlay');
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  return (
    <div className="graph-fullscreen" role="dialog" aria-modal="true" aria-label="Program graph in full screen">
      <header className="graph-fs-top">
        <div className="graph-fs-title">
          <span className="graph-fs-project">{spec.title}</span>
          <span className="graph-fs-sub">
            {program.blocks.length} block{program.blocks.length === 1 ? '' : 's'} · {program.target}
          </span>
        </div>
        <button ref={exitRef} type="button" className="graph-fs-exit" onClick={onClose}>
          <Icon name="collapse" size={15} />
          Exit full screen
          <kbd>Esc</kbd>
        </button>
      </header>

      <div className="graph-fs-body">
        <Palette
          present={present}
          collapsed={false}
          onToggleCollapse={() => undefined}
          onAdd={onAdd}
        />
        <ProgramCanvas
          program={program}
          spec={spec}
          sliders={sliders}
          optional={optional}
          present={present}
          selectedBlock={selectedBlock}
          isGenerating={isGenerating}
          isStale={isStale}
          isFullscreen
          collapsed={graphCollapsed}
          focusActive={focusActive}
          onToggleCollapse={onToggleGraphCollapse}
          onToggleFocus={onToggleFocus}
          tests={tests}
          testStatusMap={testStatusMap}
          onOpenTest={onOpenTest}
          onSelect={onSelect}
          onAdd={onAdd}
          onRemove={onRemove}
          onUpdateBlockRuntime={onUpdateBlockRuntime}
          onOpenCode={onOpenCode}
          onOpenBlueprint={onOpenBlueprint}
          onOpenBrief={onOpenBrief}
        />
      </div>
    </div>
  );
}
