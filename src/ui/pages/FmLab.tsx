import React, { useMemo, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { SIMULATION_CONFIG } from '../../config/simulationConfig';
import type {
  AngleDemodParams,
  AngleDemodType,
  AngleModParams,
  AngleScheme,
  Signal,
  SpectralLineMarker,
  TestMessageId,
} from '../../dsp/types';
import { ANGLE_THEORY } from '../../theory/angleTheory';
import type { DspWorkerResponse } from '../../workers/dspWorker';
import { AudioControlBar } from '../components/AudioControlBar';
import { BlockDiagram } from '../components/BlockDiagram';
import { MetricCard } from '../components/MetricCard';
import { ParamSlider } from '../components/ParamSlider';
import { SpectrumPlot } from '../components/SpectrumPlot';
import { TheoryPanel } from '../components/TheoryPanel';
import { TimePlot } from '../components/TimePlot';

interface FmLabProps {
  sourceId: TestMessageId;
  onSelectSource: (id: Exclude<TestMessageId, 'custom'>) => void;
  singleToneFreqHz: number;
  onSingleToneFreqChange: (hz: number) => void;
  customLabel?: string;
  onCustomSignalLoaded: (sig: Signal) => void;
  angleModParams: AngleModParams;
  onAngleModParamsChange: (next: AngleModParams) => void;
  angleDemodParams: AngleDemodParams;
  onAngleDemodParamsChange: (next: AngleDemodParams) => void;
  timeWindowMs: number;
  onTimeWindowMsChange: (ms: number) => void;
  spectrumTwoSided: boolean;
  onSpectrumTwoSidedChange: (val: boolean) => void;
  dspData: DspWorkerResponse | null;
}

// Plot-only edge trim: fraction of the clip removed from EACH edge.
// 5% is enough to hide the discriminator start-up spike without cropping
// the visible waveform. (Metrics are computed in the DSP and are unaffected.)
const PLOT_EDGE_TRIM_FRACTION = 0.05;

export const FmLab: React.FC<FmLabProps> = ({
  sourceId,
  onSelectSource,
  singleToneFreqHz,
  onSingleToneFreqChange,
  customLabel,
  onCustomSignalLoaded,
  angleModParams,
  onAngleModParamsChange,
  angleDemodParams,
  onAngleDemodParamsChange,
  timeWindowMs,
  onTimeWindowMsChange,
  spectrumTwoSided,
  onSpectrumTwoSidedChange,
  dspData,
}) => {
  const [useDb, setUseDb] = useState(false);

  const isFm = angleModParams.scheme === 'FM';
  const metrics = dspData?.angleModMetrics;
  const demodMetrics = dspData?.angleDemodMetrics;

  const updateModParam = <K extends keyof AngleModParams>(
    key: K,
    value: AngleModParams[K],
  ) => {
    onAngleModParamsChange({ ...angleModParams, [key]: value });
  };

  const applyQuickBeta = (targetBeta: number) => {
    if (sourceId !== 'single-tone') {
      onSelectSource('single-tone');
    }
    if (isFm) {
      updateModParam('freqDeviationHz', Math.round(targetBeta * singleToneFreqHz));
    } else {
      updateModParam('phaseDeviationRad', targetBeta);
    }
  };

  const besselMarkers = useMemo<SpectralLineMarker[] | undefined>(() => {
    if (!metrics?.besselLines) return undefined;
    return metrics.besselLines.map((line) => ({
      label: line.n === 0 ? 'J0 (fc)' : `J${line.n > 0 ? `+${line.n}` : line.n}`,
      freqHz: line.freqHz,
      theoreticalAmp: line.theoreticalAmp,
      measuredAmp: line.measuredAmp,
    }));
  }, [metrics?.besselLines]);

  const demodTimeSeries = useMemo(() => {
    const ts = dspData?.timeSeries;
    if (!ts) return undefined;

    // Use the shortest array so every trace shares one index range.
    const lens = [ts.timeMs.length, ts.message.length];
    if (ts.recovered) lens.push(ts.recovered.length);
    const len = Math.min(...lens);

    const trim = Math.min(
      SIMULATION_CONFIG.ANGLE.DEMOD_EDGE_TRIM_SAMPLES,
      Math.floor(len * PLOT_EDGE_TRIM_FRACTION),
    );

    if (trim <= 0 || len <= 2 * trim) {
      return {
        ...ts,
        timeMs: ts.timeMs.slice(0, len),
        message: ts.message.slice(0, len),
        recovered: ts.recovered?.slice(0, len),
      };
    }

    const a = trim;
    const b = len - trim;
    return {
      ...ts,
      timeMs: ts.timeMs.slice(a, b),
      message: ts.message.slice(a, b),
      recovered: ts.recovered?.slice(a, b),
    };
  }, [dspData?.timeSeries]);

  const nearNyquist =
    metrics !== undefined &&
    angleModParams.carrierFreqHz + metrics.carsonBandwidthHz / 2 >
      SIMULATION_CONFIG.NYQUIST_HZ * SIMULATION_CONFIG.NYQUIST_WARNING_RATIO;

  const belowZero = metrics !== undefined && !metrics.spectrumFitsBelowZero;
  const isNarrowband =
    metrics !== undefined &&
    metrics.beta < SIMULATION_CONFIG.ANGLE.NBFM_BETA_THRESHOLD;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
      {/* Left Control Rail */}
      <section className="lg:col-span-3 rounded-xl bg-surface border border-borderline p-4 space-y-5 shadow-lg shadow-black/25">
        {/* FM / PM Toggle */}
        <div className="space-y-2.5">
          <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400 block">
            Angle Modulation Scheme
          </span>
          <div className="grid grid-cols-2 gap-1.5">
            {(['FM', 'PM'] as AngleScheme[]).map((scheme) => (
              <button
                key={scheme}
                type="button"
                onClick={() => updateModParam('scheme', scheme)}
                className={`px-3 py-2 rounded-lg text-xs font-semibold border transition ${
                  angleModParams.scheme === scheme
                    ? 'bg-amber-500/15 border-amber-400/60 text-amber-200 shadow-sm'
                    : 'bg-canvas border-borderline text-slate-300 hover:border-slate-500'
                }`}
              >
                {scheme === 'FM' ? 'FM (Frequency)' : 'PM (Phase)'}
              </button>
            ))}
          </div>
        </div>

        {/* Modulator Parameters */}
        <div className="pt-3 border-t border-borderline space-y-4">
          <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400 block">
            Modulator Parameters
          </span>

          <ParamSlider
            label="Carrier Frequency fc"
            value={angleModParams.carrierFreqHz / 1000}
            min={SIMULATION_CONFIG.CARRIER_FREQ.MIN_HZ / 1000}
            max={SIMULATION_CONFIG.CARRIER_FREQ.MAX_HZ / 1000}
            step={SIMULATION_CONFIG.CARRIER_FREQ.STEP_HZ / 1000}
            unit="kHz"
            precision={2}
            accent="amber"
            onChange={(v) => updateModParam('carrierFreqHz', Math.round(v * 1000))}
          />

          <ParamSlider
            label="Message Bandwidth W"
            value={angleModParams.bandwidthHz / 1000}
            min={SIMULATION_CONFIG.MESSAGE_BW.MIN_HZ / 1000}
            max={SIMULATION_CONFIG.MESSAGE_BW.MAX_HZ / 1000}
            step={SIMULATION_CONFIG.MESSAGE_BW.STEP_HZ / 1000}
            unit="kHz"
            precision={1}
            accent="cyan"
            onChange={(v) => updateModParam('bandwidthHz', Math.round(v * 1000))}
          />

          <ParamSlider
            label="Carrier Amplitude Ac"
            value={angleModParams.carrierAmp}
            min={SIMULATION_CONFIG.CARRIER_AMP.MIN_V}
            max={SIMULATION_CONFIG.CARRIER_AMP.MAX_V}
            step={SIMULATION_CONFIG.CARRIER_AMP.STEP_V}
            unit="V"
            precision={1}
            accent="amber"
            onChange={(v) => updateModParam('carrierAmp', v)}
          />

          {isFm ? (
            <ParamSlider
              label="Freq. Deviation Δf"
              value={angleModParams.freqDeviationHz / 1000}
              min={0.25}
              max={15}
              step={0.05}
              unit="kHz"
              precision={2}
              accent="emerald"
              onChange={(v) => updateModParam('freqDeviationHz', Math.round(v * 1000))}
            />
          ) : (
            <ParamSlider
              label="Phase Deviation Δφ"
              value={angleModParams.phaseDeviationRad}
              min={0.1}
              max={10}
              step={0.05}
              unit="rad"
              precision={2}
              accent="emerald"
              onChange={(v) => updateModParam('phaseDeviationRad', v)}
            />
          )}

          {sourceId === 'single-tone' && (
            <ParamSlider
              label="Single-Tone fm"
              value={singleToneFreqHz / 1000}
              min={SIMULATION_CONFIG.TEST_SIGNALS.SINGLE_TONE_MIN_HZ / 1000}
              max={SIMULATION_CONFIG.TEST_SIGNALS.SINGLE_TONE_MAX_HZ / 1000}
              step={SIMULATION_CONFIG.TEST_SIGNALS.SINGLE_TONE_STEP_HZ / 1000}
              unit="kHz"
              precision={2}
              accent="cyan"
              onChange={(v) => onSingleToneFreqChange(Math.round(v * 1000))}
            />
          )}

          {/* Quick Presets */}
          <div className="grid grid-cols-2 gap-1.5 pt-1">
            <button
              type="button"
              onClick={() => applyQuickBeta(2.405)}
              className="px-2.5 py-1.5 rounded-lg text-[11px] font-mono font-medium bg-canvas border border-borderline text-cyan-300 hover:border-cyan-400/60 transition"
            >
              Carrier null (β=2.405)
            </button>
            <button
              type="button"
              onClick={() => applyQuickBeta(5)}
              className="px-2.5 py-1.5 rounded-lg text-[11px] font-mono font-medium bg-canvas border border-borderline text-amber-300 hover:border-amber-400/60 transition"
            >
              β = 5
            </button>
          </div>
        </div>

        {/* Demodulator Select */}
        <div className="pt-3 border-t border-borderline space-y-2">
          <label
            htmlFor="angle-detector-select"
            className="text-[11px] font-mono uppercase tracking-wider text-slate-400 block"
          >
            FM / PM Detector
          </label>
          <select
            id="angle-detector-select"
            value={angleDemodParams.detector}
            onChange={(e) =>
              onAngleDemodParamsChange({
                ...angleDemodParams,
                detector: e.target.value as AngleDemodType,
              })
            }
            className="w-full rounded-lg bg-canvas border border-borderline px-2.5 py-2 text-xs text-slate-200 focus:outline-none focus:border-cyan-400"
          >
            <option value="discriminator-ideal">Ideal Discriminator (dφ/dt)</option>
            <option value="slope-envelope">Slope Detector + Envelope</option>
          </select>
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
            showRecoveredButton
          />
        </div>
      </section>

      {/* Center Plots & Telemetry */}
      <section className="lg:col-span-6 space-y-4">
        <BlockDiagram
          mode="modulation"
          scheme={angleModParams.scheme}
          detector={angleDemodParams.detector}
          bandwidthHz={angleModParams.bandwidthHz}
          carrierFreqHz={angleModParams.carrierFreqHz}
          modIndex={metrics?.beta ?? 0}
          vestigeHz={0}
          includePilot={false}
          pilotRatio={0}
        />

        {/* Spectral Fit Warnings */}
        {(belowZero || nearNyquist) && (
          <div className="rounded-xl bg-amber-500/10 border border-amber-500/40 px-4 py-2.5 flex items-center gap-3 text-xs text-amber-200">
            <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" />
            <div className="space-y-0.5">
              {belowZero && (
                <div>
                  <strong className="font-semibold text-amber-300">
                    Spectrum folds below DC (fc − Carson/2 &lt; 0):
                  </strong>{' '}
                  Increase fc or reduce deviation so sidebands do not alias across 0 Hz.
                </div>
              )}
              {nearNyquist && (
                <div>
                  <strong className="font-semibold text-amber-300">
                    Near Nyquist Limit (fc + Carson/2 &gt; 90% of fs/2):
                  </strong>{' '}
                  Upper Bessel sidebands approach 48 kHz Nyquist.
                </div>
              )}
            </div>
          </div>
        )}

        {/* Primary Angle Telemetry Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <MetricCard
            label="Modulation Index β"
            measured={metrics ? metrics.beta.toFixed(3) : '—'}
            theory={isFm ? 'Δf / fm' : 'Δφ (rad)'}
            accent={isNarrowband ? 'cyan' : 'amber'}
            status={
              metrics
                ? {
                    text: isNarrowband ? 'NARROWBAND' : 'WIDEBAND',
                    tone: isNarrowband ? 'ok' : 'warn',
                  }
                : undefined
            }
          />
          <MetricCard
            label="Deviation Ratio D"
            measured={metrics ? metrics.deviationRatio.toFixed(3) : '—'}
            theory={isFm ? 'Δf / W' : '0 (PM)'}
            accent="cyan"
          />
          <MetricCard
            label="Carson Bandwidth"
            measured={
              metrics ? `${(metrics.carsonBandwidthHz / 1000).toFixed(2)} kHz` : '—'
            }
            theory={sourceId === 'single-tone' ? '2(β+1)fm' : '2(Δf+W)'}
            accent="amber"
          />
          <MetricCard
            label="Measured BW (98%)"
            measured={
              metrics ? `${(metrics.measuredBandwidthHz / 1000).toFixed(2)} kHz` : '—'
            }
            theory={
              metrics
                ? `Pt = ${metrics.totalPower.toFixed(3)} W`
                : undefined
            }
            accent="amber"
          />
          <MetricCard
            label="Normalized BW Bn"
            measured={metrics ? metrics.normalizedBandwidth.toFixed(2) : '—'}
            theory="Carson / W"
            accent="emerald"
          />
          <MetricCard
            label="99% Power Harmonics"
            measured={metrics ? `K = ${metrics.harmonicsFor99}` : '—'}
            theory={
              metrics ? `±${metrics.harmonicsFor99} sidebands` : undefined
            }
            accent="cyan"
          />
        </div>

        {/* Bandwidth Tradeoff Strip + NBFM Error Card */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2 rounded-xl bg-surface border border-borderline px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 shadow-md shadow-black/20">
            <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
              Bandwidth Tradeoff (Bn = B / W)
            </span>
            <div className="flex items-center gap-3 text-xs font-mono">
              <span className="text-slate-300">
                SSB: <strong className="text-cyan-300">1.00</strong>
              </span>
              <span className="text-slate-300">
                AM / DSB-SC: <strong className="text-cyan-300">2.00</strong>
              </span>
              <span className="text-slate-300">
                This {angleModParams.scheme}:{' '}
                <strong className="text-amber-300">
                  {metrics ? metrics.normalizedBandwidth.toFixed(2) : '—'}
                </strong>
              </span>
            </div>
          </div>

          <MetricCard
            label="NBFM Approx. NMSE"
            measured={
              metrics
                ? metrics.beta > SIMULATION_CONFIG.ANGLE.NBFM_BETA_THRESHOLD
                  ? 'N/A (beta > 0.5)'
                  : metrics.nbfmApproxNmse.toExponential(2)
                : '—'
            }
            theory="Small-angle linear error"
            accent={
              !metrics || metrics.beta > SIMULATION_CONFIG.ANGLE.NBFM_BETA_THRESHOLD
                ? 'amber'
                : metrics.nbfmApproxNmse < 0.05
                  ? 'emerald'
                  : 'rose'
            }
          />
        </div>

        {/* Time Plot: Message, FM Signal & Instantaneous Frequency */}
        {dspData && (
          <TimePlot
            title="Time-Domain Waveform & Instantaneous Frequency fi(t)"
            timeSeries={dspData.timeSeries}
            mode="modulation"
            showEnvelope
            showInstantaneousFreq
            windowMs={timeWindowMs}
            onWindowMsChange={onTimeWindowMsChange}
            minWindowMs={SIMULATION_CONFIG.UI.TIME_WINDOW_MIN_MS}
            maxWindowMs={SIMULATION_CONFIG.UI.TIME_WINDOW_MAX_MS}
          />
        )}

        {/* Spectrum Plot with Carson Shaded Region & Bessel Markers */}
        {dspData && (
          <SpectrumPlot
            title="Angle-Modulated Spectrum (Carson Bandwidth Shaded)"
            messageSpectrum={dspData.messageSpectrum}
            modulatedSpectrum={dspData.modulatedSpectrum}
            carrierFreqHz={angleModParams.carrierFreqHz}
            bandwidthHz={
              (metrics?.carsonBandwidthHz ?? 2 * angleModParams.bandwidthHz) / 2
            }
            twoSided={spectrumTwoSided}
            onTwoSidedChange={onSpectrumTwoSidedChange}
            useDb={useDb}
            onUseDbChange={setUseDb}
            markers={besselMarkers}
          />
        )}

        {/* Bessel Lines Expected vs Measured Table (Single-Tone) */}
        {metrics?.besselLines && sourceId === 'single-tone' && (
          <div className="rounded-xl bg-surface border border-borderline p-3.5 shadow-lg shadow-black/25">
            <div className="flex items-center justify-between mb-2.5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                Bessel Spectral Lines: Expected vs Measured (n = −6..6)
              </h3>
              <span className="text-[11px] font-mono text-cyan-300">
                β = {metrics.beta.toFixed(3)} · fm = {singleToneFreqHz} Hz
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left font-mono text-xs border-collapse">
                <thead>
                  <tr className="border-b border-borderline text-[11px] text-slate-400">
                    <th className="py-1.5 pr-3">n</th>
                    <th className="py-1.5 pr-3">Freq (kHz)</th>
                    <th className="py-1.5 pr-3">Theory |Ac·Jn(β)| (V)</th>
                    <th className="py-1.5 pr-3">Measured (V)</th>
                    <th className="py-1.5 pr-3">Abs err (V)</th>
                    <th className="py-1.5">Error (%)</th>
                  </tr>
                </thead>
                <tbody>
                  {metrics.besselLines.map((line) => {
                    const absErr = Math.abs(
                      line.measuredAmp - line.theoreticalAmp,
                    );
                    const pctErr =
                      line.theoreticalAmp >= 0.05 * angleModParams.carrierAmp
                        ? `${((absErr / line.theoreticalAmp) * 100).toFixed(1)}%`
                        : '—';
                    return (
                      <tr
                        key={line.n}
                        className="border-b border-borderline/40 text-slate-200"
                      >
                        <td className="py-1 pr-3 text-amber-300">{line.n}</td>
                        <td className="py-1 pr-3">
                          {(line.freqHz / 1000).toFixed(2)}
                        </td>
                        <td className="py-1 pr-3">
                          {line.theoreticalAmp.toFixed(4)}
                        </td>
                        <td className="py-1 pr-3">
                          {line.measuredAmp.toFixed(4)}
                        </td>
                        <td className="py-1 pr-3">{absErr.toFixed(4)}</td>
                        <td className="py-1 text-slate-400">{pctErr}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Demodulation: Recovered vs Original + Correlation / NMSE */}
        <div className="grid grid-cols-2 gap-3">
          <MetricCard
            label="Recovered Correlation ρ"
            measured={demodMetrics ? demodMetrics.correlation.toFixed(4) : '—'}
            theory="Ideal = 1.0000"
            accent="emerald"
          />
          <MetricCard
            label="Demodulation NMSE"
            measured={demodMetrics ? demodMetrics.nmse.toExponential(2) : '—'}
            theory="Ideal = 0"
            accent={demodMetrics && demodMetrics.nmse < 0.05 ? 'emerald' : 'amber'}
          />
        </div>

        {demodTimeSeries && (
          <TimePlot
            title="Demodulated Output: Original x(t) vs Recovered y(t)"
            timeSeries={demodTimeSeries}
            mode="demodulation"
            showEnvelope={false}
            windowMs={timeWindowMs}
            onWindowMsChange={onTimeWindowMsChange}
            minWindowMs={SIMULATION_CONFIG.UI.TIME_WINDOW_MIN_MS}
            maxWindowMs={SIMULATION_CONFIG.UI.TIME_WINDOW_MAX_MS}
          />
        )}
      </section>

      {/* Right Theory Panel */}
      <section className="lg:col-span-3">
        <TheoryPanel content={ANGLE_THEORY[angleModParams.scheme]} />
      </section>
    </div>
  );
};