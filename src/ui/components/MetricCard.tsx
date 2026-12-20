import React from 'react';

interface MetricCardProps {
  label: string;
  measured: string;
  theory?: string;
  accent?: 'cyan' | 'amber' | 'emerald' | 'rose';
  status?: { text: string; tone: 'ok' | 'warn' | 'danger' };
}

export const MetricCard: React.FC<MetricCardProps> = ({
  label,
  measured,
  theory,
  accent = 'cyan',
  status,
}) => {
  const accentText =
    accent === 'amber'
      ? 'text-amber-300'
      : accent === 'emerald'
        ? 'text-emerald-300'
        : accent === 'rose'
          ? 'text-rose-300'
          : 'text-cyan-300';

  return (
    <div className="rounded-xl bg-surface border border-borderline px-3.5 py-2.5 flex flex-col justify-between gap-1 shadow-md shadow-black/20">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium text-slate-400">{label}</span>
        {status && (
          <span
            className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold whitespace-nowrap shrink-0 ${
              status.tone === 'ok'
                ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                : status.tone === 'warn'
                  ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                  : 'bg-rose-500/15 text-rose-300 border border-rose-500/40'
            }`}
          >
            {status.text}
          </span>
        )}
      </div>
      <div className={`text-lg font-mono font-semibold tabular-nums ${accentText}`}>
        {measured}
      </div>
      {theory && (
        <div className="text-[11px] font-mono text-slate-400 tabular-nums">
          Theory: <span className="text-slate-200">{theory}</span>
        </div>
      )}
    </div>
  );
};
