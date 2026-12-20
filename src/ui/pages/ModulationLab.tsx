import React, { useMemo, useState } from 'react';
import type { Data, Layout } from 'plotly.js';
import { AlertOctagon, CheckCircle2 } from 'lucide-react';
import { SIMULATION_CONFIG } from '../../config/simulationConfig';
import { evaluateVsbTransfer } from '../../dsp/modulation/vsb';
import type {
  ModulationParams,
  Phase1ModulationScheme,
  Signal,
  TestMessageId,
} from '../../dsp/types';
import { MODULATION_THEORY } from '../../theory/modulationTheory';
import type { DspWorkerResponse } from '../../workers/dspWorker';
import { AudioControlBar } from '../components/AudioControlBar';
import { BlockDiagram } from '../components/BlockDiagram';
import { MetricCard } from '../components/MetricCard';
import { ParamSlider } from '../components/ParamSlider';
import { PlotlyChart } from '../components/PlotlyChart';
import { SpectrumPlot } from '../components/SpectrumPlot';
import { TheoryPanel } from '../components/TheoryPanel';
import { TimePlot } from '../components/TimePlot';

interface ModulationLabProps {
  sourceId: TestMessageId;
  onSelectSource: (id: Exclude<TestMessageId, 'custom'>) => void;
  singleToneFreqHz: number;
  onSingleToneFreqChange: (hz: number) => void;
  customLabel?: string;
  onCustomSignalLoaded: (sig: Signal) => void;
  modParams: ModulationParams;
  onModParamsChange: (next: ModulationParams) => void;
  timeWindowMs: number;
  onTimeWindowMsChange: (ms: number) => void;
  spectrumTwoSided: boolean;
  onSpectrumTwoSidedChange: (val: boolean) => void;
  dspData: DspWorkerResponse | null;
}

export const ModulationLab: React.FC<ModulationLabProps> = ({
  sourceId,
  onSelectSource,
  singleToneFreqHz,
  onSingleToneFreqChange,
  customLabel,
  onCustomSignalLoaded,
  modParams,
  onModParamsChange,
  timeWindowMs,
  onTimeWindowMsChange,
  spectrumTwoSided,
  onSpectrumTwoSidedChange,
  dspData,
}) => {
  const [showEnvelope, setShowEnvelope] = useState(true);
  const [useDb, setUseDb] = useState(false);

  const isSsb = modParams.scheme === 'SSB-USB' || modParams.scheme === 'SSB-LSB';
  const isAm = modParams.scheme === 'AM';
  const isVsb = modParams.scheme === 'VSB';
  const isOvermodulated =
    isAm && modParams.modIndex > SIMULATION_CONFIG.MOD_INDEX.OVERMOD_THRESHOLD;

  const updateParam = <K extends keyof ModulationParams>(
    key: K,
    value: ModulationParams[K],
  ) => {
    onModParamsChange({ ...modParams, [key]: value });
  };

  const vsbTraces = useMemo<Data[]>(() => {
    const vsb = dspData?.vsbAnalysis;
    if (!vsb) return [];
    const fK = vsb.frequenciesBasebandHz.map((f) => f / 1000);
    return [
      {
        x: fK,
        y: vsb.hUpperShifted,
        type: 'scatter',
        mode: 'lines',
        name: 'H(f + fc)',
        line: { color: '#22D3EE', width: 1.5, dash: 'dash' },
      },
      {
        x: fK,
        y: vsb.hLowerShifted,
        type: 'scatter',
        mode: 'lines',
        name: 'H(f - fc)',
        line: { color: '#F59E0B', width: 1.5, dash: 'dot' },
      },
      {
        x: fK,
        y: vsb.sumResponse,
        type: 'scatter',
        mode: 'lines',
        name: 'H(f - fc) + H(f + fc)',
        line: { color: '#10B981', width: 2.3 },
      },
    ];
  }, [dspData?.vsbAnalysis]);

  const vsbLayout = useMemo<Partial<Layout>>(
    () => ({
      xaxis: {
        title: { text: 'Baseband Frequency f (kHz)', font: { size: 11, color: '#94a3b8' } },
        gridcolor: '#182338',
        zerolinecolor: '#293855',
      },
      yaxis: {
        title: { text: 'Filter Gain', font: { size: 11, color: '#94a3b8' } },
        gridcolor: '#182338',
        zerolinecolor: '#293855',
        range: [-0.08, 1.25],
      },
      legend: {
        orientation: 'h',
        x: 0,
        y: 1.18,
        font: { size: 10.5, color: '#cbd5e1' },
        bgcolor: 'rgba(0,0,0,0)',
      },
    }),
    [],
  );

  const metrics = dspData?.modulationMetrics;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
      {/* Left Control Rail */}
      <section className="lg:col-span-3 rounded-xl bg-surface border border-borderline p-4 space-y-5 shadow-lg shadow-black/25">
        {/* Modulation Scheme Selector */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
              Modulation Scheme
            </span>
            {isOvermodulated && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-500/20 border border-rose-500/50 text-[10px] font-mono font-bold text-rose-300 animate-pulse">
                <AlertOctagon className="w-3 h-3" /> OVERMODULATED
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            {(
              [
                { id: 'AM', label: 'AM (DSB-LC)' },
                { id: 'DSB-SC', label: 'DSB-SC' },
                { id: 'SSB-USB', label: 'SSB' },
                { id: 'VSB', label: 'VSB' },
              ] as { id: Phase1ModulationScheme; label: string }[]
            ).map((opt) => {
              const selected =
                opt.id === 'SSB-USB' ? isSsb : modParams.scheme === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => updateParam('scheme', opt.id)}
                  className={`px-3 py-2 rounded-lg text-xs font-semibold border transition ${
                    selected
                      ? 'bg-amber-500/15 border-amber-400/60 text-amber-200 shadow-sm'
                      : 'bg-canvas border-borderline text-slate-300 hover:border-slate-500'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {isSsb && (
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-canvas border border-borderline">
              <button
                type="button"
                onClick={() => updateParam('scheme', 'SSB-USB')}
                className={`py-1 rounded text-[11px] font-mono font-medium transition ${
                  modParams.scheme === 'SSB-USB'
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                USB (Upper)
              </button>
              <button
                type="button"
                onClick={() => updateParam('scheme', 'SSB-LSB')}
                className={`py-1 rounded text-[11px] font-mono font-medium transition ${
                  modParams.scheme === 'SSB-LSB'
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                LSB (Lower)
              </button>
            </div>
          )}
        </div>

        {/* RF & Baseband Parameters */}
        <div className="pt-3 border-t border-borderline space-y-4">
          <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400 block">
            Modulator Parameters
          </span>

          <ParamSlider
            label="Carrier Frequency fc"
            value={modParams.carrierFreqHz / 1000}
            min={SIMULATION_CONFIG.CARRIER_FREQ.MIN_HZ / 1000}
            max={SIMULATION_CONFIG.CARRIER_FREQ.MAX_HZ / 1000}
            step={SIMULATION_CONFIG.CARRIER_FREQ.STEP_HZ / 1000}
            unit="kHz"
            precision={2}
            accent="amber"
            onChange={(v) => updateParam('carrierFreqHz', Math.round(v * 1000))}
          />

          <ParamSlider
            label="Message Bandwidth W"
            value={modParams.bandwidthHz / 1000}
            min={SIMULATION_CONFIG.MESSAGE_BW.MIN_HZ / 1000}
            max={SIMULATION_CONFIG.MESSAGE_BW.MAX_HZ / 1000}
            step={SIMULATION_CONFIG.MESSAGE_BW.STEP_HZ / 1000}
            unit="kHz"
            precision={1}
            accent="cyan"
            onChange={(v) => {
              const nextW = Math.round(v * 1000);
              onModParamsChange({
                ...modParams,
                bandwidthHz: nextW,
                vestigeHz: Math.min(modParams.vestigeHz, nextW),
              });
            }}
          />

          <ParamSlider
            label="Carrier Amplitude Ac"
            value={modParams.carrierAmp}
            min={SIMULATION_CONFIG.CARRIER_AMP.MIN_V}
            max={SIMULATION_CONFIG.CARRIER_AMP.MAX_V}
            step={SIMULATION_CONFIG.CARRIER_AMP.STEP_V}
            unit="V"
            precision={1}
            accent="amber"
            onChange={(v) => updateParam('carrierAmp', v)}
          />

          {isAm && (
            <ParamSlider
              label="Modulation Index m"
              value={modParams.modIndex}
              min={SIMULATION_CONFIG.MOD_INDEX.MIN}
              max={SIMULATION_CONFIG.MOD_INDEX.MAX}
              step={SIMULATION_CONFIG.MOD_INDEX.STEP}
              precision={2}
              accent={isOvermodulated ? 'rose' : 'emerald'}
              badge={
                isOvermodulated
                  ? { text: 'OVERMODULATED', tone: 'danger' }
                  : { text: 'Linear m≤1', tone: 'ok' }
              }
              onChange={(v) => updateParam('modIndex', v)}
            />
          )}

          {isVsb && (
            <ParamSlider
              label="Vestige Width fa"
              value={modParams.vestigeHz / 1000}
              min={SIMULATION_CONFIG.VSB_VESTIGE.MIN_HZ / 1000}
              max={modParams.bandwidthHz / 1000}
              step={SIMULATION_CONFIG.VSB_VESTIGE.STEP_HZ / 1000}
              unit="kHz"
              precision={2}
              accent="amber"
              hint="Transition width around fc where H(f) rolls off smoothly."
              onChange={(v) => updateParam('vestigeHz', Math.round(v * 1000))}
            />
          )}

          {!isAm && (
            <div className="rounded-lg bg-canvas/70 border border-borderline p-2.5 space-y-2.5">
              <label className="flex items-center justify-between cursor-pointer">
                <span className="text-xs font-medium text-slate-300">
                  Add Pilot Carrier (+PC)
                </span>
                <input
                  type="checkbox"
                  checked={modParams.includePilot}
                  onChange={(e) => updateParam('includePilot', e.target.checked)}
                  className="h-4 w-4 accent-cyan-400 rounded cursor-pointer"
                />
              </label>
              {modParams.includePilot && (
                <ParamSlider
                  label="Pilot Ratio α = Ap / Ac"
                  value={modParams.pilotRatio}
                  min={SIMULATION_CONFIG.PILOT_RATIO.MIN}
                  max={SIMULATION_CONFIG.PILOT_RATIO.MAX}
                  step={SIMULATION_CONFIG.PILOT_RATIO.STEP}
                  precision={2}
                  accent="amber"
                  onChange={(v) => updateParam('pilotRatio', v)}
                />
              )}
            </div>
          )}

          <label className="flex items-center justify-between cursor-pointer pt-1">
            <span className="text-xs text-slate-300">Overlay Signal Envelope</span>
            <input
              type="checkbox"
              checked={showEnvelope}
              onChange={(e) => setShowEnvelope(e.target.checked)}
              className="h-4 w-4 accent-emerald-400 rounded cursor-pointer"
            />
          </label>
        </div>

        {/* Message & Audio Controls */}
        <div className="pt-3 border-t border-borderline">
          <AudioControlBar
            sourceId={sourceId}
            onSelectSource={onSelectSource}
            singleToneFreqHz={singleToneFreqHz}
            onSingleToneFreqChange={onSingleToneFreqChange}
            customLabel={customLabel}
            onCustomSignalLoaded={onCustomSignalLoaded}
            audioBuffers={dspData?.audioBuffers}
          />
        </div>
      </section>

      {/* Center Plots & Telemetry */}
      <section className="lg:col-span-6 space-y-4">
        <BlockDiagram
          mode="modulation"
          scheme={modParams.scheme}
          bandwidthHz={modParams.bandwidthHz}
          carrierFreqHz={modParams.carrierFreqHz}
          modIndex={modParams.modIndex}
          vestigeHz={modParams.vestigeHz}
          includePilot={modParams.includePilot}
          pilotRatio={modParams.pilotRatio}
        />

        {/* Overmodulation Alert Banner */}
        {isOvermodulated && (
          <div className="rounded-xl bg-rose-500/10 border border-rose-500/40 px-4 py-2.5 flex items-center gap-3 text-xs text-rose-200">
            <AlertOctagon className="w-5 h-5 text-rose-400 shrink-0" />
            <div>
              <strong className="font-semibold text-rose-300">
                AM Overmodulation Detected (m = {modParams.modIndex.toFixed(2)} &gt; 1.0):
              </strong>{' '}
              1 + m·xₙ(t) crosses zero, reversing carrier phase by 180° and creating
              envelope distortion in non-coherent detectors.
            </div>
          </div>
        )}

        {/* Measured vs Theoretical Telemetry Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <MetricCard
            label="Occupied Bandwidth"
            measured={
              metrics
                ? `${(metrics.measuredBandwidthHz / 1000).toFixed(2)} kHz`
                : '—'
            }
            theory={
              metrics
                ? `${(metrics.theoreticalBandwidthHz / 1000).toFixed(2)} kHz (${
                    sourceId === 'single-tone'
                      ? isSsb
                        ? 'fm'
                        : isVsb
                          ? singleToneFreqHz < modParams.vestigeHz
                            ? 'fm + fa'
                            : 'fm'
                          : '2*fm'
                      : isSsb
                        ? 'W'
                        : isVsb
                          ? 'W+fa'
                          : '2W'
                  })`
                : undefined
            }
            accent="cyan"
          />
          <MetricCard
            label="Carrier Power Pc"
            measured={metrics ? `${metrics.carrierPower.toFixed(4)} W` : '—'}
            theory={
              isAm
                ? `${(0.5 * modParams.carrierAmp ** 2).toFixed(4)} W (Ac²/2)`
                : modParams.includePilot
                  ? `${(0.5 * (modParams.carrierAmp * modParams.pilotRatio) ** 2).toFixed(4)} W`
                  : '0.0000 W (Suppressed)'
            }
            accent="amber"
          />
          <MetricCard
            label="Sideband Power Psb"
            measured={metrics ? `${metrics.sidebandPower.toFixed(4)} W` : '—'}
            theory={
              metrics
                ? isAm
                  ? `${(0.5 * modParams.carrierAmp ** 2 * modParams.modIndex ** 2 * metrics.messagePower).toFixed(4)} W · Pt = ${metrics.totalPower.toFixed(4)} W`
                  : modParams.scheme === 'DSB-SC'
                    ? `Total Pt = ${(
                        0.5 * modParams.carrierAmp ** 2 * metrics.messagePower +
                        (modParams.includePilot
                          ? 0.5 * (modParams.carrierAmp * modParams.pilotRatio) ** 2
                          : 0)
                      ).toFixed(4)} W`
                    : isVsb && sourceId === 'single-tone'
                      ? (() => {
                          // Psb = (Ac^2 / 8) * (|H(fc+fm)|^2 + |H(fc-fm)|^2)
                          const hUsb = evaluateVsbTransfer(
                            modParams.carrierFreqHz + singleToneFreqHz,
                            modParams.carrierFreqHz,
                            modParams.bandwidthHz,
                            modParams.vestigeHz,
                          );
                          const hLsb = evaluateVsbTransfer(
                            modParams.carrierFreqHz - singleToneFreqHz,
                            modParams.carrierFreqHz,
                            modParams.bandwidthHz,
                            modParams.vestigeHz,
                          );
                          const psbTheory =
                            0.125 * modParams.carrierAmp ** 2 * (hUsb * hUsb + hLsb * hLsb);
                          const pilotPower = modParams.includePilot
                            ? 0.5 * (modParams.carrierAmp * modParams.pilotRatio) ** 2
                            : 0;
                          return `${psbTheory.toFixed(4)} W · Pt = ${(psbTheory + pilotPower).toFixed(4)} W`;
                        })()
                      : `Total Pt = ${metrics.totalPower.toFixed(4)} W`
                : undefined
            }
            accent="amber"
          />
          <MetricCard
            label="Power Efficiency η"
            measured={
              metrics ? `${(metrics.measuredEfficiency * 100).toFixed(1)}%` : '—'
            }
            theory={
              metrics
                ? `${(metrics.theoreticalEfficiency * 100).toFixed(1)}%`
                : undefined
            }
            accent="emerald"
            status={
              isAm
                ? { text: isOvermodulated ? 'm > 1' : 'AM', tone: isOvermodulated ? 'danger' : 'ok' }
                : { text: modParams.includePilot ? '+PC' : '100% SC', tone: 'ok' }
            }
          />
        </div>

        {/* Time Domain Plot */}
        {dspData && (
          <TimePlot
            title="Time-Domain Waveform & Envelope"
            timeSeries={dspData.timeSeries}
            mode="modulation"
            showEnvelope={showEnvelope}
            isOvermodulated={isOvermodulated}
            windowMs={timeWindowMs}
            onWindowMsChange={onTimeWindowMsChange}
            minWindowMs={SIMULATION_CONFIG.UI.TIME_WINDOW_MIN_MS}
            maxWindowMs={SIMULATION_CONFIG.UI.TIME_WINDOW_MAX_MS}
          />
        )}

        {/* Spectrum Plot */}
        {dspData && (
          <SpectrumPlot
            title="Frequency Spectrum (Message vs Modulated)"
            messageSpectrum={dspData.messageSpectrum}
            modulatedSpectrum={dspData.modulatedSpectrum}
            carrierFreqHz={modParams.carrierFreqHz}
            bandwidthHz={modParams.bandwidthHz}
            twoSided={spectrumTwoSided}
            onTwoSidedChange={onSpectrumTwoSidedChange}
            useDb={useDb}
            onUseDbChange={setUseDb}
            markers={metrics?.singleToneMarkers}
          />
        )}

        {/* Single-Tone Spectral Line Verification Card */}
        {metrics?.singleToneMarkers && sourceId === 'single-tone' && (
          <div className="rounded-xl bg-surface border border-borderline p-3.5 shadow-lg shadow-black/25">
            <div className="flex items-center justify-between mb-2.5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                Single-Tone Two-Sided Spectral Lines Verification
              </h3>
              <span className="text-[11px] font-mono text-cyan-300">
                fm = {singleToneFreqHz} Hz
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              {metrics.singleToneMarkers.map((m) => (
                <div
                  key={m.label}
                  className="rounded-lg bg-canvas border border-borderline p-2.5 font-mono text-xs"
                >
                  <div className="text-[11px] text-slate-400">{m.label}</div>
                  <div className="text-[11px] text-amber-300 mt-0.5">
                    {(m.freqHz / 1000).toFixed(2)} kHz
                  </div>
                  <div className="mt-1.5 text-sm font-semibold text-white">
                    {m.measuredAmp.toFixed(4)} V
                  </div>
                  <div className="text-[10px] text-slate-400">
                    Theory: {m.theoreticalAmp.toFixed(4)} V
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* VSB Vestigial Symmetry Verification Plot */}
        {isVsb && dspData?.vsbAnalysis && (
          <div className="rounded-xl bg-surface border border-borderline p-3.5 shadow-lg shadow-black/25">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                VSB No-Distortion Condition: H(f − fc) + H(f + fc) over |f| ≤ W
              </h3>
              <span
                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-mono font-semibold border ${
                  dspData.vsbAnalysis.satisfiesNoDistortion
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                    : 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Max Error: {dspData.vsbAnalysis.maxDeviation.toExponential(2)} (Constant = 1.0)
              </span>
            </div>
            <PlotlyChart
              data={vsbTraces}
              layout={vsbLayout}
              className="w-full h-[210px]"
            />
          </div>
        )}
      </section>

      {/* Right Theory Panel */}
      <section className="lg:col-span-3">
        <TheoryPanel content={MODULATION_THEORY[modParams.scheme]} />
      </section>
    </div>
  );
};
