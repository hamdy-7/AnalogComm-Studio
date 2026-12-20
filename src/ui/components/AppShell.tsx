import React from 'react';
import { AlertTriangle, Cpu, Radio } from 'lucide-react';
import { SIMULATION_CONFIG } from '../../config/simulationConfig';
import { MODULE_REGISTRY, type LabModuleId } from '../registry/moduleRegistry';

interface AppShellProps {
  activeModule: LabModuleId;
  onSelectModule: (id: LabModuleId) => void;
  carrierFreqHz: number;
  bandwidthHz: number;
  transmissionBandwidthHz?: number;
  workerElapsedMs?: number;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({
  activeModule,
  onSelectModule,
  carrierFreqHz,
  bandwidthHz,
  transmissionBandwidthHz,
  workerElapsedMs,
  children,
}) => {
  const nyquistLimit = SIMULATION_CONFIG.NYQUIST_HZ;
  const warnThreshold = nyquistLimit * SIMULATION_CONFIG.NYQUIST_WARNING_RATIO;
  const isTransmissionBwRule = activeModule === 'fm' || activeModule === 'noise';
  const effectiveBtHz = transmissionBandwidthHz ?? 2 * bandwidthHz;
  // Phase 2 (FM / Noise & SNR): upper spectral edge = fc + B_T / 2 >= f_Nyquist
  const upperBandEdge = carrierFreqHz + effectiveBtHz / 2;
  // Phase 1 (Modulation / Demodulation): 2*fc + W or fc + W >= 0.9 * f_Nyquist
  const secondHarmonicEdge = 2 * carrierFreqHz + bandwidthHz;
  const primaryEdge = carrierFreqHz + bandwidthHz;
  const showNyquistWarning =
    activeModule !== 'superhet' &&
    (isTransmissionBwRule
      ? upperBandEdge >= nyquistLimit
      : secondHarmonicEdge >= warnThreshold || primaryEdge >= warnThreshold);

  return (
    <div className="min-h-screen bg-canvas text-slate-100 flex flex-col">
      {/* Top Instrument Header */}
      <header className="sticky top-0 z-30 border-b border-borderline bg-surface/95 backdrop-blur-md">
        <div className="max-w-[1680px] mx-auto px-4 py-2.5 flex flex-wrap xl:flex-nowrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-cyan-500/25 to-amber-500/20 border border-cyan-500/40 flex items-center justify-center shadow-inner">
              <Radio className="w-5 h-5 text-cyan-300" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold tracking-tight text-white">
                  AnalogComm <span className="text-cyan-400">Studio</span>
                </h1>
                <span className="px-1.5 py-0.5 rounded bg-cyan-500/10 border border-cyan-500/30 text-[10px] font-mono text-cyan-300">
                  96 kHz DSP
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                Interactive Analog Communications Simulator · Client-Side Web Worker
              </p>
            </div>
          </div>

          {/* Module Registry Navigation */}
          <nav className="flex items-center gap-1.5 flex-wrap" aria-label="Lab modules">
            {MODULE_REGISTRY.map((mod) => {
              const isActive = mod.id === activeModule;
              return (
                <button
                  key={mod.id}
                  type="button"
                  disabled={!mod.available}
                  onClick={() => mod.available && onSelectModule(mod.id)}
                  title={mod.description}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition flex items-center gap-1.5 whitespace-nowrap ${
                    isActive
                      ? 'bg-cyan-500/15 text-cyan-200 border-cyan-400/60 shadow-sm shadow-cyan-500/10'
                      : mod.available
                        ? 'bg-canvas/70 text-slate-300 border-borderline hover:border-slate-500 hover:text-white'
                        : 'bg-canvas/30 text-slate-500 border-borderline/50 cursor-not-allowed'
                  }`}
                >
                  <span className="font-mono text-[10px] opacity-75">{mod.numberLabel}</span>
                  <span>{mod.shortTitle}</span>
                  {!mod.available && (
                    <span className="text-[9px] font-mono uppercase px-1 rounded bg-slate-800 text-slate-400">
                      Soon
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Performance telemetry */}
          <div className="hidden xl:flex items-center gap-2 text-[11px] font-mono text-slate-400 whitespace-nowrap shrink-0">
            <Cpu className="w-3.5 h-3.5 text-emerald-400" />
            <span>
              Worker:{' '}
              <span className="text-emerald-300">
                {workerElapsedMs !== undefined ? `${workerElapsedMs.toFixed(0)} ms` : '—'}
              </span>
            </span>
          </div>
        </div>

        {/* Nyquist & Scaled-RF Status Strip */}
        {showNyquistWarning && (
          <div className="border-t border-amber-500/30 bg-amber-500/10 px-4 py-1.5">
            <div className="max-w-[1680px] mx-auto flex items-center gap-2 text-xs text-amber-200">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                <strong>Nyquist Proximity Warning:</strong>{' '}
                {isTransmissionBwRule ? (
                  <>
                    fc + B_T/2 ={' '}
                    <span className="font-mono font-semibold">
                      {(upperBandEdge / 1000).toFixed(2)} kHz
                    </span>{' '}
                    ≥ f_Nyquist ={' '}
                    <span className="font-mono font-semibold">
                      {(nyquistLimit / 1000).toFixed(1)} kHz
                    </span>{' '}
                    (fs = 96 kHz). Upper sidebands (B_T ={' '}
                    <span className="font-mono font-semibold">
                      {(effectiveBtHz / 1000).toFixed(2)} kHz
                    </span>
                    ) exceed Nyquist and will alias.
                  </>
                ) : (
                  <>
                    2·fc + W ={' '}
                    <span className="font-mono font-semibold">
                      {(secondHarmonicEdge / 1000).toFixed(2)} kHz
                    </span>{' '}
                    approaches f_Nyquist ={' '}
                    <span className="font-mono font-semibold">
                      {(nyquistLimit / 1000).toFixed(1)} kHz
                    </span>{' '}
                    (fs = 96 kHz). Second-harmonic mixing products may fold if raised further.
                  </>
                )}
              </span>
            </div>
          </div>
        )}
      </header>

      <main className="flex-1 max-w-[1680px] w-full mx-auto p-4">{children}</main>
    </div>
  );
};
