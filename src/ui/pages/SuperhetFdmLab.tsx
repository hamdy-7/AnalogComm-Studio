import React, { useMemo, useState } from 'react';
import { AlertTriangle, Play, Radio, Square, Volume2 } from 'lucide-react';
import type { Data, Layout } from 'plotly.js';
import { audioEngine } from '../../audio/audioEngine';
import { SIMULATION_CONFIG } from '../../config/simulationConfig';
import { FDM_HIERARCHY } from '../../dsp/fdm';
import { loTuningRange } from '../../dsp/superhet';
import type { FdmConvention, Signal, SuperhetParams, TestMessageId } from '../../dsp/types';
import { LECTURE_IF_TABLE, SUPERHET_FDM_THEORY_BY_SECTION } from '../../theory/superhetFdmTheory';
import type {
  CompactSpectrumSeries,
  DspWorkerResponse,
  FdmGroupWorkerParams,
  QamWorkerParams,
  StereoWorkerParams,
} from '../../workers/dspWorker';
import { AudioControlBar } from '../components/AudioControlBar';
import { BlockDiagram } from '../components/BlockDiagram';
import { MetricCard } from '../components/MetricCard';
import { ParamSlider } from '../components/ParamSlider';
import { PlotlyChart } from '../components/PlotlyChart';
import { TheoryPanel } from '../components/TheoryPanel';

export type SuperhetFdmSection = 'superhet' | 'fdm' | 'stereo' | 'qam';

interface SuperhetFdmLabProps {
  section: SuperhetFdmSection;
  onSectionChange: (sec: SuperhetFdmSection) => void;
  superhetParams: SuperhetParams;
  onSuperhetParamsChange: (next: SuperhetParams) => void;
  fdmGroupParams: FdmGroupWorkerParams;
  onFdmGroupParamsChange: (next: FdmGroupWorkerParams) => void;
  onRunFdmGroup: () => void;
  onRunFdmSupergroup: () => void;
  fdmRunning: boolean;
  supergroupRunning: boolean;
  stereoParams: StereoWorkerParams;
  onStereoParamsChange: (next: StereoWorkerParams) => void;
  qamParams: QamWorkerParams;
  onQamParamsChange: (next: QamWorkerParams) => void;
  sourceId: TestMessageId;
  onSelectSource: (id: Exclude<TestMessageId, 'custom'>) => void;
  singleToneFreqHz: number;
  onSingleToneFreqChange: (hz: number) => void;
  customLabel?: string;
  onCustomSignalLoaded: (sig: Signal) => void;
  dspData: DspWorkerResponse | null;
  fdmGroupData: DspWorkerResponse['fdmGroup'] | null;
  fdmGroupAudio: DspWorkerResponse['audioBuffers'] | null;
  fdmSupergroupData: DspWorkerResponse['fdmSupergroup'] | null;
}

const SLOT_COLORS = [
  '#22D3EE', '#10B981', '#F59E0B', '#A78BFA',
  '#F43F5E', '#38BDF8', '#34D399', '#FBBF24',
  '#C084FC', '#FB7185', '#60A5FA', '#4ADE80',
];

const QAM_TONE_OPTIONS = [500, 1000, 1500, 2000, 2500, 3000];

function buildMarkerShapes(markers: { freqKhz: number; color: string }[]): Layout['shapes'] {
  return markers.map((m) => ({
    type: 'line',
    x0: m.freqKhz,
    x1: m.freqKhz,
    y0: 0,
    y1: 1,
    xref: 'x',
    yref: 'paper',
    line: { color: m.color, width: 1.4, dash: 'dash' },
  }));
}

function buildMarkerAnnotations(markers: { freqKhz: number; label: string; color: string }[]): Layout['annotations'] {
  return markers.map((m, idx) => ({
    x: m.freqKhz,
    y: 1 - (idx % 2) * 0.1,
    xref: 'x',
    yref: 'paper',
    text: m.label,
    showarrow: false,
    font: { color: m.color, size: 10, family: 'monospace' },
    bgcolor: 'rgba(11, 18, 32, 0.75)',
  }));
}

export const SuperhetFdmLab: React.FC<SuperhetFdmLabProps> = ({
  section,
  onSectionChange,
  superhetParams,
  onSuperhetParamsChange,
  fdmGroupParams,
  onFdmGroupParamsChange,
  onRunFdmGroup,
  onRunFdmSupergroup,
  fdmRunning,
  supergroupRunning,
  stereoParams,
  onStereoParamsChange,
  qamParams,
  onQamParamsChange,
  sourceId,
  onSelectSource,
  singleToneFreqHz,
  onSingleToneFreqChange,
  customLabel,
  onCustomSignalLoaded,
  dspData,
  fdmGroupData,
  fdmGroupAudio,
  fdmSupergroupData,
}) => {
  const [playingId, setPlayingId] = useState<string | null>(null);

  const superhetData = dspData?.kind === 'superhet' ? dspData.superhet : undefined;
  const stereoData = dspData?.kind === 'stereo' ? dspData.stereo : undefined;
  const qamData = dspData?.kind === 'qam' ? dspData.qam : undefined;

  const amTuning = useMemo(
    () =>
      loTuningRange(
        SIMULATION_CONFIG.SUPERHET_LAB.AM_BAND.low,
        SIMULATION_CONFIG.SUPERHET_LAB.AM_BAND.high,
        SIMULATION_CONFIG.SUPERHET_LAB.AM_IF,
      ),
    [],
  );

  const inputLevelDb = Math.round(20 * Math.log10(Math.max(superhetParams.inputLevel, 1e-4)));

  const playBuffer = (id: string, buf: Float32Array | undefined) => {
    if (!buf || buf.length === 0) return;
    if (playingId === id) {
      audioEngine.stop();
      setPlayingId(null);
      return;
    }
    setPlayingId(id);
    audioEngine.playSamples(buf, SIMULATION_CONFIG.SAMPLE_RATE_HZ, () => {
      setPlayingId(null);
    });
  };

  const applyLecturePreset = () => {
    const fIf = 6000;
    const fc = Math.round((850 / 455) * fIf);
    onSuperhetParamsChange({
      ...superhetParams,
      stationFreqHz: fc,
      ifFreqHz: fIf,
      conversion: 'up-side',
      rfBandwidthHz: 6000,
      ifBandwidthHz: 7000,
    });
  };

  const superhetMarkers = useMemo(() => {
    if (!superhetData) return [];
    return [
      { freqKhz: superhetParams.stationFreqHz / 1000, label: 'fc', color: '#22D3EE' },
      { freqKhz: superhetData.loFreqHz / 1000, label: 'f_LO', color: '#F59E0B' },
      { freqKhz: superhetData.imageFreqHz / 1000, label: 'f_img', color: '#F43F5E' },
      { freqKhz: superhetParams.ifFreqHz / 1000, label: 'f_IF', color: '#10B981' },
    ];
  }, [superhetData, superhetParams.stationFreqHz, superhetParams.ifFreqHz]);

  const makeSpecTraces = (
    spec: CompactSpectrumSeries | undefined,
    name: string,
    color: string,
    filterDb?: number[],
    filterName?: string,
  ): Data[] => {
    if (!spec) return [];
    const traces: Data[] = [
      {
        x: spec.frequenciesHz.map((f) => f / 1000),
        y: spec.magnitudeDb,
        type: 'scatter',
        mode: 'lines',
        name,
        line: { color, width: 1.5 },
      },
    ];
    if (filterDb && filterDb.length === spec.frequenciesHz.length) {
      traces.push({
        x: spec.frequenciesHz.map((f) => f / 1000),
        y: filterDb,
        type: 'scatter',
        mode: 'lines',
        name: filterName ?? 'Filter |H(f)|',
        line: { color: '#F59E0B', width: 1.3, dash: 'dot' },
      });
    }
    return traces;
  };

  const fdmGroupTraces = useMemo<Data[]>(() => {
    if (!fdmGroupData) return [];
    return [
      {
        x: fdmGroupData.spectrumFreqHz.map((f) => f / 1000),
        y: fdmGroupData.spectrumMagDb,
        type: 'scatter',
        mode: 'lines',
        name: 'Composite Group (0–120 kHz)',
        line: { color: '#22D3EE', width: 1.5 },
      },
    ];
  }, [fdmGroupData]);

  const fdmSlotShapes = useMemo<Layout['shapes']>(() => {
    if (!fdmGroupData) return [];
    return fdmGroupData.plan.map((slot, idx) => ({
      type: 'rect',
      x0: slot.bandLowHz / 1000,
      x1: slot.bandHighHz / 1000,
      y0: 0,
      y1: 1,
      xref: 'x',
      yref: 'paper',
      fillcolor: SLOT_COLORS[idx % SLOT_COLORS.length],
      opacity: 0.14,
      line: { width: 0 },
    }));
  }, [fdmGroupData]);

  const fdmSlotAnnotations = useMemo<Layout['annotations']>(() => {
    if (!fdmGroupData) return [];
    return fdmGroupData.plan.map((slot, idx) => ({
      x: (slot.bandLowHz + slot.bandHighHz) / 2000,
      y: 0.96,
      xref: 'x',
      yref: 'paper',
      text: `${slot.channel}`,
      showarrow: false,
      font: { color: SLOT_COLORS[idx % SLOT_COLORS.length], size: 10, family: 'monospace' },
    }));
  }, [fdmGroupData]);

  const supergroupTraces = useMemo<Data[]>(() => {
    if (!fdmSupergroupData) return [];
    return [
      {
        x: fdmSupergroupData.spectrumFreqHz.map((f) => f / 1000),
        y: fdmSupergroupData.spectrumMagDb,
        type: 'scatter',
        mode: 'lines',
        name: '5-Group Supergroup (300–560 kHz)',
        line: { color: '#A78BFA', width: 1.5 },
      },
    ];
  }, [fdmSupergroupData]);

  const supergroupShapes = useMemo<Layout['shapes']>(() => {
    if (!fdmSupergroupData) return [];
    return fdmSupergroupData.groupPlan.map((g, idx) => ({
      type: 'rect',
      x0: g.bandLowHz / 1000,
      x1: g.bandHighHz / 1000,
      y0: 0,
      y1: 1,
      xref: 'x',
      yref: 'paper',
      fillcolor: SLOT_COLORS[idx % SLOT_COLORS.length],
      opacity: 0.14,
      line: { width: 0 },
    }));
  }, [fdmSupergroupData]);

  const supergroupAnnotations = useMemo<Layout['annotations']>(() => {
    if (!fdmSupergroupData) return [];
    return fdmSupergroupData.groupPlan.map((g, idx) => ({
      x: (g.bandLowHz + g.bandHighHz) / 2000,
      y: 0.96,
      xref: 'x',
      yref: 'paper',
      text: `G${g.group}`,
      showarrow: false,
      font: { color: SLOT_COLORS[idx % SLOT_COLORS.length], size: 10, family: 'monospace' },
    }));
  }, [fdmSupergroupData]);

  const stereoMpxTraces = useMemo<Data[]>(() => {
    if (!stereoData) return [];
    return [
      {
        x: stereoData.mpxFreqHz.map((f) => f / 1000),
        y: stereoData.mpxMagDb,
        type: 'scatter',
        mode: 'lines',
        name: 'MPX x_b(t)',
        line: { color: '#22D3EE', width: 1.5 },
      },
    ];
  }, [stereoData]);

  const stereoSeparationTraces = useMemo<Data[]>(() => {
    const phiDegs = Array.from({ length: 181 }, (_, i) => i);
    const theoryY = phiDegs.map((deg) => {
      const c = Math.cos((deg * Math.PI) / 180);
      return 20 * Math.log10(Math.max(Math.abs(1 - c), 1e-6) / Math.max(Math.abs(1 + c), 1e-6));
    });
    const traces: Data[] = [
      {
        x: phiDegs,
        y: theoryY,
        type: 'scatter',
        mode: 'lines',
        name: 'Theory 20 log10(|1−cos φ|/|1+cos φ|)',
        line: { color: '#F59E0B', width: 2, dash: 'dash' },
      },
    ];
    if (stereoData && stereoParams.messageChoice !== 'both') {
      const currentDeg = (stereoParams.pilotPhaseErrorRad * 180) / Math.PI;
      traces.push({
        x: [currentDeg],
        y: [stereoData.separationDb],
        type: 'scatter',
        mode: 'markers',
        name: 'Measured Operating Point',
        marker: { color: '#22D3EE', size: 10, symbol: 'diamond' },
      });
    }
    return traces;
  }, [stereoData, stereoParams.messageChoice, stereoParams.pilotPhaseErrorRad]);

  const qamAmpTraces = useMemo<Data[]>(() => {
    const phiDegs = Array.from({ length: 181 }, (_, i) => i);
    const theoryCos = phiDegs.map((deg) => Math.cos((deg * Math.PI) / 180));
    const traces: Data[] = [
      {
        x: phiDegs,
        y: theoryCos,
        type: 'scatter',
        mode: 'lines',
        name: 'Theory cos(φ)',
        line: { color: '#10B981', width: 2, dash: 'dash' },
      },
    ];
    if (qamData) {
      const currentDeg = (qamParams.phaseErrorRad * 180) / Math.PI;
      traces.push({
        x: [currentDeg],
        y: [qamData.measuredY1AmpFromX1],
        type: 'scatter',
        mode: 'markers',
        name: 'Measured y1 from x1',
        marker: { color: '#22D3EE', size: 10, symbol: 'diamond' },
      });
    }
    return traces;
  }, [qamData, qamParams.phaseErrorRad]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
      {/* Left Control Rail */}
      <section className="lg:col-span-3 rounded-xl bg-surface border border-borderline p-4 space-y-5 shadow-lg shadow-black/25">
        {section === 'superhet' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                Superhet Controls
              </span>
              <button
                type="button"
                onClick={applyLecturePreset}
                className="px-2 py-1 rounded bg-amber-500/15 border border-amber-400/50 text-[10px] font-mono text-amber-200 hover:bg-amber-500/25"
              >
                Lecture example (scaled)
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {(['up-side', 'down-side'] as const).map((conv) => (
                <button
                  key={conv}
                  type="button"
                  onClick={() => onSuperhetParamsChange({ ...superhetParams, conversion: conv })}
                  className={`px-2 py-1.5 rounded-lg text-[11px] font-semibold border transition ${
                    superhetParams.conversion === conv
                      ? 'bg-cyan-500/15 border-cyan-400/60 text-cyan-200'
                      : 'bg-canvas border-borderline text-slate-300'
                  }`}
                >
                  {conv === 'up-side' ? 'Up-side (fc+f_IF)' : 'Down-side (fc−f_IF)'}
                </button>
              ))}
            </div>

            <ParamSlider
              label="Station fc"
              value={superhetParams.stationFreqHz / 1000}
              min={8}
              max={32}
              step={0.1}
              unit="kHz"
              precision={2}
              accent="cyan"
              onChange={(v) =>
                onSuperhetParamsChange({ ...superhetParams, stationFreqHz: Math.round(v * 1000) })
              }
            />
            <ParamSlider
              label="IF Frequency f_IF"
              value={superhetParams.ifFreqHz / 1000}
              min={3}
              max={12}
              step={0.5}
              unit="kHz"
              precision={1}
              accent="emerald"
              onChange={(v) =>
                onSuperhetParamsChange({ ...superhetParams, ifFreqHz: Math.round(v * 1000) })
              }
            />
            <ParamSlider
              label="RF Bandwidth"
              value={superhetParams.rfBandwidthHz / 1000}
              min={2}
              max={24}
              step={0.5}
              unit="kHz"
              precision={1}
              accent="amber"
              onChange={(v) =>
                onSuperhetParamsChange({ ...superhetParams, rfBandwidthHz: Math.round(v * 1000) })
              }
            />
            <ParamSlider
              label="RF Filter Order"
              value={superhetParams.rfOrder}
              min={1}
              max={8}
              step={1}
              unit=""
              precision={0}
              accent="amber"
              onChange={(v) => onSuperhetParamsChange({ ...superhetParams, rfOrder: v })}
            />
            <ParamSlider
              label="IF Bandwidth"
              value={superhetParams.ifBandwidthHz / 1000}
              min={3}
              max={15}
              step={0.5}
              unit="kHz"
              precision={1}
              accent="cyan"
              onChange={(v) =>
                onSuperhetParamsChange({ ...superhetParams, ifBandwidthHz: Math.round(v * 1000) })
              }
            />
            <ParamSlider
              label="IF Filter Order"
              value={superhetParams.ifOrder}
              min={1}
              max={8}
              step={1}
              unit=""
              precision={0}
              accent="cyan"
              onChange={(v) => onSuperhetParamsChange({ ...superhetParams, ifOrder: v })}
            />

            <div className="pt-2 border-t border-borderline space-y-2.5">
              <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={superhetParams.imageStation.enabled}
                  onChange={(e) =>
                    onSuperhetParamsChange({
                      ...superhetParams,
                      imageStation: { ...superhetParams.imageStation, enabled: e.target.checked },
                    })
                  }
                />
                <span>Add image station (f_image)</span>
              </label>
              {superhetParams.imageStation.enabled && (
                <ParamSlider
                  label="Image Amplitude Ratio"
                  value={superhetParams.imageStation.amplitudeRatio}
                  min={0.2}
                  max={3}
                  step={0.1}
                  unit="×"
                  precision={1}
                  accent="rose"
                  onChange={(v) =>
                    onSuperhetParamsChange({
                      ...superhetParams,
                      imageStation: { ...superhetParams.imageStation, amplitudeRatio: v },
                    })
                  }
                />
              )}

              <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={superhetParams.adjacentStation.enabled}
                  onChange={(e) =>
                    onSuperhetParamsChange({
                      ...superhetParams,
                      adjacentStation: { ...superhetParams.adjacentStation, enabled: e.target.checked },
                    })
                  }
                />
                <span>Add adjacent station</span>
              </label>
              {superhetParams.adjacentStation.enabled && (
                <ParamSlider
                  label="Adjacent Offset"
                  value={superhetParams.adjacentStation.offsetHz / 1000}
                  min={4}
                  max={15}
                  step={0.5}
                  unit="kHz"
                  precision={1}
                  accent="amber"
                  onChange={(v) =>
                    onSuperhetParamsChange({
                      ...superhetParams,
                      adjacentStation: {
                        ...superhetParams.adjacentStation,
                        offsetHz: Math.round(v * 1000),
                      },
                    })
                  }
                />
              )}

              <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={superhetParams.agcEnabled}
                  onChange={(e) =>
                    onSuperhetParamsChange({ ...superhetParams, agcEnabled: e.target.checked })
                  }
                />
                <span>Enable AGC loop</span>
              </label>

              <ParamSlider
                label="RF Input Level"
                value={inputLevelDb}
                min={-40}
                max={0}
                step={2}
                unit="dB"
                precision={0}
                accent="emerald"
                onChange={(db) =>
                  onSuperhetParamsChange({
                    ...superhetParams,
                    inputLevel: Math.pow(10, db / 20),
                  })
                }
              />
            </div>

            <div className="pt-2 border-t border-borderline">
              <AudioControlBar
                sourceId={sourceId}
                onSelectSource={onSelectSource}
                singleToneFreqHz={singleToneFreqHz}
                onSingleToneFreqChange={onSingleToneFreqChange}
                customLabel={customLabel}
                onCustomSignalLoaded={onCustomSignalLoaded}
                audioBuffers={dspData?.kind === 'superhet' ? dspData.audioBuffers : undefined}
                showRecoveredButton
              />
            </div>
          </div>
        )}

        {section === 'fdm' && (
          <div className="space-y-4">
            <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400 block">
              FDM Telephony Controls
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: 'lsb-64-108', label: 'LSB 64–108 kHz' },
                  { id: 'usb-60-104', label: 'USB 60–104 kHz' },
                ] as { id: FdmConvention; label: string }[]
              ).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onFdmGroupParamsChange({ ...fdmGroupParams, convention: c.id })}
                  className={`px-2 py-1.5 rounded-lg text-[11px] font-semibold border transition ${
                    fdmGroupParams.convention === c.id
                      ? 'bg-cyan-500/15 border-cyan-400/60 text-cyan-200'
                      : 'bg-canvas border-borderline text-slate-300'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-mono text-slate-400 block">
                Channel carrying user audio (1–12)
              </label>
              <select
                value={fdmGroupParams.userChannel}
                onChange={(e) =>
                  onFdmGroupParamsChange({ ...fdmGroupParams, userChannel: Number(e.target.value) })
                }
                className="w-full rounded-lg bg-canvas border border-borderline px-2.5 py-1.5 text-xs text-slate-200"
              >
                {Array.from({ length: 12 }, (_, i) => i + 1).map((ch) => (
                  <option key={ch} value={ch}>
                    Channel {ch}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              disabled={fdmRunning}
              onClick={onRunFdmGroup}
              className={`w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold border transition ${
                fdmRunning
                  ? 'bg-amber-500/20 border-amber-400 text-amber-200 cursor-wait'
                  : 'bg-cyan-500/15 border-cyan-400/60 text-cyan-200 hover:bg-cyan-500/25'
              }`}
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              {fdmRunning ? 'Multiplexing…' : 'Run multiplex'}
            </button>

            <div className="pt-2 border-t border-borderline space-y-2">
              <label className="text-[11px] font-mono text-slate-400 block">
                Receiver Demux Channel (1–12)
              </label>
              <select
                value={fdmGroupParams.selectedRxChannel}
                onChange={(e) =>
                  onFdmGroupParamsChange({
                    ...fdmGroupParams,
                    selectedRxChannel: Number(e.target.value),
                  })
                }
                className="w-full rounded-lg bg-canvas border border-borderline px-2.5 py-1.5 text-xs text-slate-200"
              >
                {Array.from({ length: 12 }, (_, i) => i + 1).map((ch) => (
                  <option key={ch} value={ch}>
                    Rx Channel {ch}
                  </option>
                ))}
              </select>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={!fdmGroupAudio}
                  onClick={() => playBuffer('fdm-orig', fdmGroupAudio?.original)}
                  className="inline-flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg text-[11px] font-semibold bg-canvas border border-borderline text-slate-200 hover:border-cyan-400 disabled:opacity-40"
                >
                  {playingId === 'fdm-orig' ? <Square className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                  Orig Audio
                </button>
                <button
                  type="button"
                  disabled={!fdmGroupAudio}
                  onClick={() => playBuffer('fdm-rx', fdmGroupAudio?.recovered)}
                  className="inline-flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg text-[11px] font-semibold bg-emerald-500/15 border border-emerald-400/50 text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-40"
                >
                  {playingId === 'fdm-rx' ? <Square className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                  Demux Rx
                </button>
              </div>
            </div>

            <div className="pt-2 border-t border-borderline space-y-2">
              <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400 block">
                FDM Hierarchy (5 Groups = 60 Ch)
              </span>
              <button
                type="button"
                disabled={supergroupRunning}
                onClick={onRunFdmSupergroup}
                className={`w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold border transition ${
                  supergroupRunning
                    ? 'bg-amber-500/20 border-amber-400 text-amber-200 cursor-wait'
                    : 'bg-purple-500/15 border-purple-400/60 text-purple-200 hover:bg-purple-500/25'
                }`}
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                {supergroupRunning ? 'Building Supergroup…' : 'Build supergroup'}
              </button>
            </div>

            <div className="pt-2 border-t border-borderline">
              <AudioControlBar
                sourceId={sourceId}
                onSelectSource={onSelectSource}
                singleToneFreqHz={singleToneFreqHz}
                onSingleToneFreqChange={onSingleToneFreqChange}
                customLabel={customLabel}
                onCustomSignalLoaded={onCustomSignalLoaded}
              />
            </div>
          </div>
        )}

        {section === 'stereo' && (
          <div className="space-y-4">
            <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400 block">
              FM Stereo MPX Controls
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'L-only', label: 'L-only' },
                  { id: 'R-only', label: 'R-only' },
                  { id: 'both', label: 'Both L+R' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onStereoParamsChange({ ...stereoParams, messageChoice: m.id })}
                  className={`px-2 py-1.5 rounded-lg text-[11px] font-semibold border transition ${
                    stereoParams.messageChoice === m.id
                      ? 'bg-cyan-500/15 border-cyan-400/60 text-cyan-200'
                      : 'bg-canvas border-borderline text-slate-300'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <ParamSlider
              label="19 kHz Pilot Amplitude"
              value={stereoParams.pilotAmp}
              min={0}
              max={0.2}
              step={0.01}
              unit="V"
              precision={2}
              accent="amber"
              onChange={(v) => onStereoParamsChange({ ...stereoParams, pilotAmp: v })}
            />
            <ParamSlider
              label="Pilot Phase Error φ"
              value={Math.round((stereoParams.pilotPhaseErrorRad * 180) / Math.PI)}
              min={0}
              max={180}
              step={2}
              unit="°"
              precision={0}
              accent="cyan"
              onChange={(deg) =>
                onStereoParamsChange({
                  ...stereoParams,
                  pilotPhaseErrorRad: (deg * Math.PI) / 180,
                })
              }
            />

            <div className="grid grid-cols-2 gap-1.5">
              {(['stereo', 'mono'] as const).map((rm) => (
                <button
                  key={rm}
                  type="button"
                  onClick={() => onStereoParamsChange({ ...stereoParams, receiverMode: rm })}
                  className={`px-2 py-1.5 rounded-lg text-[11px] font-semibold border transition ${
                    stereoParams.receiverMode === rm
                      ? 'bg-emerald-500/15 border-emerald-400/60 text-emerald-200'
                      : 'bg-canvas border-borderline text-slate-300'
                  }`}
                >
                  {rm === 'stereo' ? 'Stereo Rx' : 'Mono Rx'}
                </button>
              ))}
            </div>

            <div className="pt-2 border-t border-borderline space-y-2">
              <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400 block">
                Audio Playback (96 kHz)
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  disabled={!stereoData}
                  onClick={() => playBuffer('st-left', stereoData?.leftAudio)}
                  className="px-2 py-1.5 rounded-lg text-[11px] font-semibold bg-canvas border border-borderline text-cyan-200 hover:border-cyan-400 disabled:opacity-40"
                >
                  {playingId === 'st-left' ? 'Stop' : 'Play Left'}
                </button>
                <button
                  type="button"
                  disabled={!stereoData}
                  onClick={() => playBuffer('st-right', stereoData?.rightAudio)}
                  className="px-2 py-1.5 rounded-lg text-[11px] font-semibold bg-canvas border border-borderline text-amber-200 hover:border-amber-400 disabled:opacity-40"
                >
                  {playingId === 'st-right' ? 'Stop' : 'Play Right'}
                </button>
                <button
                  type="button"
                  disabled={!stereoData}
                  onClick={() => playBuffer('st-mono', stereoData?.monoAudio)}
                  className="px-2 py-1.5 rounded-lg text-[11px] font-semibold bg-canvas border border-borderline text-emerald-200 hover:border-emerald-400 disabled:opacity-40"
                >
                  {playingId === 'st-mono' ? 'Stop' : 'Play Mono'}
                </button>
              </div>
            </div>
          </div>
        )}

        {section === 'qam' && (
          <div className="space-y-4">
            <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400 block">
              QAM / QCM Controls
            </span>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] font-mono text-slate-400 block mb-1">Tone x1(t)</label>
                <select
                  value={qamParams.tone1Hz}
                  onChange={(e) => onQamParamsChange({ ...qamParams, tone1Hz: Number(e.target.value) })}
                  className="w-full rounded-lg bg-canvas border border-borderline px-2 py-1.5 text-xs text-slate-200"
                >
                  {QAM_TONE_OPTIONS.map((f) => (
                    <option key={f} value={f}>{f} Hz</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[11px] font-mono text-slate-400 block mb-1">Tone x2(t)</label>
                <select
                  value={qamParams.tone2Hz}
                  onChange={(e) => onQamParamsChange({ ...qamParams, tone2Hz: Number(e.target.value) })}
                  className="w-full rounded-lg bg-canvas border border-borderline px-2 py-1.5 text-xs text-slate-200"
                >
                  {QAM_TONE_OPTIONS.map((f) => (
                    <option key={f} value={f}>{f} Hz</option>
                  ))}
                </select>
              </div>
            </div>

            <ParamSlider
              label="Carrier Frequency fc"
              value={qamParams.carrierFreqHz / 1000}
              min={6}
              max={32}
              step={1}
              unit="kHz"
              precision={0}
              accent="amber"
              onChange={(v) =>
                onQamParamsChange({ ...qamParams, carrierFreqHz: Math.round(v * 1000) })
              }
            />
            <ParamSlider
              label="Receiver Phase Error φ"
              value={Math.round((qamParams.phaseErrorRad * 180) / Math.PI)}
              min={0}
              max={180}
              step={2}
              unit="°"
              precision={0}
              accent="cyan"
              onChange={(deg) =>
                onQamParamsChange({ ...qamParams, phaseErrorRad: (deg * Math.PI) / 180 })
              }
            />
          </div>
        )}
      </section>

      {/* Center Plots & Telemetry */}
      <section className="lg:col-span-6 space-y-4">
        {/* Segmented Control */}
        <div className="rounded-xl bg-surface border border-borderline p-1.5 grid grid-cols-4 gap-1.5 shadow-md shadow-black/20">
          {(
            [
              { id: 'superhet', label: 'Superheterodyne' },
              { id: 'fdm', label: 'FDM Telephony' },
              { id: 'stereo', label: 'FM Stereo MPX' },
              { id: 'qam', label: 'QAM' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSectionChange(tab.id)}
              className={`px-2 py-2 rounded-lg text-xs font-semibold transition ${
                section === tab.id
                  ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/50 shadow-sm'
                  : 'text-slate-300 hover:bg-canvas/70 border border-transparent'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Engine warning field only (no Phase-1 Nyquist warning) */}
        {section === 'superhet' && superhetData?.warning && (
          <div className="rounded-xl bg-amber-500/10 border border-amber-500/40 px-4 py-2.5 flex items-center gap-3 text-xs text-amber-200">
            <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" />
            <span>{superhetData.warning}</span>
          </div>
        )}

        {/* Section A: Superheterodyne */}
        {section === 'superhet' && (
          <div className="space-y-4">
            <BlockDiagram
              mode="demodulation"
              scheme="superhet"
              bandwidthHz={superhetParams.bandwidthHz}
              carrierFreqHz={superhetParams.stationFreqHz}
              ifFreqHz={superhetParams.ifFreqHz}
              loFreqHz={superhetData?.loFreqHz ?? superhetParams.stationFreqHz + superhetParams.ifFreqHz}
              agcEnabled={superhetParams.agcEnabled}
              modIndex={superhetParams.modIndex}
              vestigeHz={0}
              includePilot={false}
              pilotRatio={0}
            />

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              <MetricCard
                label="f_LO"
                measured={superhetData ? `${(superhetData.loFreqHz / 1000).toFixed(2)} kHz` : '—'}
                accent="amber"
              />
              <MetricCard
                label="f_image"
                measured={superhetData ? `${(superhetData.imageFreqHz / 1000).toFixed(2)} kHz` : '—'}
                accent="rose"
              />
              <MetricCard
                label="RF BW < 2 f_IF"
                measured={
                  superhetData
                    ? superhetData.rfBandwidthBelow2If
                      ? 'OK'
                      : 'FAIL'
                    : '—'
                }
                theory={`${(superhetParams.rfBandwidthHz / 1000).toFixed(1)} vs ${(2 * superhetParams.ifFreqHz / 1000).toFixed(1)} kHz`}
                accent={superhetData?.rfBandwidthBelow2If ? 'emerald' : 'rose'}
              />
              <MetricCard
                label="Correlation"
                measured={superhetData ? superhetData.correlation.toFixed(4) : '—'}
                accent="cyan"
              />
              <MetricCard
                label="NMSE"
                measured={superhetData ? superhetData.nmse.toFixed(4) : '—'}
                theory={superhetData ? `AGC: ${superhetData.agcGainDb.toFixed(1)} dB` : undefined}
                accent="emerald"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {[
                {
                  title: '1. Antenna Input Spectrum',
                  spec: superhetData?.antennaSpectrum,
                  color: '#22D3EE',
                },
                {
                  title: '2. After RF Preselector (+ Filter)',
                  spec: superhetData?.afterRfSpectrum,
                  color: '#38BDF8',
                  filterDb: superhetData?.rfFilterDb,
                  filterName: 'RF BPF',
                },
                {
                  title: '3. After Mixer (× LO)',
                  spec: superhetData?.afterMixerSpectrum,
                  color: '#F59E0B',
                },
                {
                  title: '4. After IF Filter (+ Filter)',
                  spec: superhetData?.afterIfSpectrum,
                  color: '#10B981',
                  filterDb: superhetData?.ifFilterDb,
                  filterName: 'IF BPF',
                },
              ].map((panel) => (
                <div
                  key={panel.title}
                  className="rounded-xl bg-surface border border-borderline p-3 shadow-lg shadow-black/25 space-y-1.5"
                >
                  <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-200">
                    {panel.title}
                  </h3>
                  <PlotlyChart
                    data={makeSpecTraces(panel.spec, panel.title, panel.color, panel.filterDb, panel.filterName)}
                    layout={{
                      xaxis: { title: { text: 'Freq (kHz)' }, gridcolor: '#1e293b' },
                      yaxis: { title: { text: 'Mag (dB)' }, range: [-100, 5], gridcolor: '#1e293b' },
                      shapes: buildMarkerShapes(superhetMarkers),
                      annotations: buildMarkerAnnotations(superhetMarkers),
                      showlegend: Boolean(panel.filterDb),
                      legend: { orientation: 'h', y: 1.15 },
                    }}
                    className="w-full h-[195px]"
                  />
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {/* Expected vs Measured Rejection Table */}
              <div className="rounded-xl bg-surface border border-borderline p-3.5 shadow-lg shadow-black/25">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200 mb-2">
                  Expected vs Measured Rejection (dB)
                </h3>
                <table className="w-full text-left font-mono text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-borderline text-[11px] text-slate-400">
                      <th className="py-1 pr-2">Interferer</th>
                      <th className="py-1 pr-2">Expected</th>
                      <th className="py-1">Measured</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="border-b border-borderline/40 text-slate-200">
                      <td className="py-1.5 pr-2">Image (f_image)</td>
                      <td className="py-1.5 pr-2">
                        {superhetData
                          ? superhetData.warning
                            ? 'N/A'
                            : `${superhetData.imageRejectionTheoryDb.toFixed(1)} dB`
                          : '—'}
                      </td>
                      <td className="py-1.5">
                        {superhetData
                          ? superhetData.warning
                            ? 'N/A'
                            : `${superhetData.imageRejectionMeasuredDb.toFixed(1)} dB`
                          : '—'}
                      </td>
                    </tr>
                    <tr className="text-slate-200">
                      <td className="py-1.5 pr-2">Adjacent Channel</td>
                      <td className="py-1.5 pr-2">
                        {superhetData ? `${superhetData.adjacentRejectionTheoryDb.toFixed(1)} dB` : '—'}
                      </td>
                      <td className="py-1.5">
                        {superhetData ? `${superhetData.adjacentRejectionMeasuredDb.toFixed(1)} dB` : '—'}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* Why up-side? card */}
              <div className="rounded-xl bg-surface border border-borderline p-3.5 shadow-lg shadow-black/25 space-y-1.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                  Why up-side? (AM 550–1600 kHz, f_IF = 455 kHz)
                </h3>
                <p className="text-xs font-mono text-slate-200">
                  Up-side: {(amTuning.up.lowHz / 1000).toFixed(0)}–{(amTuning.up.highHz / 1000).toFixed(0)} kHz
                  {' '}(ratio {amTuning.up.ratio.toFixed(2)}:1 ≈ 1:2)
                </p>
                <p className="text-xs font-mono text-slate-400">
                  Down-side: {(amTuning.down.lowHz / 1000).toFixed(0)}–{(amTuning.down.highHz / 1000).toFixed(0)} kHz
                  {' '}(ratio {amTuning.down.ratio.toFixed(2)}:1 ≈ 1:12)
                </p>
                <p className="text-[11px] text-slate-400">
                  A 1:2 LO frequency ratio requires only a 4:1 capacitance swing, whereas 1:12 requires 144:1.
                </p>
                <p className="text-[10px] font-mono text-slate-500">
                  lecture slide prints 1155; 1600-455 = 1145
                </p>
              </div>
            </div>

            {/* Lecture Standard IF Table */}
            <div className="rounded-xl bg-surface border border-borderline p-3.5 shadow-lg shadow-black/25">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200 mb-2">
                Standard Intermediate Frequencies (Lecture Table)
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-[11px]">
                {LECTURE_IF_TABLE.map((row) => (
                  <div key={row.ifValue} className="rounded bg-canvas/80 border border-borderline/60 px-2.5 py-1.5">
                    <div className="text-cyan-300 font-semibold">{row.ifValue}</div>
                    <div className="text-slate-400 text-[10px]">{row.application}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Section B: FDM Telephony */}
        {section === 'fdm' && (
          <div className="space-y-4">
            <div className="rounded-xl bg-surface border border-borderline p-3.5 shadow-lg shadow-black/25 space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                  12-Channel Basic Group Composite Spectrum (0–120 kHz)
                </h3>
                <span className="text-[11px] font-mono text-slate-400">
                  {fdmGroupData
                    ? `Active: ${(fdmGroupData.occupiedLowHz / 1000).toFixed(1)}–${(fdmGroupData.occupiedHighHz / 1000).toFixed(1)} kHz`
                    : 'Press "Run multiplex"'}
                </span>
              </div>
              {fdmGroupData ? (
                <PlotlyChart
                  data={fdmGroupTraces}
                  layout={{
                    xaxis: { title: { text: 'Frequency (kHz)' }, range: [0, 120], gridcolor: '#1e293b' },
                    yaxis: { title: { text: 'Magnitude (dB)' }, range: [-90, 10], gridcolor: '#1e293b' },
                    shapes: fdmSlotShapes,
                    annotations: fdmSlotAnnotations,
                  }}
                  className="w-full h-[250px]"
                />
              ) : (
                <div className="h-[220px] flex items-center justify-center text-xs text-slate-400 border border-dashed border-borderline rounded-lg">
                  Press "Run multiplex" on the left to synthesize the 12-channel FDM Basic Group.
                </div>
              )}
              <p className="text-[11px] text-slate-400">
                Note: Lecture slides use both LSB (64–108 kHz carriers) and USB (60–104 kHz carriers) conventions; both pack 12 channels into 60–108 kHz.
              </p>
            </div>

            {fdmGroupData && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <MetricCard
                    label={`Rx Ch ${fdmGroupParams.selectedRxChannel} Correlation`}
                    measured={fdmGroupData.correlations[fdmGroupParams.selectedRxChannel - 1]?.toFixed(5) ?? '—'}
                    accent="emerald"
                  />
                  <MetricCard
                    label={`Rx Ch ${fdmGroupParams.selectedRxChannel} Crosstalk`}
                    measured={`${(fdmGroupData.crosstalkDb[fdmGroupParams.selectedRxChannel - 1] ?? 0).toFixed(1)} dB`}
                    accent="cyan"
                  />
                </div>

                <div className="rounded-xl bg-surface border border-borderline p-3.5 shadow-lg shadow-black/25 overflow-x-auto">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200 mb-2">
                    Basic Group Channel Plan
                  </h3>
                  <table className="w-full text-left font-mono text-[11px] border-collapse">
                    <thead>
                      <tr className="border-b border-borderline text-slate-400">
                        <th className="py-1 pr-2">Ch</th>
                        <th className="py-1 pr-2">Carrier</th>
                        <th className="py-1 pr-2">Band (kHz)</th>
                        <th className="py-1 pr-2">Corr</th>
                        <th className="py-1">Crosstalk</th>
                      </tr>
                    </thead>
                    <tbody>
                      {fdmGroupData.plan.map((slot, idx) => (
                        <tr key={slot.channel} className="border-b border-borderline/40 text-slate-200">
                          <td className="py-1 pr-2 font-semibold" style={{ color: SLOT_COLORS[idx % SLOT_COLORS.length] }}>
                            {slot.channel}{slot.channel === fdmGroupParams.userChannel ? ' (User)' : ''}
                          </td>
                          <td className="py-1 pr-2">{(slot.carrierHz / 1000).toFixed(0)} kHz ({slot.sideband})</td>
                          <td className="py-1 pr-2">{(slot.bandLowHz / 1000).toFixed(0)}–{(slot.bandHighHz / 1000).toFixed(0)}</td>
                          <td className="py-1 pr-2">{fdmGroupData.correlations[idx]?.toFixed(4)}</td>
                          <td className="py-1">{fdmGroupData.crosstalkDb[idx]?.toFixed(1)} dB</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}

            {/* Supergroup & Hierarchy */}
            <div className="rounded-xl bg-surface border border-borderline p-3.5 shadow-lg shadow-black/25 space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                Supergroup Spectrum (300–560 kHz, 5 Groups = 60 Channels)
              </h3>
              {fdmSupergroupData ? (
                <PlotlyChart
                  data={supergroupTraces}
                  layout={{
                    xaxis: { title: { text: 'Frequency (kHz)' }, range: [300, 560], gridcolor: '#1e293b' },
                    yaxis: { title: { text: 'Magnitude (dB)' }, range: [-90, 10], gridcolor: '#1e293b' },
                    shapes: supergroupShapes,
                    annotations: supergroupAnnotations,
                  }}
                  className="w-full h-[220px]"
                />
              ) : (
                <div className="h-[140px] flex items-center justify-center text-xs text-slate-400 border border-dashed border-borderline rounded-lg">
                  Press "Build supergroup" on the left to compute the 60-channel 300–560 kHz spectrum.
                </div>
              )}

              <table className="w-full text-left font-mono text-[11px] border-collapse">
                <thead>
                  <tr className="border-b border-borderline text-slate-400">
                    <th className="py-1 pr-2">Level</th>
                    <th className="py-1 pr-2">Band</th>
                    <th className="py-1 pr-2">Bandwidth</th>
                    <th className="py-1">Channels</th>
                  </tr>
                </thead>
                <tbody>
                  {FDM_HIERARCHY.map((lvl) => (
                    <tr key={lvl.name} className="border-b border-borderline/40 text-slate-200">
                      <td className="py-1 pr-2 font-semibold text-cyan-300">{lvl.name}</td>
                      <td className="py-1 pr-2">{lvl.bandLabel}</td>
                      <td className="py-1 pr-2">{lvl.bandwidthLabel}</td>
                      <td className="py-1">{lvl.channels}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {FDM_HIERARCHY.find((h) => h.note)?.note && (
                <p className="text-[11px] text-amber-300/90">
                  {FDM_HIERARCHY.find((h) => h.note)?.note}
                </p>
              )}
            </div>
          </div>
        )}

        {/* Section C: FM Stereo MPX */}
        {section === 'stereo' && (
          <div className="space-y-4">
            <BlockDiagram
              mode="demodulation"
              scheme="stereo-mpx"
              bandwidthHz={15000}
              carrierFreqHz={38000}
              modIndex={1}
              vestigeHz={0}
              includePilot
              pilotRatio={stereoParams.pilotAmp}
              phaseErrorDeg={(stereoParams.pilotPhaseErrorRad * 180) / Math.PI}
              stereoMode={stereoParams.receiverMode}
              stereoIndicator={stereoData?.stereoIndicator ?? false}
            />

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="rounded-xl bg-surface border border-borderline p-3 flex items-center gap-2.5">
                <Radio className={`w-5 h-5 ${stereoData?.stereoIndicator ? 'text-emerald-400' : 'text-slate-500'}`} />
                <div>
                  <div className="text-[10px] font-mono uppercase text-slate-400">Stereo Lamp</div>
                  <div className={`text-xs font-bold font-mono ${stereoData?.stereoIndicator ? 'text-emerald-300' : 'text-rose-300'}`}>
                    {stereoData?.stereoIndicator ? 'STEREO ON' : 'MONO / OFF'}
                  </div>
                </div>
              </div>
              <MetricCard
                label="Corr(L)"
                measured={
                  stereoParams.messageChoice === 'R-only'
                    ? 'N/A'
                    : stereoData
                      ? stereoData.correlationL.toFixed(4)
                      : '—'
                }
                accent="cyan"
              />
              <MetricCard
                label="Corr(R)"
                measured={
                  stereoParams.messageChoice === 'L-only'
                    ? 'N/A'
                    : stereoData
                      ? stereoData.correlationR.toFixed(4)
                      : '—'
                }
                accent="amber"
              />
              {(() => {
                const formatSepDb = (db: number) =>
                  db < -120 ? '< -120 dB' : `${db.toFixed(1)} dB`;
                const isBoth = stereoParams.messageChoice === 'both';
                const phi = stereoParams.pilotPhaseErrorRad;
                let measuredText = '—';
                let theoryText: string | undefined;
                if (isBoth) {
                  measuredText = 'N/A (select L-only or R-only)';
                  theoryText = 'N/A (select L-only or R-only)';
                } else {
                  if (stereoData) {
                    measuredText = formatSepDb(stereoData.separationDb);
                  }
                  if (phi === 0) {
                    theoryText = '-inf (ideal)';
                  } else {
                    // Separation_dB = 20 * log10(|1 - cos(phi)| / |1 + cos(phi)|)
                    const num = Math.abs(1 - Math.cos(phi));
                    const den = Math.max(Math.abs(1 + Math.cos(phi)), 1e-12);
                    const theoryDb = 20 * Math.log10(num / den);
                    theoryText = formatSepDb(theoryDb);
                  }
                }
                return (
                  <MetricCard
                    label="Separation"
                    measured={measuredText}
                    theory={theoryText}
                    accent="emerald"
                  />
                );
              })()}
            </div>

            <div className="rounded-xl bg-surface border border-borderline p-3.5 shadow-lg shadow-black/25 space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                FM Stereo MPX Baseband Spectrum (0–80 kHz)
              </h3>
              <PlotlyChart
                data={stereoMpxTraces}
                layout={{
                  xaxis: { title: { text: 'Frequency (kHz)' }, range: [0, 80], gridcolor: '#1e293b' },
                  yaxis: { title: { text: 'Magnitude (dB)' }, range: [-90, 10], gridcolor: '#1e293b' },
                  shapes: [
                    { type: 'rect', x0: 0, x1: 15, y0: 0, y1: 1, xref: 'x', yref: 'paper', fillcolor: '#10B981', opacity: 0.12, line: { width: 0 } },
                    { type: 'line', x0: 19, x1: 19, y0: 0, y1: 1, xref: 'x', yref: 'paper', line: { color: '#F59E0B', width: 1.5, dash: 'dash' } },
                    { type: 'rect', x0: 23, x1: 53, y0: 0, y1: 1, xref: 'x', yref: 'paper', fillcolor: '#A78BFA', opacity: 0.12, line: { width: 0 } },
                    { type: 'rect', x0: 59, x1: 75, y0: 0, y1: 1, xref: 'x', yref: 'paper', fillcolor: '#64748B', opacity: 0.12, line: { width: 0 } },
                  ],
                  annotations: [
                    { x: 7.5, y: 0.95, xref: 'x', yref: 'paper', text: 'L+R (0–15)', showarrow: false, font: { color: '#10B981', size: 10, family: 'monospace' } },
                    { x: 19, y: 0.85, xref: 'x', yref: 'paper', text: 'Pilot (19)', showarrow: false, font: { color: '#F59E0B', size: 10, family: 'monospace' } },
                    { x: 38, y: 0.95, xref: 'x', yref: 'paper', text: 'L−R (23–53)', showarrow: false, font: { color: '#A78BFA', size: 10, family: 'monospace' } },
                    { x: 67, y: 0.95, xref: 'x', yref: 'paper', text: 'SCA (not simulated)', showarrow: false, font: { color: '#94A3B8', size: 9.5, family: 'monospace' } },
                  ],
                }}
                className="w-full h-[240px]"
              />
            </div>

            <div className="rounded-xl bg-surface border border-borderline p-3.5 shadow-lg shadow-black/25 space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                Channel Separation vs Pilot Phase Error φ
              </h3>
              <PlotlyChart
                data={stereoSeparationTraces}
                layout={{
                  xaxis: { title: { text: 'Phase Error φ (deg)' }, range: [0, 90], gridcolor: '#1e293b' },
                  yaxis: { title: { text: 'Separation (dB)' }, range: [-40, 0], gridcolor: '#1e293b' },
                  legend: { orientation: 'h', y: 1.15 },
                }}
                className="w-full h-[220px]"
              />
            </div>
          </div>
        )}

        {/* Section D: QAM */}
        {section === 'qam' && (
          <div className="space-y-4">
            <div className="rounded-xl bg-surface border border-borderline p-3.5 shadow-lg shadow-black/25">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200 mb-2">
                2×2 QAM Correlation Matrix
              </h3>
              <div className="grid grid-cols-2 gap-2.5 font-mono text-xs">
                <MetricCard label="corr(x1, y1)" measured={qamData ? qamData.corr11.toFixed(4) : '—'} accent="emerald" />
                <MetricCard label="corr(x2, y1)" measured={qamData ? qamData.corr12.toFixed(4) : '—'} accent="rose" />
                <MetricCard label="corr(x1, y2)" measured={qamData ? qamData.corr21.toFixed(4) : '—'} accent="rose" />
                <MetricCard label="corr(x2, y2)" measured={qamData ? qamData.corr22.toFixed(4) : '—'} accent="emerald" />
              </div>
            </div>

            <div className="rounded-xl bg-surface border border-borderline p-3.5 shadow-lg shadow-black/25 space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                QAM Composite Spectrum
              </h3>
              <PlotlyChart
                data={makeSpecTraces(qamData?.compositeSpectrum, 'QAM x_c(t)', '#F59E0B')}
                layout={{
                  xaxis: { title: { text: 'Frequency (kHz)' }, gridcolor: '#1e293b' },
                  yaxis: { title: { text: 'Magnitude (dB)' }, range: [-90, 10], gridcolor: '#1e293b' },
                }}
                className="w-full h-[210px]"
              />
            </div>

            <div className="rounded-xl bg-surface border border-borderline p-3.5 shadow-lg shadow-black/25 space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                Recovered y1, y2 vs Original x1, x2
              </h3>
              <PlotlyChart
                data={
                  qamData
                    ? [
                        { x: qamData.timeMs, y: qamData.x1, type: 'scatter', mode: 'lines', name: 'x1(t)', line: { color: '#22D3EE', width: 1.5, dash: 'dot' } },
                        { x: qamData.timeMs, y: qamData.y1, type: 'scatter', mode: 'lines', name: 'y1(t)', line: { color: '#22D3EE', width: 1.8 } },
                        { x: qamData.timeMs, y: qamData.x2, type: 'scatter', mode: 'lines', name: 'x2(t)', line: { color: '#F59E0B', width: 1.5, dash: 'dot' } },
                        { x: qamData.timeMs, y: qamData.y2, type: 'scatter', mode: 'lines', name: 'y2(t)', line: { color: '#F59E0B', width: 1.8 } },
                      ]
                    : []
                }
                layout={{
                  xaxis: { title: { text: 'Time (ms)' }, gridcolor: '#1e293b' },
                  yaxis: { title: { text: 'Amplitude' }, gridcolor: '#1e293b' },
                  legend: { orientation: 'h', y: 1.15 },
                }}
                className="w-full h-[220px]"
              />
            </div>

            <div className="rounded-xl bg-surface border border-borderline p-3.5 shadow-lg shadow-black/25 space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                Measured Amplitude of y1 from x1 vs cos(φ)
              </h3>
              <PlotlyChart
                data={qamAmpTraces}
                layout={{
                  xaxis: { title: { text: 'Phase Error φ (deg)' }, range: [0, 180], gridcolor: '#1e293b' },
                  yaxis: { title: { text: 'Amplitude Gain' }, range: [-1.1, 1.1], gridcolor: '#1e293b' },
                  legend: { orientation: 'h', y: 1.15 },
                }}
                className="w-full h-[210px]"
              />
            </div>
          </div>
        )}
      </section>

      {/* Right Theory Panel */}
      <section className="lg:col-span-3 [&_.katex-display]:overflow-x-auto [&_.katex-display]:overflow-y-hidden [&_.katex-display]:max-w-full [&_.katex-display]:pb-1">
        <TheoryPanel content={SUPERHET_FDM_THEORY_BY_SECTION[section]} />
      </section>
    </div>
  );
};
