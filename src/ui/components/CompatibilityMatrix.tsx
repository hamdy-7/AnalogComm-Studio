import React from 'react';
import type { DemodulatorType, MatrixCellResult } from '../../dsp/types';

interface CompatibilityMatrixProps {
  results: MatrixCellResult[];
  onSelectCombo?: (
    signalId: MatrixCellResult['signalId'],
    detector: DemodulatorType,
  ) => void;
}

const SIGNALS: MatrixCellResult['signalId'][] = [
  'AM',
  'DSB-SC',
  'DSB+PC',
  'USSB',
  'LSSB+PC',
  'VSB',
];

const DETECTORS: { id: DemodulatorType; label: string; short: string }[] = [
  { id: 'envelope-ideal', label: 'Ideal Envelope |z(t)|', short: 'Ideal Env' },
  { id: 'envelope-diode-rc', label: 'Diode + RC Envelope', short: 'Diode+RC' },
  { id: 'coherent', label: 'Coherent Product', short: 'Coherent' },
  { id: 'pilot-coherent', label: 'Pilot BPF/PLL Coherent', short: 'Pilot Rec' },
];

function buildPolyline(vals: number[], width: number, height: number): string {
  if (vals.length === 0) return '';
  let maxAbs = 1e-6;
  for (const v of vals) {
    if (Math.abs(v) > maxAbs) maxAbs = Math.abs(v);
  }
  const midY = height / 2;
  const amp = height * 0.4;
  return vals
    .map((v, i) => {
      const x = (i / Math.max(1, vals.length - 1)) * width;
      const y = midY - (v / maxAbs) * amp;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
}

export const CompatibilityMatrix: React.FC<CompatibilityMatrixProps> = ({
  results,
  onSelectCombo,
}) => {
  const lookup = new Map<string, MatrixCellResult>();
  for (const cell of results) {
    lookup.set(`${cell.signalId}__${cell.detector}`, cell);
  }

  return (
    <div className="rounded-xl bg-surface border border-borderline p-4 shadow-lg shadow-black/25 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
            Modulation × Demodulator Compatibility Matrix
          </h3>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Quantitative Pearson correlation (ρ) &amp; waveform sparkline comparison (cyan: original, emerald/rose: recovered). Click any cell to load.
          </p>
        </div>
        <div className="flex items-center gap-2 text-[10px] font-mono">
          <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
            PASS ρ ≥ 0.94
          </span>
          <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
            DEGRADED
          </span>
          <span className="px-2 py-0.5 rounded bg-rose-500/15 text-rose-300 border border-rose-500/30">
            INCOMPATIBLE
          </span>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-borderline text-[11px] font-mono text-slate-400">
              <th className="py-2 pr-3 font-medium">Signal</th>
              {DETECTORS.map((d) => (
                <th key={d.id} className="py-2 px-2 font-medium text-center">
                  {d.short}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-borderline/60">
            {SIGNALS.map((sig) => (
              <tr key={sig} className="hover:bg-elevated/30 transition">
                <td className="py-2.5 pr-3 font-mono text-xs font-semibold text-amber-300 whitespace-nowrap">
                  {sig}
                </td>
                {DETECTORS.map((det) => {
                  const cell = lookup.get(`${sig}__${det.id}`);
                  if (!cell) {
                    return (
                      <td key={det.id} className="py-2 px-2 text-center text-xs text-slate-500">
                        —
                      </td>
                    );
                  }
                  const tone =
                    cell.status === 'pass'
                      ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                      : cell.status === 'degraded'
                        ? 'border-amber-500/35 bg-amber-500/10 text-amber-300'
                        : 'border-rose-500/30 bg-rose-500/10 text-rose-300';

                  const recStroke =
                    cell.status === 'pass'
                      ? '#10B981'
                      : cell.status === 'degraded'
                        ? '#F59E0B'
                        : '#F43F5E';

                  return (
                    <td key={det.id} className="py-2 px-1.5">
                      <button
                        type="button"
                        onClick={() => onSelectCombo?.(sig, det.id)}
                        title={cell.note}
                        className={`w-full rounded-lg border p-2 text-left transition hover:brightness-110 ${tone}`}
                      >
                        <div className="flex items-center justify-between gap-1 font-mono text-[10px]">
                          <span className="font-semibold">
                            ρ={cell.correlation.toFixed(2)}
                          </span>
                          <span className="opacity-80">
                            MSE {cell.nmse.toFixed(2)}
                          </span>
                        </div>
                        <svg
                          viewBox="0 0 110 26"
                          className="w-full h-6 mt-1 overflow-visible"
                        >
                          <polyline
                            fill="none"
                            stroke="#22D3EE"
                            strokeWidth="1.2"
                            strokeOpacity="0.55"
                            points={buildPolyline(cell.sparklineOriginal, 110, 26)}
                          />
                          <polyline
                            fill="none"
                            stroke={recStroke}
                            strokeWidth="1.4"
                            points={buildPolyline(cell.sparklineRecovered, 110, 26)}
                          />
                        </svg>
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
