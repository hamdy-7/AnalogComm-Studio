import React, { useMemo, useState } from 'react';
import type { Data, Layout } from 'plotly.js';
import { AlertTriangle, CheckCircle2, RadioTower } from 'lucide-react';
import { SIMULATION_CONFIG } from '../../config/simulationConfig';
import type {
  DemodulationParams,
  DemodulatorType,
  MatrixCellResult,
  ModulationParams,
  Phase1ModulationScheme,
  Signal,
  TestMessageId,
} from '../../dsp/types';
import { DEMODULATION_THEORY } from '../../theory/demodulationTheory';
import type { DspWorkerResponse } from '../../workers/dspWorker';
import { AudioControlBar } from '../components/AudioControlBar';
import { BlockDiagram } from '../components/BlockDiagram';
import { CompatibilityMatrix } from '../components/CompatibilityMatrix';
import { MetricCard } from '../components/MetricCard';
import { ParamSlider } from '../components/ParamSlider';
import { PlotlyChart } from '../components/PlotlyChart';
import { SpectrumPlot } from '../components/SpectrumPlot';
import { TheoryPanel } from '../components/TheoryPanel';
import { TimePlot } from '../components/TimePlot';

interface DemodulationLabProps {
  sourceId: TestMessageId;
  onSelectSource: (id: Exclude<TestMessageId, 'custom'>) => void;
  singleToneFreqHz: number;
  onSingleToneFreqChange: (hz: number) => void;
  customLabel?: string;
  onCustomSignalLoaded: (sig: Signal) => void;
  modParams: ModulationParams;
  onModParamsChange: (next: ModulationParams) => void;
  demodParams: DemodulationParams;
  onDemodParamsChange: (next: DemodulationParams) => void;
  timeWindowMs: number;
  onTimeWindowMsChange: (ms: number) => void;
  spectrumTwoSided: boolean;
  onSpectrumTwoSidedChange: (val: boolean) => void;
  dspData: DspWorkerResponse | null;
}

export const DemodulationLab: React.FC<DemodulationLabProps> = ({
  sourceId,
  onSelectSource,
  singleToneFreqHz,
  onSingleToneFreqChange,
  customLabel,
  onCustomSignalLoaded,
  modParams,
  onModParamsChange,
  demodParams,
  onDemodParamsChange,
  timeWindowMs,
  onTimeWindowMsChange,
  spectrumTwoSided,
  onSpectrumTwoSidedChange,
  dspData,
}) => {
  const [useDb, setUseDb] = useState(false);
  const [showSsbComponents, setShowSsbComponents] = useState(true);

  const isAm = modParams.scheme === 'AM';
  const isSsb = modParams.scheme === 'SSB-USB' || modParams.scheme === 'SSB-LSB';
  const isCoherent = demodParams.detector === 'coherent';
  const isDiodeRc = demodParams.detector === 'envelope-diode-rc';
  const isPilot = demodParams.detector === 'pilot-coherent';
  const isOvermodulated =
    isAm && modParams.modIndex > SIMULATION_CONFIG.MOD_INDEX.OVERMOD_THRESHOLD;

  // RC envelope detector valid band (ms) for AM with m <= 1:
  //   rcMin = MIN_CARRIER_PERIOD_FACTOR / fc
  //   rcMax = sqrt(1 - m^2) / (2 * pi * fm * m)
  const rcBand = useMemo(() => {
    if (!isAm || isOvermodulated) return null;
    const fc = modParams.carrierFreqHz;
    const fm =
      sourceId === 'single-tone' ? singleToneFreqHz : modParams.bandwidthHz;
    const m = modParams.modIndex;
    if (fc <= 0 || fm <= 0 || m <= 0) return null;

    const msPerSec = 1000;
    const rcMinMs =
      (SIMULATION_CONFIG.DIODE_RC.MIN_CARRIER_PERIOD_FACTOR * msPerSec) / fc;
    const rcMaxMs =
      (msPerSec * Math.sqrt(Math.max(0, 1 - m * m))) / (2 * Math.PI * fm * m);
    const hasValidBand = rcMinMs < rcMaxMs;
    const optimalMs = hasValidBand
      ? Math.min(
          SIMULATION_CONFIG.DIODE_RC.MAX_MS,
          Math.max(SIMULATION_CONFIG.DIODE_RC.MIN_MS, Math.sqrt(rcMinMs * rcMaxMs)),
        )
      : null;

    return { rcMinMs, rcMaxMs, hasValidBand, optimalMs };
  }, [
    isAm,
    isOvermodulated,
    modParams.carrierFreqHz,
    modParams.bandwidthHz,
    modParams.modIndex,
    sourceId,
    singleToneFreqHz,
  ]);

  const rcTooSmall =
    rcBand !== null && demodParams.rcTimeConstantMs < rcBand.rcMinMs;
  const rcTooLarge =
    rcBand !== null && demodParams.rcTimeConstantMs > rcBand.rcMaxMs;
  const rcOutOfBand = rcTooSmall || rcTooLarge;

  const missingPilot =
    isPilot && !isAm && (!modParams.includePilot || modParams.pilotRatio <= 0);

  const updateDemod = <K extends keyof DemodulationParams>(
    key: K,
    val: DemodulationParams[K],
  ) => {
    onDemodParamsChange({ ...demodParams, [key]: val });
  };

  const handleMatrixSelect = (
    signalId: MatrixCellResult['signalId'],
    detector: DemodulatorType,
  ) => {
    let scheme: Phase1ModulationScheme = 'AM';
    let includePilot = false;
    if (signalId === 'DSB-SC') {
      scheme = 'DSB-SC';
    } else if (signalId === 'DSB+PC') {
      scheme = 'DSB-SC';
      includePilot = true;
    } else if (signalId === 'USSB') {
      scheme = 'SSB-USB';
    } else if (signalId === 'LSSB+PC') {
      scheme = 'SSB-LSB';
      includePilot = true;
    } else if (signalId === 'VSB') {
      scheme = 'VSB';
    }

    onModParamsChange({
      ...modParams,
      scheme,
      includePilot,
      pilotRatio: includePilot
        ? Math.max(modParams.pilotRatio, SIMULATION_CONFIG.PILOT_RATIO.DEFAULT)
        : modParams.pilotRatio,
    });
    updateDemod('detector', detector);
  };

  const phaseSweepTraces = useMemo<Data[]>(() => {
    const curve = dspData?.demodMetrics?.phaseCurve;
    if (!curve || curve.length === 0) return [];
    const phiArr = curve.map((p) => p.phiDeg);
    const theoArr = curve.map((p) => p.theoreticalAmp);
    const measArr = curve.map((p) => p.measuredAmp);
    const curPhi = demodParams.phaseErrorDeg;
    const curTheo =
      0.5 *
      modParams.carrierAmp *
      (isAm ? modParams.modIndex : 1) *
      Math.cos((curPhi * Math.PI) / 180);

    return [
      {
        x: phiArr,
        y: theoArr,
        type: 'scatter',
        mode: 'lines',
        name: 'Theoretical 0.5·Ac·cos(φ)',
        line: { color: '#22D3EE', width: 2.0, dash: 'dash' },
      },
      {
        x: phiArr,
        y: measArr,
        type: 'scatter',
        mode: 'lines+markers',
        name: 'Measured DSP Output Gain',
        line: { color: '#10B981', width: 2.0 },
        marker: { size: 4, color: '#10B981' },
      },
      {
        x: [curPhi],
        y: [curTheo],
        type: 'scatter',
        mode: 'markers',
        name: `Operating Point (${curPhi}°)`,
        marker: { size: 10, color: '#F59E0B', line: { color: '#090D16', width: 2 } },
      },
    ];
  }, [
    dspData?.demodMetrics?.phaseCurve,
    demodParams.phaseErrorDeg,
    modParams.carrierAmp,
    modParams.modIndex,
    isAm,
  ]);

  const phaseSweepLayout = useMemo<Partial<Layout>>(
    () => ({
      xaxis: {
        title: { text: 'LO Phase Error φ (degrees)', font: { size: 11, color: '#94a3b8' } },
        gridcolor: '#182338',
        zerolinecolor: '#293855',
        range: [0, 180],
        dtick: 30,
      },
      yaxis: {
        title: { text: 'Signed Amplitude Ratio', font: { size: 11, color: '#94a3b8' } },
        gridcolor: '#182338',
        zerolinecolor: '#293855',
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

  const dm = dspData?.demodMetrics;
  const corr = dm?.correlation ?? 0;
  const nmse = dm?.nmse ?? 1;
  const qualityStatus =
    corr >= 0.94 && nmse <= 0.15
      ? { text: 'CLEAN', tone: 'ok' as const }
      : corr >= 0.72
        ? { text: 'DISTORTED', tone: 'warn' as const }
        : { text: 'FAILED', tone: 'danger' as const };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
      {/* Left Control Rail */}
      <section className="lg:col-span-3 rounded-xl bg-surface border border-borderline p-4 space-y-5 shadow-lg shadow-black/25">
        {/* Input Signal Scheme (from Module 1) */}
        <div className="space-y-2">
          <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400 block">
            Transmitted Signal Input
          </span>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                { id: 'AM', label: 'AM' },
                { id: 'DSB-SC', label: 'DSB-SC' },
                { id: 'SSB-USB', label: 'USB' },
                { id: 'SSB-LSB', label: 'LSB' },
                { id: 'VSB', label: 'VSB' },
              ] as { id: Phase1ModulationScheme; label: string }[]
            ).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => onModParamsChange({ ...modParams, scheme: s.id })}
                className={`px-2 py-1.5 rounded-lg text-[11px] font-semibold border transition ${
                  modParams.scheme === s.id
                    ? 'bg-amber-500/15 border-amber-400/60 text-amber-200'
                    : 'bg-canvas border-borderline text-slate-300 hover:border-slate-500'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>

          {isAm ? (
            <ParamSlider
              label="AM Modulation Index m"
              value={modParams.modIndex}
              min={SIMULATION_CONFIG.MOD_INDEX.MIN}
              max={SIMULATION_CONFIG.MOD_INDEX.MAX}
              step={SIMULATION_CONFIG.MOD_INDEX.STEP}
              precision={2}
              accent={isOvermodulated ? 'rose' : 'amber'}
              badge={
                isOvermodulated
                  ? { text: 'OVERMODULATED', tone: 'danger' }
                  : undefined
              }
              onChange={(v) => onModParamsChange({ ...modParams, modIndex: v })}
            />
          ) : (
            <div className="rounded-lg bg-canvas/70 border border-borderline p-2.5 space-y-2">
              <label className="flex items-center justify-between cursor-pointer">
                <span className="text-xs font-medium text-slate-300">
                  Include Pilot Carrier (+PC)
                </span>
                <input
                  type="checkbox"
                  checked={modParams.includePilot}
                  onChange={(e) =>
                    onModParamsChange({ ...modParams, includePilot: e.target.checked })
                  }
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
                  onChange={(v) =>
                    onModParamsChange({ ...modParams, pilotRatio: v })
                  }
                />
              )}
            </div>
          )}
        </div>

        {/* Detector Selector */}
        <div className="pt-3 border-t border-borderline space-y-2.5">
          <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400 block">
            Demodulator Stage
          </span>
          <div className="grid grid-cols-1 gap-1.5">
            {(
              [
                {
                  id: 'envelope-ideal',
                  label: 'Envelope Detector (a): Ideal |z(t)|',
                },
                {
                  id: 'envelope-diode-rc',
                  label: 'Envelope Detector (b): Diode + RC',
                },
                {
                  id: 'coherent',
                  label: 'Synchronous (Coherent) Product',
                },
                {
                  id: 'pilot-coherent',
                  label: 'Pilot-Carrier Recovery (BPF / PLL)',
                },
              ] as { id: DemodulatorType; label: string }[]
            ).map((det) => (
              <button
                key={det.id}
                type="button"
                onClick={() => updateDemod('detector', det.id)}
                className={`px-3 py-2 rounded-lg text-left text-xs font-medium border transition ${
                  demodParams.detector === det.id
                    ? 'bg-emerald-500/15 border-emerald-400/60 text-emerald-200 shadow-sm'
                    : 'bg-canvas border-borderline text-slate-300 hover:border-slate-500'
                }`}
              >
                {det.label}
              </button>
            ))}
          </div>
        </div>

        {/* Detector-Specific Parameters */}
        <div className="pt-3 border-t border-borderline space-y-4">
          <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400 block">
            Detector Tuning
          </span>

          {isDiodeRc && (
            <>
              <div className="space-y-1.5">
                <ParamSlider
                  label="RC Time Constant"
                  value={demodParams.rcTimeConstantMs}
                  min={SIMULATION_CONFIG.DIODE_RC.MIN_MS}
                  max={SIMULATION_CONFIG.DIODE_RC.MAX_MS}
                  step={SIMULATION_CONFIG.DIODE_RC.STEP_MS}
                  unit="ms"
                  precision={2}
                  accent={rcOutOfBand ? 'rose' : 'emerald'}
                  onChange={(v) => updateDemod('rcTimeConstantMs', v)}
                />
                {rcBand && (
                  <p className="text-[11px] font-mono text-slate-400">
                    {rcBand.hasValidBand ? (
                      <>
                        Valid: {rcBand.rcMinMs.toFixed(2)} to{' '}
                        {rcBand.rcMaxMs.toFixed(2)} ms
                      </>
                    ) : (
                      <span className="text-rose-300">
                        No valid RC for these parameters (increase fc or lower fm)
                      </span>
                    )}
                  </p>
                )}
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={rcBand !== null && !rcBand.hasValidBand}
                    onClick={() => {
                      if (rcBand && !rcBand.hasValidBand) return;
                      const nextRc =
                        rcBand?.optimalMs ?? SIMULATION_CONFIG.DIODE_RC.DEFAULT_MS;
                      updateDemod('rcTimeConstantMs', Number(nextRc.toFixed(3)));
                    }}
                    className="px-2 py-1 rounded-md bg-emerald-500/15 border border-emerald-400/40 text-emerald-200 text-[11px] font-medium hover:bg-emerald-500/25 disabled:opacity-40 disabled:cursor-not-allowed transition"
                  >
                    Set optimal RC
                  </button>
                </div>
              </div>
              <div className="flex items-center justify-between text-xs text-slate-300">
                <span>Diode Forward Drop Vd</span>
                <div className="inline-flex rounded-lg bg-canvas p-0.5 border border-borderline text-[11px] font-mono">
                  {[0, 0.7].map((vd) => (
                    <button
                      key={vd}
                      type="button"
                      onClick={() => updateDemod('diodeDropV', vd)}
                      className={`px-2 py-0.5 rounded ${
                        demodParams.diodeDropV === vd
                          ? 'bg-elevated text-emerald-300'
                          : 'text-slate-400'
                      }`}
                    >
                      {vd === 0 ? '0 V' : '0.7 V'}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {isCoherent && (
            <>
              <ParamSlider
                label="LO Phase Error φ"
                value={demodParams.phaseErrorDeg}
                min={SIMULATION_CONFIG.PHASE_ERROR.MIN_DEG}
                max={SIMULATION_CONFIG.PHASE_ERROR.MAX_DEG}
                step={SIMULATION_CONFIG.PHASE_ERROR.STEP_DEG}
                unit="°"
                precision={0}
                accent={demodParams.phaseErrorDeg === 90 ? 'rose' : 'emerald'}
                badge={
                  demodParams.phaseErrorDeg === 90
                    ? { text: '90° QUAD', tone: 'warn' }
                    : undefined
                }
                onChange={(v) => updateDemod('phaseErrorDeg', v)}
              />
              <ParamSlider
                label="LO Frequency Error Δf"
                value={demodParams.freqErrorHz}
                min={SIMULATION_CONFIG.FREQ_ERROR.MIN_HZ}
                max={SIMULATION_CONFIG.FREQ_ERROR.MAX_HZ}
                step={SIMULATION_CONFIG.FREQ_ERROR.STEP_HZ}
                unit="Hz"
                precision={0}
                accent="amber"
                hint="Produces audible beating & shifts recovered spectrum by ±Δf."
                onChange={(v) => updateDemod('freqErrorHz', v)}
              />
              {isSsb && (
                <label className="flex items-center justify-between cursor-pointer">
                  <span className="text-xs text-slate-300">
                    Show Desired &amp; Interference
                  </span>
                  <input
                    type="checkbox"
                    checked={showSsbComponents}
                    onChange={(e) => setShowSsbComponents(e.target.checked)}
                    className="h-4 w-4 accent-rose-400 rounded cursor-pointer"
                  />
                </label>
              )}
            </>
          )}

          {isPilot && (
            <div className="space-y-2">
              <span className="text-xs text-slate-300 block">
                Carrier Extraction Method
              </span>
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-canvas border border-borderline">
                {(
                  [
                    { id: 'bpf', label: 'Narrowband BPF' },
                    { id: 'pll', label: '2nd-Order PLL' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => updateDemod('pilotRecoveryMethod', m.id)}
                    className={`py-1.5 rounded text-[11px] font-mono font-medium transition ${
                      demodParams.pilotRecoveryMethod === m.id
                        ? 'bg-violet-500/20 text-violet-200 border border-violet-500/40'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {demodParams.detector === 'envelope-ideal' && (
            <p className="text-xs text-slate-400 leading-relaxed">
              Ideal envelope detector uses the Hilbert analytic magnitude{' '}
              <span className="font-mono text-slate-200">√(u² + û²)</span> with DC
              removal. Compare against Diode+RC or try m &gt; 1.0 to inspect
              distortion.
            </p>
          )}
        </div>

        {/* Message & Audio Playback */}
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

      {/* Center Plots, Metrics & Matrix */}
      <section className="lg:col-span-6 space-y-4">
        <BlockDiagram
          mode="demodulation"
          scheme={modParams.scheme}
          detector={demodParams.detector}
          bandwidthHz={modParams.bandwidthHz}
          carrierFreqHz={modParams.carrierFreqHz}
          modIndex={modParams.modIndex}
          vestigeHz={modParams.vestigeHz}
          includePilot={modParams.includePilot}
          pilotRatio={modParams.pilotRatio}
          phaseErrorDeg={demodParams.phaseErrorDeg}
          freqErrorHz={demodParams.freqErrorHz}
          rcMs={demodParams.rcTimeConstantMs}
        />

        {/* Contextual Distortion Warnings */}
        {isDiodeRc && isAm && isOvermodulated && (
          <div className="rounded-xl bg-rose-500/10 border border-rose-500/40 px-4 py-2.5 flex items-center gap-3 text-xs text-rose-200">
            <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0" />
            <span>
              <strong>Overmodulation (m &gt; 1):</strong> Envelope inversion occurs at{' '}
              m = {modParams.modIndex.toFixed(2)}. Reduce m &le;{' '}
              {SIMULATION_CONFIG.MOD_INDEX.OVERMOD_THRESHOLD.toFixed(1)} or switch to a
              coherent detector.
            </span>
          </div>
        )}

        {isDiodeRc && !isOvermodulated && rcOutOfBand && rcBand && (
          <div className="rounded-xl bg-amber-500/10 border border-amber-500/40 px-4 py-2.5 flex items-center gap-3 text-xs text-amber-200">
            <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" />
            <div className="space-x-2">
              {rcTooLarge && (
                <span>
                  <strong>Diagonal Clipping:</strong> RC ({demodParams.rcTimeConstantMs.toFixed(2)} ms)
                  exceeds {rcBand.rcMaxMs.toFixed(2)} ms and cannot follow steep envelope falls.
                </span>
              )}
              {rcTooSmall && (
                <span>
                  <strong>Excessive Carrier Ripple:</strong> RC ({demodParams.rcTimeConstantMs.toFixed(2)} ms)
                  is below {rcBand.rcMinMs.toFixed(2)} ms ({SIMULATION_CONFIG.DIODE_RC.MIN_CARRIER_PERIOD_FACTOR}/fc),
                  leaking carrier ripple into the recovered output.
                </span>
              )}
            </div>
          </div>
        )}

        {missingPilot && (
          <div className="rounded-xl bg-violet-500/10 border border-violet-500/40 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-violet-200">
            <div className="flex items-center gap-2">
              <RadioTower className="w-4 h-4 text-violet-300 shrink-0" />
              <span>
                No pilot carrier is present in <strong>{modParams.scheme}</strong>.
                Enable <strong>+PC</strong> to test BPF/PLL carrier recovery.
              </span>
            </div>
            <button
              type="button"
              onClick={() =>
                onModParamsChange({
                  ...modParams,
                  includePilot: true,
                  pilotRatio: Math.max(modParams.pilotRatio, 0.15),
                })
              }
              className="px-2.5 py-1 rounded-lg bg-violet-500/25 border border-violet-400/50 text-violet-100 font-medium hover:bg-violet-500/35 transition"
            >
              Enable Pilot (+PC)
            </button>
          </div>
        )}

        {/* Quantitative Recovery Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <MetricCard
            label="Correlation ρ"
            measured={dm ? dm.correlation.toFixed(4) : '—'}
            theory="1.0000 (Ideal)"
            accent={corr >= 0.94 ? 'emerald' : corr >= 0.72 ? 'amber' : 'rose'}
            status={qualityStatus}
          />
          <MetricCard
            label="Normalized MSE"
            measured={dm ? dm.nmse.toFixed(4) : '—'}
            theory="0.0000 (Exact)"
            accent={nmse <= 0.15 ? 'emerald' : nmse <= 0.5 ? 'amber' : 'rose'}
          />
          <MetricCard
            label="Coherent Gain Factor"
            measured={
              isCoherent
                ? `${(0.5 * modParams.carrierAmp * Math.cos((demodParams.phaseErrorDeg * Math.PI) / 180)).toFixed(3)}`
                : 'Envelope'
            }
            theory={
              isCoherent
                ? `0.5·Ac·cos(${demodParams.phaseErrorDeg}°)`
                : 'Non-coherent'
            }
            accent="cyan"
          />
          <MetricCard
            label="Detector Health"
            measured={qualityStatus.text}
            theory={
              isAm && isOvermodulated
                ? 'AM m > 1 distorted'
                : !isAm && demodParams.detector.startsWith('envelope')
                  ? 'Envelope incompatible'
                  : isCoherent && (demodParams.phaseErrorDeg > 0 || demodParams.freqErrorHz > 0)
                    ? 'Phase / Freq offset'
                    : missingPilot
                      ? 'Pilot required'
                      : 'Matched'
            }
            accent={
              qualityStatus.tone === 'ok'
                ? 'emerald'
                : qualityStatus.tone === 'warn'
                  ? 'amber'
                  : 'rose'
            }
          />
        </div>

        {/* Waveform Comparison Plot */}
        {dspData && (
          <TimePlot
            title="Waveform Comparison: Original x(t) vs Recovered y(t)"
            timeSeries={dspData.timeSeries}
            mode="demodulation"
            showEnvelope={false}
            showDesiredInterference={isCoherent && isSsb && showSsbComponents}
            showRecoveredCarrier={isPilot}
            windowMs={timeWindowMs}
            onWindowMsChange={onTimeWindowMsChange}
            minWindowMs={SIMULATION_CONFIG.UI.TIME_WINDOW_MIN_MS}
            maxWindowMs={SIMULATION_CONFIG.UI.TIME_WINDOW_MAX_MS}
          />
        )}

        {/* Coherent DSB-SC / AM cos(phi) Curve */}
        {isCoherent && dm?.phaseCurve && dm.phaseCurve.length > 0 && (
          <div className="rounded-xl bg-surface border border-borderline p-3.5 shadow-lg shadow-black/25">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                Coherent Amplitude Law: Measured Output vs (1/2)·Ac·cos(φ)
              </h3>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-cyan-500/10 border border-cyan-500/30 text-[11px] font-mono text-cyan-300">
                <CheckCircle2 className="w-3.5 h-3.5" /> Null at φ = 90°
              </span>
            </div>
            <PlotlyChart
              data={phaseSweepTraces}
              layout={phaseSweepLayout}
              className="w-full h-[220px]"
            />
          </div>
        )}

        {/* Spectrum Comparison (shows delta_f frequency shift & ripple) */}
        {dspData && (
          <SpectrumPlot
            title="Baseband & Modulated Spectrum Comparison"
            messageSpectrum={dspData.messageSpectrum}
            modulatedSpectrum={dspData.modulatedSpectrum}
            recoveredSpectrum={dspData.recoveredSpectrum}
            carrierFreqHz={modParams.carrierFreqHz}
            bandwidthHz={modParams.bandwidthHz}
            twoSided={spectrumTwoSided}
            onTwoSidedChange={onSpectrumTwoSidedChange}
            useDb={useDb}
            onUseDbChange={setUseDb}
          />
        )}

        {/* 6-Signal x 4-Detector Compatibility Matrix */}
        {dspData?.matrixResults && (
          <CompatibilityMatrix
            results={dspData.matrixResults}
            onSelectCombo={handleMatrixSelect}
          />
        )}
      </section>

      {/* Right Theory Panel */}
      <section className="lg:col-span-3">
        <TheoryPanel content={DEMODULATION_THEORY[demodParams.detector]} />
      </section>
    </div>
  );
};
