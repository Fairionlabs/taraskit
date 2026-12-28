import type { CSSProperties } from 'react';
import { SLIDERS, sliderLevel } from '../data/config';
import type { SliderKey, Sliders } from '../types';
interface TuningBenchProps {
  sliders: Sliders;
  isTuning: boolean;
  collapsed: boolean;
  onToggleCollapse: (collapsed: boolean) => void;
  onChange: (key: SliderKey, value: number) => void;
}

const GROUPS: { id: 'core' | 'guardrail'; title: string }[] = [
  { id: 'core', title: 'Core levers' },
  { id: 'guardrail', title: 'Guardrails' },
];

export function TuningBench({ sliders, isTuning, collapsed, onToggleCollapse, onChange }: TuningBenchProps) {
  return (
    <section
      className={`tuning-bench${collapsed ? ' is-collapsed' : ''}`}
      aria-labelledby="tune-title"
    >
      <div
        className="bench-head"
        onDoubleClick={() => onToggleCollapse(!collapsed)}
        title={collapsed ? 'Double-click to expand the tuning bench' : 'Double-click to collapse the tuning bench'}
      >
        <div className="panel-heading">
          <span className="step-index">03</span>
          <h2 id="tune-title">Tuning bench</h2>
        </div>
        <div className={`bench-status${isTuning ? ' is-tuning' : ''}`} role="status" aria-live="polite">
          {isTuning ? (
            <>
              <span className="spinner spinner--small" aria-hidden="true" />
              Retuning code, architecture + data plan…
            </>
          ) : (
            <>
              <span className="status-dot" aria-hidden="true" />
              Auto-retune on · code, architecture, data plan, telemetry
            </>
          )}
        </div>
      </div>

      {collapsed ? null : (
        <div className="bench-grid">
        {GROUPS.map((group) => (
          <div className="bench-col" key={group.id}>
            <div className="bench-col-head">
              <span className="bench-col-title">{group.title}</span>
            </div>
            {SLIDERS.filter((slider) => slider.group === group.id).map((slider) => {
              const value = sliders[slider.key];
              const style = { ['--fill' as string]: `${value}%` } as CSSProperties;
              return (
                <label className="slider-row" key={slider.key} title={slider.hint}>
                  <span className="slider-label">{slider.label}</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={value}
                    style={style}
                    onChange={(event) => onChange(slider.key, Number(event.target.value))}
                    aria-label={slider.label}
                    aria-valuetext={`${value} out of 100, ${sliderLevel(value)}`}
                    data-slider={slider.key}
                  />
                  <span className="slider-readout">
                    <span className="slider-level">{sliderLevel(value)}</span>
                    <span className="slider-num">{value}</span>
                  </span>
                </label>
              );
            })}
          </div>
        ))}
        </div>
      )}
    </section>
  );
}
