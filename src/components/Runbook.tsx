import { Fragment } from 'react';
import type { CompiledProgram, StrategyDecision } from '../types';
import { BlockIcon, Icon } from './Icons';

interface RunbookProps {
  program: CompiledProgram;
}

function DecisionIcon({ decision }: { decision: StrategyDecision }) {
  if (decision.key === 'architecture') return <Icon name="layers" size={14} />;
  if (decision.key === 'data') return <BlockIcon blockKey="storage" size={14} />;
  return <BlockIcon blockKey="telemetry" size={14} />;
}

export function Runbook({ program }: RunbookProps) {
  const strategy = program.strategy;
  const slos: { label: string; value: string; note: string; small?: boolean }[] = [
    { label: 'p95 latency', value: strategy.slos.latency, note: 'Tap to response' },
    { label: 'availability', value: strategy.slos.availability, note: 'Monthly uptime' },
    { label: 'throughput', value: strategy.slos.throughput, note: 'Sustained load' },
    { label: 'recovery', value: strategy.slos.recovery, note: 'Backup + restore', small: true },
  ];

  return (
    <div className="runbook" data-testid="runbook">
      <header className="runbook-hero">
        <div className="runbook-hero-top">
          <h2>{strategy.name}</h2>
          <div className="runbook-chips">
            <span>{program.blocks.length} blocks</span>
            <span>{strategy.target}</span>
            <span>{strategy.cost} est.</span>
          </div>
        </div>
        <p className="runbook-summary">{strategy.summary}</p>
      </header>

      <section className="slo-grid" aria-label="Service level targets">
        {slos.map((slo) => (
          <div className="slo-card" key={slo.label}>
            <span className="slo-label">{slo.label}</span>
            <strong className={`slo-value${slo.small ? ' slo-value--small' : ''}`}>{slo.value}</strong>
            <span className="slo-note">{slo.note}</span>
          </div>
        ))}
      </section>

      <section className="runbook-section">
        <div className="runbook-section-head">
          <h3>Decisions</h3>
          <span>chosen by the bars</span>
        </div>
        <div className="decision-grid">
          {strategy.decisions.map((decision) => (
            <article className={`decision-card decision-${decision.key}`} key={decision.key}>
              <div className="decision-top">
                <span className="decision-icon">
                  <DecisionIcon decision={decision} />
                </span>
                <span className="decision-label">{decision.label}</span>
                <strong className="decision-value">{decision.value}</strong>
              </div>
              <details className="runbook-disclosure">
                <summary>dive deeper</summary>
                <div className="runbook-disclosure-body">
                  <p>{decision.detail}</p>
                  <p className="decision-reason">
                    <span>why</span>
                    {decision.reason}
                  </p>
                </div>
              </details>
            </article>
          ))}
        </div>
      </section>

      <section className="runbook-section">
        <div className="runbook-section-head">
          <h3>Topology</h3>
          <span>{strategy.topology.length} stages</span>
        </div>
        <div className="topology" aria-label="Request topology">
          {strategy.topology.map((node, index) => (
            <Fragment key={`${node.label}-${index}`}>
              <div className={`topo-node${node.accent ? ' is-accent' : ''}`}>
                <strong>{node.label}</strong>
                <span>{node.sub}</span>
              </div>
              {index < strategy.topology.length - 1 && (
                <span className="topo-arrow" aria-hidden="true">
                  <Icon name="arrow-right" size={14} />
                </span>
              )}
            </Fragment>
          ))}
        </div>
      </section>

      <section className="runbook-section">
        <div className="runbook-section-head">
          <h3>Stack</h3>
          <span>what gets provisioned</span>
        </div>
        <div className="stack-table">
          {strategy.stack.map((row) => (
            <div className="stack-row" key={row.layer}>
              <span className="stack-layer">{row.layer}</span>
              <div className="stack-detail">
                <strong>{row.choice}</strong>
                <details className="runbook-disclosure">
                  <summary>why</summary>
                  <div className="runbook-disclosure-body">
                    <p>{row.why}</p>
                  </div>
                </details>
              </div>
            </div>
          ))}
        </div>
      </section>

      <div className="runbook-columns">
        <section className="runbook-section runbook-panel">
          <h3>What the AI changed</h3>
          <ul className="bullet-list bullet-list--plus">
            {strategy.optimizations.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </section>
        <section className="runbook-section runbook-panel">
          <h3>Trade-offs accepted</h3>
          <ul className="bullet-list bullet-list--minus">
            {strategy.tradeoffs.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </section>
      </div>

      <section className="runbook-section">
        <div className="runbook-section-head">
          <h3>Rollout</h3>
          <span>first 30 days</span>
        </div>
        <ol className="rollout">
          {strategy.rollout.map((step, index) => (
            <li key={step.phase}>
              <span className="rollout-num">{String(index + 1).padStart(2, '0')}</span>
              <span className="rollout-phase">{step.phase}</span>
              <strong>{step.title}</strong>
              <details className="runbook-disclosure">
                <summary>dive deeper</summary>
                <div className="runbook-disclosure-body">
                  <p>{step.body}</p>
                </div>
              </details>
            </li>
          ))}
        </ol>
      </section>

      <footer className="runbook-foot">
        <span className="runbook-fit">Brief fit: {strategy.fit}</span>
      </footer>
    </div>
  );
}
