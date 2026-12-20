import React, { useMemo } from 'react';
import type { Data, Layout } from 'plotly.js';
import type { CompactTimeSeries } from '../../workers/dspWorker';
import { PlotlyChart } from './PlotlyChart';

interface TimePlotProps {
  title: string;
  timeSeries: CompactTimeSeries;
  mode: 'modulation' | 'demodulation';
  showEnvelope: boolean;
  isOvermodulated?: boolean;
  showInstantaneousFreq?: boolean;
  showDesiredInterference?: boolean;
  showRecoveredCarrier?: boolean;
  windowMs: number;
  onWindowMsChange: (ms: number) => void;
  minWindowMs: number;
  maxWindowMs: number;
}

export const TimePlot: React.FC<TimePlotProps> = ({
  title,
  timeSeries,
  mode,
  showEnvelope,
  isOvermodulated = false,
  showInstantaneousFreq = false,
  showDesiredInterference = false,
  showRecoveredCarrier = false,
  windowMs,
  onWindowMsChange,
  minWindowMs,
  maxWindowMs,
}) => {
  const traces = useMemo<Data[]>(() => {
    const list: Data[] = [];

    if (mode === 'modulation') {
      list.push({
        x: timeSeries.timeMs,
        y: timeSeries.modulated,
        type: 'scatter',
        mode: 'lines',
        name: 'Modulated u(t)',
        line: { color: '#F59E0B', width: 1.2 },
        opacity: 0.72,
      });

      list.push({
        x: timeSeries.timeMs,
        y: timeSeries.message,
        type: 'scatter',
        mode: 'lines',
        name: 'Message xn(t)',
        line: { color: '#22D3EE', width: 2.0 },
      });

      if (showEnvelope) {
        const envColor = isOvermodulated ? '#F43F5E' : '#10B981';
        list.push({
          x: timeSeries.timeMs,
          y: timeSeries.envelopePos,
          type: 'scatter',
          mode: 'lines',
          name: isOvermodulated ? 'Envelope (Overmodulated)' : '+Envelope',
          line: { color: envColor, width: 1.8, dash: 'dash' },
        });
        list.push({
          x: timeSeries.timeMs,
          y: timeSeries.envelopeNeg,
          type: 'scatter',
          mode: 'lines',
          name: '-Envelope',
          showlegend: false,
          line: { color: envColor, width: 1.3, dash: 'dot' },
        });
      }
      if (showInstantaneousFreq && timeSeries.instantaneousFreqHz) {
        list.push({
          x: timeSeries.timeMs,
          y: timeSeries.instantaneousFreqHz.map((f) => f / 1000),
          type: 'scatter',
          mode: 'lines',
          name: 'Inst. Freq fi(t) (kHz)',
          yaxis: 'y2',
          line: { color: '#A78BFA', width: 1.8 },
        });
      }
    } else {
      // Original: wide solid line, drawn first so it stays visible underneath
      // the thinner dotted Recovered trace when the two coincide (rho ~ 1).
      list.push({
        x: timeSeries.timeMs,
        y: timeSeries.message,
        type: 'scatter',
        mode: 'lines',
        name: 'Original x(t)',
        line: { color: '#22D3EE', width: 3.5 },
      });

      if (timeSeries.recovered) {
        list.push({
          x: timeSeries.timeMs,
          y: timeSeries.recovered,
          type: 'scatter',
          mode: 'lines',
          name: 'Recovered y(t)',
          line: { color: '#10B981', width: 1.6, dash: 'dot' },
        });
      }

      if (showDesiredInterference && timeSeries.desired) {
        list.push({
          x: timeSeries.timeMs,
          y: timeSeries.desired,
          type: 'scatter',
          mode: 'lines',
          name: 'Desired (0.5·Ac·x·cos φ)',
          line: { color: '#A78BFA', width: 1.5, dash: 'dash' },
        });
      }

      if (showDesiredInterference && timeSeries.interference) {
        list.push({
          x: timeSeries.timeMs,
          y: timeSeries.interference,
          type: 'scatter',
          mode: 'lines',
          name: 'Quadrature Interference (±0.5·Ac·x̂·sin φ)',
          line: { color: '#F43F5E', width: 1.6, dash: 'dot' },
        });
      }

      if (showRecoveredCarrier && timeSeries.recoveredCarrier) {
        list.push({
          x: timeSeries.timeMs,
          y: timeSeries.recoveredCarrier,
          type: 'scatter',
          mode: 'lines',
          name: 'Recovered Pilot Carrier',
          line: { color: '#F59E0B', width: 1.0 },
          opacity: 0.45,
        });
      }
    }

    return list;
  }, [
    timeSeries,
    mode,
    showEnvelope,
    isOvermodulated,
    showInstantaneousFreq,
    showDesiredInterference,
    showRecoveredCarrier,
  ]);

  const hasMultiLegend = mode === 'demodulation' && showDesiredInterference;
  const hasInstFreq = mode === 'modulation' && showInstantaneousFreq && Boolean(timeSeries.instantaneousFreqHz);

  // The x-axis must start at the first available sample. After edge trimming
  // the first timestamp is > 0, so a hard-coded range of [0, windowMs] leaves
  // an empty gap on the left and cuts the data short on the right.
  const tStart = timeSeries.timeMs.length > 0 ? timeSeries.timeMs[0] : 0;
  // ...and it must not run past the last sample either.
  const tEnd =
    timeSeries.timeMs.length > 0
      ? timeSeries.timeMs[timeSeries.timeMs.length - 1]
      : windowMs;

  const layout = useMemo<Partial<Layout>>(
    () => ({
      margin: { l: 54, r: hasInstFreq ? 54 : 18, t: hasMultiLegend ? 46 : 30, b: 40 },
      xaxis: {
        title: { text: 'Time (ms)', font: { size: 11, color: '#94a3b8' } },
        gridcolor: '#182338',
        zerolinecolor: '#293855',
        range: [tStart, Math.min(tStart + windowMs, tEnd)],
      },
      yaxis: {
        title: { text: 'Amplitude (V)', font: { size: 11, color: '#94a3b8' } },
        gridcolor: '#182338',
        zerolinecolor: '#293855',
      },
      ...(hasInstFreq
        ? {
            yaxis2: {
              title: { text: 'fi(t) (kHz)', font: { size: 11, color: '#A78BFA' } },
              overlaying: 'y',
              side: 'right',
              showgrid: false,
              tickfont: { color: '#A78BFA', size: 10 },
            },
          }
        : {}),
      legend: {
        orientation: 'h',
        x: 0,
        y: hasMultiLegend ? 1.24 : 1.16,
        font: { size: 10.5, color: '#cbd5e1' },
        bgcolor: 'rgba(0,0,0,0)',
      },
    }),
    [windowMs, hasMultiLegend, hasInstFreq, tStart, tEnd],
  );

  return (
    <div className="rounded-xl bg-surface border border-borderline p-3.5 shadow-lg shadow-black/25">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-cyan-400" />
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
            {title}
          </h3>
        </div>
        <div className="flex items-center gap-2.5">
          <span className="text-[11px] font-mono text-slate-400">
            Window: <span className="text-slate-200">{windowMs} ms</span>
          </span>
          <input
            type="range"
            min={minWindowMs}
            max={maxWindowMs}
            step={1}
            value={windowMs}
            onChange={(e) => onWindowMsChange(parseInt(e.target.value, 10))}
            className="studio-slider w-28"
            aria-label="Time window milliseconds"
          />
        </div>
      </div>
      <PlotlyChart data={traces} layout={layout} className="w-full h-[265px]" />
    </div>
  );
};