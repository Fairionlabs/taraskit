import { useEffect, useMemo, useState } from 'react';
import { kindLabel } from '../data/config';
import type { BlockConnection, BlockDef, BlockKey, CompiledProgram } from '../types';
import { childBlocks, isSystemBlock, rootBlocks } from '../lib/system';
import { Icon } from './Icons';

interface SystemGraphProps {
  program: CompiledProgram;
  selectedBlock: BlockKey | null;
  onSelect: (key: BlockKey | null) => void;
}

const NODE_W = 158;
const NODE_H = 112;
const GAP_X = 26;
const GAP_Y = 14;
const PAD = 12;

interface PlacedNode {
  block: BlockDef;
  x: number;
  y: number;
  layer: number;
  children: BlockDef[];
  chips: BlockDef[];
}

interface PlacedEdge {
  from: BlockKey;
  to: BlockKey;
  protocol?: string;
  d: string;
  labelX: number;
  labelY: number;
}

const rootOf = (endpoint: string): string => endpoint.split('.')[0] ?? endpoint;

function kindTag(block: BlockDef): string {
  return block.kind === 'interface' ? `Interface · ${block.audience ?? 'external'}` : kindLabel(block.kind);
}

function layoutGraph(
  visible: BlockDef[],
  all: BlockDef[],
  connections: BlockConnection[],
): { nodes: PlacedNode[]; edges: PlacedEdge[]; width: number; height: number } {
  const ids = new Set(visible.map((block) => block.id));
  const edgesRaw = connections
    .map((connection) => ({ from: rootOf(connection.from), to: rootOf(connection.to), protocol: connection.protocol }))
    .filter((edge) => edge.from !== edge.to && ids.has(edge.from) && ids.has(edge.to));

  const incoming = new Map<string, string[]>();
  const outgoing = new Map<string, string[]>();
  visible.forEach((block) => {
    incoming.set(block.id, []);
    outgoing.set(block.id, []);
  });
  edgesRaw.forEach((edge) => {
    outgoing.get(edge.from)?.push(edge.to);
    incoming.get(edge.to)?.push(edge.from);
  });

  const layer = new Map<string, number>();
  const queue = visible.filter((block) => (incoming.get(block.id)?.length ?? 0) === 0).map((block) => block.id);
  queue.forEach((id) => layer.set(id, 0));
  // Deterministic topological relaxation (cap iterations for cycles).
  for (let pass = 0; pass < visible.length; pass += 1) {
    let changed = false;
    edgesRaw.forEach((edge) => {
      const fromLayer = layer.get(edge.from) ?? 0;
      const next = fromLayer + 1;
      if (!layer.has(edge.to) || (layer.get(edge.to) ?? 0) < next) {
        if (next < visible.length) {
          layer.set(edge.to, next);
          changed = true;
        }
      }
    });
    if (!changed) break;
  }
  visible.forEach((block) => {
    if (!layer.has(block.id)) layer.set(block.id, 0);
  });

  const byLayer = new Map<number, BlockDef[]>();
  visible.forEach((block) => {
    const index = layer.get(block.id) ?? 0;
    byLayer.set(index, [...(byLayer.get(index) ?? []), block]);
  });
  const maxLayer = Math.max(0, ...[...byLayer.keys()]);
  const positions = new Map<string, { x: number; y: number }>();
  let tallest = 1;
  for (let index = 0; index <= maxLayer; index += 1) {
    const column = byLayer.get(index) ?? [];
    tallest = Math.max(tallest, column.length);
    column.forEach((block, row) => {
      positions.set(block.id, { x: PAD + index * (NODE_W + GAP_X), y: PAD + row * (NODE_H + GAP_Y) });
    });
  }

  const nodes: PlacedNode[] = visible.map((block) => {
    const pos = positions.get(block.id) ?? { x: PAD, y: PAD };
    return {
      block,
      x: pos.x,
      y: pos.y,
      layer: layer.get(block.id) ?? 0,
      children: childBlocks(all, block.id),
      chips: all.filter((entry) => entry.kind === 'modifier' && (entry.appliesTo ?? []).includes(block.id)),
    };
  });

  const edges: PlacedEdge[] = edgesRaw.map((edge) => {
    const from = positions.get(edge.from) ?? { x: PAD, y: PAD };
    const to = positions.get(edge.to) ?? { x: PAD, y: PAD };
    const x1 = from.x + NODE_W;
    const y1 = from.y + NODE_H / 2;
    const x2 = to.x;
    const y2 = to.y + NODE_H / 2;
    const bend = Math.max(28, Math.abs(x2 - x1) * 0.45);
    const d = `M ${x1} ${y1} C ${x1 + bend} ${y1}, ${x2 - bend} ${y2}, ${x2} ${y2}`;
    return {
      ...edge,
      d,
      labelX: (x1 + x2) / 2,
      labelY: (y1 + y2) / 2 - 7,
    };
  });

  return {
    nodes,
    edges,
    width: PAD * 2 + (maxLayer + 1) * NODE_W + maxLayer * GAP_X,
    height: PAD * 2 + tallest * NODE_H + Math.max(0, tallest - 1) * GAP_Y,
  };
}

export function SystemGraph({ program, selectedBlock, onSelect }: SystemGraphProps) {
  const [viewParent, setViewParent] = useState<BlockKey | null>(null);

  // Leaving a block view when the block disappears (removed / replaced by another contract).
  useEffect(() => {
    if (viewParent && !program.blocks.some((block) => block.id === viewParent)) setViewParent(null);
  }, [program.blocks, viewParent]);

  const roots = useMemo(() => rootBlocks(program.blocks), [program.blocks]);
  // In system view the architecture blocks replace the default form-app closure
  // (ui/logic/store are the app model inside frontend/backend/database). If a
  // contract only connects built-in blocks, fall back to showing those.
  const systemRoots = useMemo(() => {
    const marked = roots.filter(isSystemBlock);
    return marked.length > 0 ? marked : roots;
  }, [roots]);
  const children = useMemo(
    () => (viewParent ? childBlocks(program.blocks, viewParent) : []),
    [program.blocks, viewParent],
  );
  const visible = useMemo(() => {
    if (viewParent) return children;
    // Modifiers attached to a target render as chips; standalone modifiers stay nodes.
    return systemRoots.filter(
      (block) => !(block.kind === 'modifier' && (block.appliesTo?.length ?? 0) > 0 && block.id !== viewParent),
    );
  }, [systemRoots, children, viewParent]);

  const graph = useMemo(() => layoutGraph(visible, program.blocks, program.connections), [visible, program.blocks, program.connections]);
  const parentBlock = viewParent ? program.blocks.find((block) => block.id === viewParent) : undefined;
  const treeRoots = systemRoots;
  const modifiers = useMemo(() => program.blocks.filter((block) => block.kind === 'modifier'), [program.blocks]);

  const openBlock = (block: BlockDef) => {
    if (childBlocks(program.blocks, block.id).length > 0) {
      setViewParent(block.id);
      onSelect(block.id);
    }
  };

  const renderTree = (blocks: BlockDef[], depth = 0) =>
    blocks.map((block) => {
      const kids = childBlocks(program.blocks, block.id);
      return (
        <div key={block.id} className="system-tree-branch">
          <button
            type="button"
            className={`system-tree-item${selectedBlock === block.id ? ' is-selected' : ''}`}
            style={{ paddingLeft: 8 + depth * 14 }}
            onClick={() => {
              onSelect(block.id);
              if (block.parent) setViewParent(block.parent);
              else setViewParent(null);
            }}
            data-system-tree-item={block.id}
          >
            <span className={`cat-dot cat-${block.id}`} aria-hidden="true" />
            <span className="system-tree-label">{block.name}</span>
            <span className="system-tree-kind">{kindLabel(block.kind)}</span>
          </button>
          {kids.length > 0 && renderTree(kids, depth + 1)}
        </div>
      );
    });

  return (
    <div className="system-view" data-testid="system-view" data-view-parent={viewParent ?? 'root'}>
      <div className="system-toolbar">
        <div className="system-crumbs">
          <button
            type="button"
            className={`system-crumb${viewParent ? '' : ' is-current'}`}
            onClick={() => setViewParent(null)}
            data-system-root
          >
            System
          </button>
          {parentBlock && (
            <>
              <Icon name="chevron-right" size={12} />
              <span className="system-crumb is-current">{parentBlock.name}</span>
            </>
          )}
        </div>
        <span className="system-meta">
          {visible.length} component{visible.length === 1 ? '' : 's'} · {graph.edges.length} connection
          {graph.edges.length === 1 ? '' : 's'}
        </span>
      </div>

      <div className="system-body">
        <aside className="system-tree" aria-label="All components">
          <div className="system-tree-head">Components</div>
          {treeRoots.length === 0 ? (
            <span className="system-tree-empty">No components yet.</span>
          ) : (
            renderTree(treeRoots)
          )}
        </aside>

        <div className="system-graph-scroll">
          <div
            className="system-graph"
            style={{ width: graph.width, height: Math.max(graph.height, 180) }}
            data-testid="system-graph"
          >
            <svg className="system-edges" width={graph.width} height={Math.max(graph.height, 180)} aria-hidden="true">
              <defs>
                <marker id="system-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                  <path d="M 0 0 L 10 5 L 0 10 z" />
                </marker>
              </defs>
              {graph.edges.map((edge) => (
                <g key={`${edge.from}-${edge.to}-${edge.protocol ?? ''}`}>
                  <path d={edge.d} className="system-edge-line" markerEnd="url(#system-arrow)" />
                  {edge.protocol && (
                    <text x={edge.labelX} y={edge.labelY} className="system-edge-label" textAnchor="middle">
                      {edge.protocol}
                    </text>
                  )}
                </g>
              ))}
            </svg>

            {graph.nodes.map(({ block, x, y, children: kids, chips }) => {
              const isSelected = selectedBlock === block.id;
              return (
                <article
                  key={block.id}
                  className={`system-node cat-${block.id}${isSelected ? ' is-selected' : ''}`}
                  style={{ left: x, top: y, width: NODE_W, height: NODE_H }}
                  role="button"
                  tabIndex={0}
                  aria-pressed={isSelected}
                  aria-label={`Inspect ${block.name} block`}
                  data-block={block.id}
                  data-system-node={block.id}
                  onClick={(event) => {
                    event.stopPropagation();
                    onSelect(isSelected ? null : block.id);
                  }}
                  onDoubleClick={(event) => {
                    event.stopPropagation();
                    openBlock(block);
                  }}
                  onKeyDown={(event) => {
                    if (event.key !== 'Enter' && event.key !== ' ') return;
                    event.preventDefault();
                    event.stopPropagation();
                    onSelect(isSelected ? null : block.id);
                  }}
                >
                  <span className="system-node-top">
                    <span className="block-cat">
                      <span className={`cat-dot cat-${block.id}`} aria-hidden="true" />
                      {kindTag(block)}
                    </span>
                    {block.runtimeSource === 'recommended' && block.runtime && (
                      <span className="system-node-source" title="Recommended from the Tuning bench; change it in the inspector">
                        rec
                      </span>
                    )}
                  </span>
                  <span className="system-node-name">{block.name}</span>
                  {(block.runtime || block.hosting) && (
                    <span className="system-node-runtime" title={`${block.runtime ?? ''}${block.hosting ? ` · ${block.hosting}` : ''}`}>
                      {[block.runtime, block.hosting].filter(Boolean).join(' · ')}
                    </span>
                  )}
                  {block.owns?.length ? (
                    <span className="system-node-owns" title={block.owns.join(' · ')}>
                      owns {block.owns.join(' · ')}
                    </span>
                  ) : null}
                  <span className="system-node-foot">
                    {chips.map((chip) => (
                      <span className="system-node-chip" key={chip.id} title={chip.role}>
                        {chip.name}
                      </span>
                    ))}
                    {kids.length > 0 && (
                      <button
                        type="button"
                        className="system-node-open"
                        onClick={(event) => {
                          event.stopPropagation();
                          openBlock(block);
                        }}
                        data-open-block={block.id}
                      >
                        {kids.length} inside <Icon name="chevron-right" size={11} />
                      </button>
                    )}
                  </span>
                </article>
              );
            })}
          </div>
        </div>
      </div>

      {!viewParent && modifiers.length > 0 && (
        <div className="system-modifiers" data-testid="system-modifiers">
          <span className="system-modifiers-label">Modifiers</span>
          {modifiers.map((block) => (
            <button
              key={block.id}
              type="button"
              className={`system-modifier${selectedBlock === block.id ? ' is-selected' : ''}`}
              onClick={(event) => {
                event.stopPropagation();
                onSelect(selectedBlock === block.id ? null : block.id);
              }}
              data-system-modifier={block.id}
              title={block.role}
            >
              <span className={`cat-dot cat-${block.id}`} aria-hidden="true" />
              {block.name}
              {block.appliesTo?.length ? <em>→ {block.appliesTo.join(', ')}</em> : null}
            </button>
          ))}
        </div>
      )}

      {program.constraints.length > 0 && (
        <div className="system-constraints" data-testid="system-constraints">
          <span className="system-constraints-label">Constraints</span>
          {program.constraints.map((constraint) => (
            <span className="system-constraint" key={constraint}>
              {constraint}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
