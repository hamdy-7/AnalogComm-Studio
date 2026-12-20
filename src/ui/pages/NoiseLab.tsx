import React, { useMemo, useState } from 'react';
import { AlertTriangle, Play } from 'lucide-react';
import type { Data } from 'plotly.js';
import { SIMULATION_CONFIG } from '../../config/simulationConfig';
import { besselJ } from '../../dsp/angle';
import { deemphasisImprovement } from '../../dsp/noiseLab';
import type {
  NoiseChainParams,
  NoiseScheme,
  Signal,
  TestMessageId,
} from '../../dsp/types';
import { NOISE_THEORY } from '../../theory/noiseTheory';
import type {
  DspWorkerResponse,
  NoiseNarrowbandWorkerParams,
  NoiseSweepEntry,
} from '../../workers/dspWorker';
import { AudioControlBar } from '../components/AudioControlBar';
import { MetricCard } from '../components/MetricCard';
import { ParamSlider } from '../components/ParamSlider';
import { PlotlyChart } from '../components/PlotlyChart';
import { TheoryPanel } from '../components/TheoryPanel';
import { TimePlot } from '../components/TimePlot';

export type NoiseLabSection = 'explorer' | 'comparison' | 'listen';

interface NoiseLabProps {
  section: NoiseLabSection;
  onSectionChange: (sec: NoiseLabSection) => void;
  narrowbandParams: NoiseNarrowbandWorkerParams;
  onNarrowbandParamsChange: (next: NoiseNarrowbandWorkerParams) => void;
  noiseChainParams: NoiseChainParams;
  onNoiseChainParamsChange: (next: NoiseChainParams) => void;
  sourceId: TestMessageId;
  onSelectSource: (id: Exclude<TestMessageId, 'custom'>) => void;
  singleToneFreqHz: number;
  onSingleToneFreqChange: (hz: number) => void;
  customLabel?: string;
  onCustomSignalLoaded: (sig: Signal) => void;
  timeWindowMs: number;
  onTimeWindowMsChange: (ms: number) => void;
  dspData: DspWorkerResponse | null;
  sweepData: NoiseSweepEntry[] | null;
  sweepRunning: boolean;
  onRunSweep: () => void;
}

const SWEEP_COLORS = ['#22D3EE', '#10B981', '#F59E0B', '#A855F7', '#F43F5E'];

const SCHEME_OPTIONS: { id: NoiseScheme; label: string }[] = [
  { id: 'DSB-SC', label: 'DSB-SC' },
  { id: 'SSB', label: 'SSB' },
  { id: 'AM-env', label: 'AM (Envelope)' },
  { id: 'AM-coh', label: 'AM (Coherent)' },
  { id: 'FM', label: 'FM' },
];

// Linear coherent schemes have no threshold effect (output SNR is linear in input SNR).
const LINEAR_SCHEMES: NoiseScheme[] = ['DSB-SC', 'SSB', 'AM-coh'];

// Lecture "Bandwidth Tradeoff" table (Table 2.4): a spectral line counts toward
// the bandwidth when |Jn(beta)| > 1%. With fm = W the table gives
// Bn = 2 * nMax, e.g. beta=2 -> 8 and beta=5 -> 16.
const LECTURE_BN_LINE_THRESHOLD = 0.01;
const LECTURE_BN_MAX_ORDER = 40;

function lectureBnForFm(beta: number): number {
  let nMax = 0;
  for (let n = 1; n <= LECTURE_BN_MAX_ORDER; n++) {
    if (Math.abs(besselJ(n, beta)) > LECTURE_BN_LINE_THRESHOLD) nMax = n;
  }
  return 2 * nMax;
}

// Returns the Bn of the lecture table for a sweep entry, or null if unknown.
function lectureBn(scheme: NoiseScheme, label: string): number | null {
  if (scheme === 'SSB') return 1;
  if (scheme === 'FM') {
    // Sweep labels look like "FM (β=2)"; read beta from the label.
    const m = label.match(/β\s*=\s*([\d.]+)/);
    if (!m) return null;
    return lectureBnForFm(parseFloat(m[1]));
  }
  return 2; // AM, DSB-SC
}

export const NoiseLab: React.FC<NoiseLabProps> = ({
  section,
  onSectionChange,
  narrowbandParams,
  onNarrowbandParamsChange,
  noiseChainParams,
  onNoiseChainParamsChange,
  sourceId,
  onSelectSource,
  singleToneFreqHz,
  onSingleToneFreqChange,
  customLabel,
  onCustomSignalLoaded,
  timeWindowMs,
  onTimeWindowMsChange,
  dspData,
  sweepData,
  sweepRunning,
  onRunSweep,
}) => {
  const [addDeemphasis, setAddDeemphasis] = useState(false);
  const [deemphF0Khz, setDeemphF0Khz] = useState(2.1);
  const [deemphWKhz, setDeemphWKhz] = useState(15.0);

  const nbData = dspData?.kind === 'noiseNarrowband' ? dspData.noiseNarrowband : undefined;
  const chainData = dspData?.kind === 'noiseChain' ? dspData.noiseChain : undefined;

  const deemph = useMemo(
    () => deemphasisImprovement(deemphWKhz * 1000, deemphF0Khz * 1000),
    [deemphWKhz, deemphF0Khz],
  );

  // Explorer: White noise & bandpass noise spectra
  const whiteSpecTraces = useMemo<Data[]>(() => {
    if (!nbData) return [];
    return [
      {
        x: nbData.whiteSpectrum.frequenciesHz.map((f) => f / 1000),
        y: nbData.whiteSpectrum.magnitudeDb,
        type: 'scatter',
        mode: 'lines',
        name: 'White Noise',
        line: { color: '#94A3B8', width: 1.2 },
      },
    ];
  }, [nbData]);

  const bandpassSpecTraces = useMemo<Data[]>(() => {
    if (!nbData) return [];
    return [
      {
        x: nbData.bandpassSpectrum.frequenciesHz.map((f) => f / 1000),
        y: nbData.bandpassSpectrum.magnitudeDb,
        type: 'scatter',
        mode: 'lines',
        name: 'Band-Pass Noise',
        line: { color: '#22D3EE', width: 1.5 },
      },
    ];
  }, [nbData]);

  // Explorer: nI(t) and nQ(t) time plot
  const iqTimeTraces = useMemo<Data[]>(() => {
    if (!nbData) return [];
    return [
      {
        x: nbData.timeMs,
        y: nbData.nI,
        type: 'scatter',
        mode: 'lines',
        name: 'nI(t)',
        line: { color: '#22D3EE', width: 1.5 },
      },
      {
        x: nbData.timeMs,
        y: nbData.nQ,
        type: 'scatter',
        mode: 'lines',
        name: 'nQ(t)',
        line: { color: '#F59E0B', width: 1.5 },
      },
    ];
  }, [nbData]);

  // Explorer: Envelope histogram + Rayleigh / Rician PDF overlay
  const envelopeHistTraces = useMemo<Data[]>(() => {
    if (!nbData) return [];
    const traces: Data[] = [
      {
        x: nbData.histogramX,
        y: nbData.histogramPdf,
        type: 'bar',
        name: 'Empirical PDF',
        marker: { color: 'rgba(34, 211, 238, 0.45)', line: { color: '#22D3EE', width: 1 } },
      },
      {
        x: nbData.histogramX,
        y: nbData.rayleighPdf,
        type: 'scatter',
        mode: 'lines',
        name: 'Rayleigh Theory',
        line: { color: '#10B981', width: 2.2 },
      },
    ];
    if (nbData.ricianPdf) {
      traces.push({
        x: nbData.histogramX,
        y: nbData.ricianPdf,
        type: 'scatter',
        mode: 'lines',
        name: 'Rician Theory',
        line: { color: '#F59E0B', width: 2.4, dash: 'dash' },
      });
    }
    return traces;
  }, [nbData]);

  // Comparison: (SNR)_O vs (SNR)_I curves (solid = measured, dashed = theory, markers = threshold)
  const sweepTraces = useMemo<Data[]>(() => {
    if (!sweepData) return [];
    const list: Data[] = [];
    sweepData.forEach((entry, idx) => {
      const color = SWEEP_COLORS[idx % SWEEP_COLORS.length];
      const { result } = entry;
      const isFm = result.scheme === 'FM';
      const bonusDb = isFm && addDeemphasis ? deemph.db : 0;

      // Measured solid line
      list.push({
        x: result.points.map((p) => p.snrInDb),
        y: result.points.map((p) => p.snrOutDb),
        type: 'scatter',
        mode: 'lines',
        name: `${result.label} (Meas)`,
        line: { color, width: 2.2 },
      });

      // Theory dashed line of same color
      list.push({
        x: result.points.map((p) => p.snrInDb),
        y: result.points.map((p) => p.theoreticalSnrOutDb + bonusDb),
        type: 'scatter',
        mode: 'lines',
        name: `${result.label}${bonusDb > 0 ? ' (+De-emph)' : ''} (Theory)`,
        line: { color, width: 1.6, dash: 'dash' },
      });

      // Mark threshold point if detected
      if (result.thresholdSnrInDb !== null) {
        const thPt = result.points.find((p) => p.snrInDb === result.thresholdSnrInDb);
        if (thPt) {
          list.push({
            x: [thPt.snrInDb],
            y: [thPt.snrOutDb],
            type: 'scatter',
            mode: 'markers',
            name: `${result.label} Threshold (${thPt.snrInDb} dB)`,
            marker: { color, size: 9, symbol: 'diamond', line: { color: '#0b111e', width: 1.5 } },
            showlegend: false,
          });
        }
      }
    });
    return list;
  }, [sweepData, addDeemphasis, deemph.db]);

  const activeWarning =
    section === 'explorer'
      ? nbData?.warning
      : section === 'listen'
        ? chainData?.warning
        : undefined;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
      {/* Left Control Rail */}
      <section className="lg:col-span-3 rounded-xl bg-surface border border-borderline p-4 space-y-5 shadow-lg shadow-black/25">
        {section === 'explorer' && (
          <div className="space-y-4">
            <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400 block">
              Narrowband Noise Controls
            </span>
            <ParamSlider
              label="Center Frequency fc"
              value={narrowbandParams.carrierFreqHz / 1000}
              min={4}
              max={42}
              step={0.5}
              unit="kHz"
              precision={1}
              accent="amber"
              onChange={(v) =>
                onNarrowbandParamsChange({ ...narrowbandParams, carrierFreqHz: Math.round(v * 1000) })
              }
            />
            <ParamSlider
              label="Half-Bandwidth W"
              value={narrowbandParams.bandwidthHz / 1000}
              min={1}
              max={10}
              step={0.2}
              unit="kHz"
              precision={1}
              accent="cyan"
              onChange={(v) =>
                onNarrowbandParamsChange({ ...narrowbandParams, bandwidthHz: Math.round(v * 1000) })
              }
            />
            <ParamSlider
              label="Carrier Amplitude A"
              value={narrowbandParams.sineAmplitude}
              min={0}
              max={5}
              step={0.1}
              unit="V"
              precision={1}
              accent="emerald"
              hint="0 = Rayleigh envelope, > 0 = Rician envelope"
              onChange={(v) =>
                onNarrowbandParamsChange({ ...narrowbandParams, sineAmplitude: v })
              }
            />
          </div>
        )}

        {section === 'comparison' && (
          <div className="space-y-4">
            <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400 block">
              SNR Sweep Controls
            </span>
            <button
              type="button"
              disabled={sweepRunning}
              onClick={onRunSweep}
              className={`w-full inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg text-xs font-semibold border transition ${
                sweepRunning
                  ? 'bg-amber-500/20 border-amber-400 text-amber-200 cursor-wait'
                  : 'bg-cyan-500/15 border-cyan-400/60 text-cyan-200 hover:bg-cyan-500/25'
              }`}
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              {sweepRunning ? 'Running 0–40 dB Sweep…' : 'Run sweep'}
            </button>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Sweeps (SNR)ᵢ from 0 to 40 dB in 2 dB steps for DSB-SC, SSB, AM, FM (β = 2), and FM (β = 5).
            </p>

            <div className="pt-3 border-t border-borderline space-y-3">
              <label className="flex items-start gap-2 cursor-pointer text-xs text-slate-200">
                <input
                  type="checkbox"
                  checked={addDeemphasis}
                  onChange={(e) => setAddDeemphasis(e.target.checked)}
                  className="mt-0.5 rounded border-borderline bg-canvas text-cyan-400 focus:ring-cyan-400"
                />
                <span>Add 13 dB pre/de-emphasis to FM (theory)</span>
              </label>

              <ParamSlider
                label="De-emphasis f₀"
                value={deemphF0Khz}
                min={0.5}
                max={5.0}
                step={0.1}
                unit="kHz"
                precision={1}
                accent="amber"
                onChange={setDeemphF0Khz}
              />
              <ParamSlider
                label="Audio Bandwidth W"
                value={deemphWKhz}
                min={3.0}
                max={20.0}
                step={0.5}
                unit="kHz"
                precision={1}
                accent="cyan"
                onChange={setDeemphWKhz}
              />
              <MetricCard
                label="De-emphasis Improvement I"
                measured={`+${deemph.db.toFixed(2)} dB`}
                theory={`${deemph.factor.toFixed(1)}× noise reduction`}
                accent="emerald"
              />
            </div>
          </div>
        )}

        {section === 'listen' && (
          <div className="space-y-4">
            <div className="space-y-2">
              <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400 block">
                Modulation Scheme
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {SCHEME_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onNoiseChainParamsChange({ ...noiseChainParams, scheme: opt.id })
                    }
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition ${
                      noiseChainParams.scheme === opt.id
                        ? 'bg-amber-500/15 border-amber-400/60 text-amber-200'
                        : 'bg-canvas border-borderline text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <ParamSlider
              label="Input (SNR)ᵢ"
              value={noiseChainParams.snrInDb}
              min={0}
              max={40}
              step={1}
              unit="dB"
              precision={0}
              accent="cyan"
              onChange={(v) =>
                onNoiseChainParamsChange({ ...noiseChainParams, snrInDb: v })
              }
            />

            {noiseChainParams.scheme === 'FM' && (
              <ParamSlider
                label="FM Deviation Ratio β"
                value={noiseChainParams.fmBeta}
                min={0.5}
                max={6.0}
                step={0.25}
                unit=""
                precision={2}
                accent="amber"
                onChange={(v) =>
                  onNoiseChainParamsChange({ ...noiseChainParams, fmBeta: v })
                }
              />
            )}

            <div className="pt-3 border-t border-borderline">
              <AudioControlBar
                sourceId={sourceId}
                onSelectSource={onSelectSource}
                singleToneFreqHz={singleToneFreqHz}
                onSingleToneFreqChange={onSingleToneFreqChange}
                customLabel={customLabel}
                onCustomSignalLoaded={onCustomSignalLoaded}
                audioBuffers={dspData?.audioBuffers}
                showRecoveredButton
              />
            </div>
          </div>
        )}
      </section>

      {/* Center Plots & Telemetry */}
      <section className="lg:col-span-6 space-y-4">
        {/* Segmented Control */}
        <div className="rounded-xl bg-surface border border-borderline p-1.5 grid grid-cols-3 gap-1.5 shadow-md shadow-black/20">
          {(
            [
              { id: 'explorer', label: 'Noise Explorer' },
              { id: 'comparison', label: 'System Comparison' },
              { id: 'listen', label: 'Listen' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSectionChange(tab.id)}
              className={`px-3 py-2 rounded-lg text-xs font-semibold transition ${
                section === tab.id
                  ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/50 shadow-sm'
                  : 'text-slate-300 hover:bg-canvas/70 border border-transparent'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Nyquist / Passband Warning */}
        {activeWarning && (
          <div className="rounded-xl bg-amber-500/10 border border-amber-500/40 px-4 py-2.5 flex items-center gap-3 text-xs text-amber-200">
            <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" />
            <span>{activeWarning}</span>
          </div>
        )}

        {/* Section A: Noise Explorer */}
        {section === 'explorer' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <MetricCard
                label="Var(nI)"
                measured={nbData ? nbData.varianceI.toFixed(4) : '—'}
                theory={nbData ? `Var(n) = ${nbData.varianceN.toFixed(4)}` : undefined}
                accent="cyan"
              />
              <MetricCard
                label="Var(nQ)"
                measured={nbData ? nbData.varianceQ.toFixed(4) : '—'}
                theory="Should match Var(nI)"
                accent="amber"
              />
              <MetricCard
                label="Corr(nI, nQ)"
                measured={nbData ? nbData.correlationIQ.toFixed(4) : '—'}
                theory="Ideal = 0.0000"
                accent="emerald"
              />
              <MetricCard
                label="KS Statistic"
                measured={nbData ? nbData.ksStatistic.toFixed(4) : '—'}
                theory={narrowbandParams.sineAmplitude > 0 ? 'vs Rician CDF' : 'vs Rayleigh CDF'}
                accent={nbData && nbData.ksStatistic < 0.05 ? 'emerald' : 'amber'}
              />
            </div>

            <div className="rounded-xl bg-surface border border-borderline p-3.5 shadow-lg shadow-black/25 space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                White Gaussian Noise Spectrum
              </h3>
              <PlotlyChart
                data={whiteSpecTraces}
                layout={{
                  xaxis: { title: { text: 'Frequency (kHz)' }, gridcolor: '#1e293b' },
                  yaxis: { title: { text: 'Magnitude (dB)' }, gridcolor: '#1e293b' },
                }}
                className="w-full h-[210px]"
              />
              <p className="text-[11px] text-slate-400">
                Notice: White noise has a flat power spectral density N₀/2 across all frequencies up to Nyquist.
              </p>
            </div>

            <div className="rounded-xl bg-surface border border-borderline p-3.5 shadow-lg shadow-black/25 space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                Band-Pass Narrowband Noise Spectrum
              </h3>
              <PlotlyChart
                data={bandpassSpecTraces}
                layout={{
                  xaxis: { title: { text: 'Frequency (kHz)' }, gridcolor: '#1e293b' },
                  yaxis: { title: { text: 'Magnitude (dB)' }, gridcolor: '#1e293b' },
                }}
                className="w-full h-[210px]"
              />
              <p className="text-[11px] text-slate-400">
                Notice: The receiver BPF carves out a 2W-wide passband centered at ±fc, concentrating noise power into 2N₀W.
              </p>
            </div>

            <div className="rounded-xl bg-surface border border-borderline p-3.5 shadow-lg shadow-black/25 space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                Quadrature Components nI(t) and nQ(t)
              </h3>
              <PlotlyChart
                data={iqTimeTraces}
                layout={{
                  xaxis: { title: { text: 'Time (ms)' }, gridcolor: '#1e293b' },
                  yaxis: { title: { text: 'Amplitude' }, gridcolor: '#1e293b' },
                  legend: { orientation: 'h', y: 1.12 },
                }}
                className="w-full h-[220px]"
              />
              <p className="text-[11px] text-slate-400">
                Notice: nI(t) and nQ(t) are slowly varying baseband Gaussian processes (bandwidth W) with equal variance and near-zero correlation.
              </p>
            </div>

            <div className="rounded-xl bg-surface border border-borderline p-3.5 shadow-lg shadow-black/25 space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                Envelope Histogram vs {narrowbandParams.sineAmplitude > 0 ? 'Rician' : 'Rayleigh'} Theory
              </h3>
              <PlotlyChart
                data={envelopeHistTraces}
                layout={{
                  xaxis: { title: { text: 'Envelope r' }, gridcolor: '#1e293b' },
                  yaxis: { title: { text: 'Probability Density p(r)' }, gridcolor: '#1e293b' },
                  legend: { orientation: 'h', y: 1.12 },
                  barmode: 'overlay',
                }}
                className="w-full h-[250px]"
              />
              <p className="text-[11px] text-slate-400">
                Notice: With A = 0 the envelope follows a skewed Rayleigh PDF; adding a carrier A &gt; 0 shifts the peak toward A (Rician PDF).
              </p>
            </div>
          </div>
        )}

        {/* Section B: System Comparison */}
        {section === 'comparison' && (
          <div className="space-y-4">
            <div className="rounded-xl bg-surface border border-borderline p-3.5 shadow-lg shadow-black/25 space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                  Post-Detection (SNR)ₒ vs Pre-Detection (SNR)ᵢ
                </h3>
                <span className="text-[11px] font-mono text-slate-400">
                  Solid = Measured · Dashed = Theory · ◆ = Threshold
                </span>
              </div>
              {sweepData ? (
                <PlotlyChart
                  data={sweepTraces}
                  layout={{
                    xaxis: { title: { text: 'Input (SNR)ᵢ (dB)' }, gridcolor: '#1e293b' },
                    yaxis: { title: { text: 'Output (SNR)ₒ (dB)' }, gridcolor: '#1e293b' },
                    legend: { orientation: 'h', y: -0.22 },
                    margin: { l: 54, r: 18, t: 16, b: 80 },
                  }}
                  className="w-full h-[340px]"
                />
              ) : (
                <div className="h-[260px] flex items-center justify-center text-xs text-slate-400 border border-dashed border-borderline rounded-lg">
                  Press "Run sweep" on the left to compute (SNR)ₒ vs (SNR)ᵢ from 0 to 40 dB.
                </div>
              )}
            </div>

            {sweepData && (
              <div className="rounded-xl bg-surface border border-borderline p-3.5 shadow-lg shadow-black/25 overflow-x-auto">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200 mb-2.5">
                  Figure of Merit & Normalized Bandwidth Tradeoff
                </h3>
                <table className="w-full text-left font-mono text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-borderline text-[11px] text-slate-400">
                      <th className="py-1.5 pr-3">Scheme</th>
                      <th className="py-1.5 pr-3">FoM Measured (dB)</th>
                      <th className="py-1.5 pr-3">FoM Theory (dB)</th>
                      <th className="py-1.5 pr-3">Threshold (SNR)ᵢ</th>
                      <th className="py-1.5 pr-3">Bₙ (Carson)</th>
                      <th className="py-1.5">Bₙ (Lecture table)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sweepData.map((entry, idx) => {
                      const last = entry.result.points[entry.result.points.length - 1];
                      const measFom = last ? last.snrOutDb - last.snrInDb : 0;
                      const bonusDb = entry.result.scheme === 'FM' && addDeemphasis ? deemph.db : 0;
                      const theoFom = last
                        ? last.theoreticalSnrOutDb - last.snrInDb + bonusDb
                        : 0;
                      const isLinear = LINEAR_SCHEMES.includes(entry.result.scheme);
                      const lecBn = lectureBn(entry.result.scheme, entry.result.label);
                      return (
                        <tr
                          key={entry.result.label}
                          className="border-b border-borderline/40 text-slate-200"
                        >
                          <td className="py-1.5 pr-3 font-semibold" style={{ color: SWEEP_COLORS[idx % SWEEP_COLORS.length] }}>
                            {entry.result.label}
                          </td>
                          <td className="py-1.5 pr-3">{measFom.toFixed(2)} dB</td>
                          <td className="py-1.5 pr-3">{theoFom.toFixed(2)} dB</td>
                          <td className="py-1.5 pr-3">
                            {isLinear
                              ? '— (linear)'
                              : entry.result.thresholdSnrInDb !== null
                                ? `${entry.result.thresholdSnrInDb} dB`
                                : 'None'}
                          </td>
                          <td className="py-1.5 pr-3">{entry.normalizedBandwidth.toFixed(2)}</td>
                          <td className="py-1.5">{lecBn !== null ? lecBn.toFixed(2) : '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <p className="mt-2 text-[11px] text-slate-400 leading-relaxed">
                  Bₙ (Carson) = 2(β+1)fm / W. Bₙ (Lecture table) counts spectral lines with |Jₙ(β)| &gt; 1%
                  (fm = W), giving 8 for β = 2 and 16 for β = 5.
                </p>
              </div>
            )}

            <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/35 px-4 py-3 text-xs font-semibold text-emerald-200 text-center">
              FM buys noise immunity with bandwidth
            </div>
          </div>
        )}

        {/* Section C: Listen */}
        {section === 'listen' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <MetricCard
                label="Measured (SNR)ₒ"
                measured={chainData ? `${chainData.snrOutDb.toFixed(2)} dB` : '—'}
                theory={chainData ? `(SNR)ᵢ = ${chainData.snrInMeasuredDb.toFixed(2)} dB` : undefined}
                accent="cyan"
              />
              <MetricCard
                label="Figure of Merit"
                measured={chainData ? `${chainData.figureOfMeritDb.toFixed(2)} dB` : '—'}
                theory={
                  chainData
                    ? `Theory: ${chainData.theoreticalFigureOfMeritDb.toFixed(2)} dB`
                    : undefined
                }
                accent="emerald"
              />
              <MetricCard
                label="Normalized BW Bₙ"
                measured={chainData ? chainData.normalizedBandwidth.toFixed(2) : '—'}
                theory={
                  chainData
                    ? `B_T = ${(chainData.transmissionBandwidthHz / 1000).toFixed(1)} kHz`
                    : undefined
                }
                accent="amber"
              />
            </div>

            {dspData && dspData.kind === 'noiseChain' && (
              <TimePlot
                title="Waveform Comparison: Original x(t) vs Noisy-Recovered y(t)"
                timeSeries={dspData.timeSeries}
                mode="demodulation"
                showEnvelope={false}
                windowMs={timeWindowMs}
                onWindowMsChange={onTimeWindowMsChange}
                minWindowMs={SIMULATION_CONFIG.UI.TIME_WINDOW_MIN_MS}
                maxWindowMs={SIMULATION_CONFIG.UI.TIME_WINDOW_MAX_MS}
              />
            )}
          </div>
        )}
      </section>

      {/* Right Theory Panel */}
      <section className="lg:col-span-3">
        <TheoryPanel content={NOISE_THEORY} />
      </section>
    </div>
  );
};