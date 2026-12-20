import React, { useMemo } from 'react';
import type { Annotations, Data, Layout, Shape } from 'plotly.js';
import type { SpectralLineMarker } from '../../dsp/types';
import type { CompactSpectrumSeries } from '../../workers/dspWorker';
import { PlotlyChart } from './PlotlyChart';

interface SpectrumPlotProps {
  title: string;
  messageSpectrum: CompactSpectrumSeries;
  modulatedSpectrum: CompactSpectrumSeries;
  recoveredSpectrum?: CompactSpectrumSeries;
  carrierFreqHz: number;
  bandwidthHz: number;
  twoSided: boolean;
  onTwoSidedChange: (val: boolean) => void;
  useDb: boolean;
  onUseDbChange: (val: boolean) => void;
  markers?: SpectralLineMarker[];
}

export const SpectrumPlot: React.FC<SpectrumPlotProps> = ({
  title,
  messageSpectrum,
  modulatedSpectrum,
  recoveredSpectrum,
  carrierFreqHz,
  bandwidthHz,
  twoSided,
  onTwoSidedChange,
  useDb,
  onUseDbChange,
  markers,
}) => {
  const toKhz = (arr: number[]) => arr.map((f) => f / 1000);

  const traces = useMemo<Data[]>(() => {
    const msgY = useDb ? messageSpectrum.magnitudeDb : messageSpectrum.magnitude;
    const modY = useDb ? modulatedSpectrum.magnitudeDb : modulatedSpectrum.magnitude;

    const list: Data[] = [
      {
        x: toKhz(messageSpectrum.frequenciesHz),
        y: msgY,
        type: 'scatter',
        mode: 'lines',
        name: 'Message |X(f)|',
        line: { color: '#22D3EE', width: 1.5 },
        fill: 'tozeroy',
        fillcolor: 'rgba(34, 211, 238, 0.12)',
      },
      {
        x: toKhz(modulatedSpectrum.frequenciesHz),
        y: modY,
        type: 'scatter',
        mode: 'lines',
        name: 'Modulated |U(f)|',
        line: { color: '#F59E0B', width: 1.8 },
      },
    ];

    if (recoveredSpectrum) {
      list.push({
        x: toKhz(recoveredSpectrum.frequenciesHz),
        y: useDb ? recoveredSpectrum.magnitudeDb : recoveredSpectrum.magnitude,
        type: 'scatter',
        mode: 'lines',
        name: 'Recovered |Y(f)|',
        line: { color: '#10B981', width: 1.6, dash: 'dash' },
      });
    }

    return list;
  }, [messageSpectrum, modulatedSpectrum, recoveredSpectrum, useDb]);

  const layout = useMemo<Partial<Layout>>(() => {
    const fcK = carrierFreqHz / 1000;
    const wK = bandwidthHz / 1000;
    const shapes: Partial<Shape>[] = [
      {
        type: 'line',
        x0: fcK,
        x1: fcK,
        y0: 0,
        y1: 1,
        yref: 'paper',
        line: { color: 'rgba(245, 158, 11, 0.45)', width: 1, dash: 'dash' },
      },
      {
        type: 'rect',
        x0: fcK - wK,
        x1: fcK + wK,
        y0: 0,
        y1: 1,
        yref: 'paper',
        fillcolor: 'rgba(245, 158, 11, 0.05)',
        line: { width: 0 },
      },
    ];

    if (twoSided) {
      shapes.push(
        {
          type: 'line',
          x0: -fcK,
          x1: -fcK,
          y0: 0,
          y1: 1,
          yref: 'paper',
          line: { color: 'rgba(245, 158, 11, 0.45)', width: 1, dash: 'dash' },
        },
        {
          type: 'rect',
          x0: -fcK - wK,
          x1: -fcK + wK,
          y0: 0,
          y1: 1,
          yref: 'paper',
          fillcolor: 'rgba(245, 158, 11, 0.05)',
          line: { width: 0 },
        },
      );
    }

    const annotations: Partial<Annotations>[] = [
      {
        x: fcK,
        y: 1.0,
        yref: 'paper',
        text: `fc (${fcK.toFixed(1)}k)`,
        showarrow: false,
        font: { size: 10, color: '#FBBF24' },
        yshift: 6,
      },
    ];

    if (twoSided) {
      annotations.push({
        x: -fcK,
        y: 1.0,
        yref: 'paper',
        text: `-fc`,
        showarrow: false,
        font: { size: 10, color: '#FBBF24' },
        yshift: 6,
      });
    }

    if (!useDb && markers && markers.length > 0) {
      for (const m of markers) {
        if (m.theoreticalAmp <= 0 && m.measuredAmp < 0.01) continue;
        annotations.push({
          x: m.freqHz / 1000,
          y: m.measuredAmp,
          text: `${m.label.split(' ')[0]}: ${m.measuredAmp.toFixed(3)}V`,
          showarrow: true,
          arrowhead: 2,
          arrowsize: 0.7,
          arrowcolor: '#F59E0B',
          ax: 0,
          ay: -22,
          font: { size: 9.5, color: '#FDE68A' },
          bgcolor: 'rgba(17, 24, 39, 0.85)',
          bordercolor: 'rgba(245, 158, 11, 0.4)',
          borderpad: 2,
        });
      }
    }

    const xLimit = Math.min(48, fcK + wK * 2.2);

    return {
      xaxis: {
        title: { text: 'Frequency (kHz)', font: { size: 11, color: '#94a3b8' } },
        gridcolor: '#182338',
        zerolinecolor: '#293855',
        range: twoSided ? [-xLimit, xLimit] : [0, xLimit],
      },
      yaxis: {
        title: {
          text: useDb ? 'Magnitude (dBV)' : 'Amplitude (V)',
          font: { size: 11, color: '#94a3b8' },
        },
        gridcolor: '#182338',
        zerolinecolor: '#293855',
        range: useDb ? [-95, 8] : undefined,
      },
      shapes,
      annotations,
      legend: {
        orientation: 'h',
        x: 0,
        y: 1.16,
        font: { size: 10.5, color: '#cbd5e1' },
        bgcolor: 'rgba(0,0,0,0)',
      },
    };
  }, [carrierFreqHz, bandwidthHz, twoSided, useDb, markers]);

  return (
    <div className="rounded-xl bg-surface border border-borderline p-3.5 shadow-lg shadow-black/25">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-amber-400" />
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
            {title}
          </h3>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg bg-canvas p-0.5 border border-borderline text-[11px] font-medium">
            <button
              type="button"
              onClick={() => onTwoSidedChange(true)}
              className={`px-2 py-1 rounded-md transition ${
                twoSided
                  ? 'bg-elevated text-cyan-300 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Two-Sided (±f)
            </button>
            <button
              type="button"
              onClick={() => onTwoSidedChange(false)}
              className={`px-2 py-1 rounded-md transition ${
                !twoSided
                  ? 'bg-elevated text-cyan-300 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              One-Sided (f ≥ 0)
            </button>
          </div>
          <div className="inline-flex rounded-lg bg-canvas p-0.5 border border-borderline text-[11px] font-medium">
            <button
              type="button"
              onClick={() => onUseDbChange(false)}
              className={`px-2 py-1 rounded-md transition ${
                !useDb
                  ? 'bg-elevated text-amber-300 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Linear
            </button>
            <button
              type="button"
              onClick={() => onUseDbChange(true)}
              className={`px-2 py-1 rounded-md transition ${
                useDb
                  ? 'bg-elevated text-amber-300 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              dB
            </button>
          </div>
        </div>
      </div>
      <PlotlyChart data={traces} layout={layout} className="w-full h-[275px]" />
    </div>
  );
};
