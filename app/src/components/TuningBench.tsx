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

export function TuningBench({ sliders, isTuning, collapsed, onToggleCollapse, onChange }: TuningBenchProps) {
  return (
    <section
      className={`tuning-bench${collapsed ? ' is-collapsed' : ''}`}
      aria-labelledby="tune-title"
    >
      <div
        className="bench-head tuning-head"
        onDoubleClick={() => onToggleCollapse(!collapsed)}
        title={collapsed ? 'Double-click to expand the tuning bench' : 'Double-click to collapse the tuning bench'}
      >
        <h2 id="tune-title">Tuning bench</h2>
        <span className="tuning-note">
          {isTuning ? 'Retuning code, architecture + data plan…' : 'Retunes blocks, code, plan and tests'}
        </span>
        <div className={`bench-status${isTuning ? ' is-tuning' : ''}`} role="status" aria-live="polite">
          {isTuning ? <span className="spinner spinner--small" aria-hidden="true" /> : null}
        </div>
      </div>

      {collapsed ? null : (
        <div className="bench-grid tuning-grid">
          {SLIDERS.map((slider) => {
            const value = sliders[slider.key];
            const style = { ['--fill' as string]: `${value}%` } as CSSProperties;
            return (
              <label className="slider-row tuning-row" key={slider.key} title={slider.hint}>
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
                <span className="slider-readout tuning-val">
                  {value} · {sliderLevel(value)}
                </span>
              </label>
            );
          })}
        </div>
      )}
    </section>
  );
}
