import React from 'react';

interface ParamSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  precision?: number;
  accent?: 'cyan' | 'amber' | 'rose' | 'emerald';
  badge?: { text: string; tone: 'danger' | 'warn' | 'ok' };
  disabled?: boolean;
  hint?: string;
  onChange: (val: number) => void;
}

export const ParamSlider: React.FC<ParamSliderProps> = ({
  label,
  value,
  min,
  max,
  step,
  unit = '',
  precision = 2,
  accent = 'cyan',
  badge,
  disabled = false,
  hint,
  onChange,
}) => {
  const sliderToneClass =
    accent === 'amber'
      ? 'slider-amber'
      : accent === 'rose'
        ? 'slider-rose'
        : accent === 'emerald'
          ? 'slider-emerald'
          : '';

  const valueColorClass =
    badge?.tone === 'danger'
      ? 'text-rose-400 border-rose-500/40 bg-rose-500/10'
      : accent === 'amber'
        ? 'text-amber-300 border-amber-500/30 bg-amber-500/10'
        : accent === 'emerald'
          ? 'text-emerald-300 border-emerald-500/30 bg-emerald-500/10'
          : 'text-cyan-300 border-cyan-500/30 bg-cyan-500/10';

  const formatted =
    step >= 1 && precision === 0
      ? Math.round(value).toString()
      : value.toFixed(precision);

  return (
    <div className={`space-y-1.5 ${disabled ? 'opacity-45 pointer-events-none' : ''}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-slate-300 tracking-tight">
          {label}
        </span>
        <div className="flex items-center gap-1.5">
          {badge && (
            <span
              className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold uppercase tracking-wider border ${
                badge.tone === 'danger'
                  ? 'bg-rose-500/15 text-rose-300 border-rose-500/50 animate-pulse'
                  : badge.tone === 'warn'
                    ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                    : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
              }`}
            >
              {badge.text}
            </span>
          )}
          <span
            className={`px-2 py-0.5 rounded border font-mono text-[11px] font-medium tabular-nums ${valueColorClass}`}
          >
            {formatted}
            {unit ? ` ${unit}` : ''}
          </span>
        </div>
      </div>

      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className={`studio-slider ${sliderToneClass}`}
      />

      {hint && <p className="text-[11px] text-slate-400 leading-snug">{hint}</p>}
    </div>
  );
};
