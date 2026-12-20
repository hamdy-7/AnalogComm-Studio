import React from 'react';
import type {
  AngleDemodType,
  AngleScheme,
  DemodulatorType,
  Phase1ModulationScheme,
} from '../../dsp/types';

interface BlockDiagramProps {
  mode: 'modulation' | 'demodulation';
  scheme: Phase1ModulationScheme | AngleScheme | 'superhet' | 'stereo-mpx';
  detector?: DemodulatorType | AngleDemodType;
  bandwidthHz: number;
  carrierFreqHz: number;
  modIndex: number;
  vestigeHz: number;
  includePilot: boolean;
  pilotRatio: number;
  phaseErrorDeg?: number;
  freqErrorHz?: number;
  rcMs?: number;
  ifFreqHz?: number;
  loFreqHz?: number;
  agcEnabled?: boolean;
  stereoMode?: 'stereo' | 'mono';
  stereoIndicator?: boolean;
}

export const BlockDiagram: React.FC<BlockDiagramProps> = ({
  mode,
  scheme,
  detector = 'coherent',
  bandwidthHz,
  carrierFreqHz,
  modIndex,
  vestigeHz,
  includePilot,
  pilotRatio,
  phaseErrorDeg = 0,
  freqErrorHz = 0,
  rcMs = 0.25,
  ifFreqHz = 6000,
  loFreqHz = 18000,
  agcEnabled = true,
  stereoMode = 'stereo',
  stereoIndicator = true,
}) => {
  const fcKhz = (carrierFreqHz / 1000).toFixed(1);
  const wKhz = (bandwidthHz / 1000).toFixed(1);

  if (scheme === 'superhet') {
    const ifKhz = (ifFreqHz / 1000).toFixed(1);
    const loKhz = (loFreqHz / 1000).toFixed(1);
    return (
      <div className="rounded-xl bg-surface border border-borderline px-4 py-3 shadow-lg shadow-black/25">
        <div className="flex items-center justify-between mb-2">
          <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
            Superheterodyne Receiver Chain —{' '}
            <span className="text-cyan-300">RF → Mixer → IF → Detector → AGC</span>
          </span>
          <span className="text-[11px] font-mono text-slate-400">
            fc = {fcKhz} kHz · f_LO = {loKhz} kHz · f_IF = {ifKhz} kHz
          </span>
        </div>
        <svg
          viewBox="0 0 880 110"
          className="w-full h-[96px] select-none"
          role="img"
          aria-label="Superheterodyne receiver block diagram"
        >
          <rect x="12" y="20" width="135" height="50" rx="8" fill="#0B1220" stroke="#22D3EE" strokeWidth="1.5" />
          <text x="79" y="42" textAnchor="middle" fill="#E2E8F0" fontSize="11" fontFamily="monospace">RF Preselector</text>
          <text x="79" y="58" textAnchor="middle" fill="#22D3EE" fontSize="10" fontFamily="monospace">BPF @ {fcKhz}k</text>
          <line x1="147" y1="45" x2="190" y2="45" stroke="#64748B" strokeWidth="1.5" />
          <rect x="190" y="20" width="145" height="50" rx="8" fill="#0B1220" stroke="#F59E0B" strokeWidth="1.5" />
          <text x="262" y="42" textAnchor="middle" fill="#FDE68A" fontSize="11" fontFamily="monospace">Mixer × LO</text>
          <text x="262" y="58" textAnchor="middle" fill="#94A3B8" fontSize="10" fontFamily="monospace">f_LO = {loKhz}k</text>
          <line x1="335" y1="45" x2="378" y2="45" stroke="#64748B" strokeWidth="1.5" />
          <rect x="378" y="20" width="145" height="50" rx="8" fill="#0B1220" stroke="#A78BFA" strokeWidth="1.5" />
          <text x="450" y="42" textAnchor="middle" fill="#E2E8F0" fontSize="11" fontFamily="monospace">IF Amplifier</text>
          <text x="450" y="58" textAnchor="middle" fill="#A78BFA" fontSize="10" fontFamily="monospace">BPF @ {ifKhz}k</text>
          <line x1="523" y1="45" x2="566" y2="45" stroke="#64748B" strokeWidth="1.5" />
          <rect x="566" y="20" width="145" height="50" rx="8" fill="#0B1220" stroke="#10B981" strokeWidth="1.5" />
          <text x="638" y="42" textAnchor="middle" fill="#A7F3D0" fontSize="11" fontFamily="monospace">Envelope Det.</text>
          <text x="638" y="58" textAnchor="middle" fill="#94A3B8" fontSize="10" fontFamily="monospace">|z(t)| + LPF</text>
          <line x1="711" y1="45" x2="748" y2="45" stroke="#64748B" strokeWidth="1.5" />
          <rect x="748" y="20" width="118" height="50" rx="8" fill="#0B1220" stroke={agcEnabled ? '#10B981' : '#475569'} strokeWidth="1.5" strokeDasharray={agcEnabled ? undefined : '4 3'} />
          <text x="807" y="42" textAnchor="middle" fill="#E2E8F0" fontSize="11" fontFamily="monospace">AGC Loop</text>
          <text x="807" y="58" textAnchor="middle" fill={agcEnabled ? '#10B981' : '#64748B'} fontSize="10" fontFamily="monospace">{agcEnabled ? 'ACTIVE' : 'BYPASSED'}</text>
          <path d="M 807 70 L 807 95 L 450 95 L 450 70" fill="none" stroke={agcEnabled ? '#10B981' : '#475569'} strokeWidth="1.2" strokeDasharray="4 3" />
        </svg>
      </div>
    );
  }

  if (scheme === 'stereo-mpx') {
    const isStereo = stereoMode === 'stereo' && stereoIndicator;
    return (
      <div className="rounded-xl bg-surface border border-borderline px-4 py-3 shadow-lg shadow-black/25">
        <div className="flex items-center justify-between mb-2">
          <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
            FM Stereo MPX Receiver —{' '}
            <span className={isStereo ? 'text-emerald-300' : 'text-amber-300'}>
              {isStereo ? 'STEREO MATRIX' : 'MONO FALLBACK'}
            </span>
          </span>
          <span className="text-[11px] font-mono text-slate-400">
            Pilot 19 kHz → ×2 → 38 kHz · φ = {phaseErrorDeg.toFixed(0)}°
          </span>
        </div>
        <svg
          viewBox="0 0 880 120"
          className="w-full h-[106px] select-none"
          role="img"
          aria-label="FM stereo multiplex receiver block diagram"
        >
          <rect x="12" y="35" width="110" height="50" rx="8" fill="#0B1220" stroke="#22D3EE" strokeWidth="1.5" />
          <text x="67" y="57" textAnchor="middle" fill="#E2E8F0" fontSize="11" fontFamily="monospace">MPX x_b(t)</text>
          <text x="67" y="73" textAnchor="middle" fill="#22D3EE" fontSize="10" fontFamily="monospace">0–53 kHz</text>

          <line x1="122" y1="60" x2="165" y2="25" stroke="#64748B" strokeWidth="1.5" />
          <line x1="122" y1="60" x2="165" y2="60" stroke="#64748B" strokeWidth="1.5" />
          <line x1="122" y1="60" x2="165" y2="95" stroke="#64748B" strokeWidth="1.5" />

          <rect x="165" y="6" width="180" height="36" rx="7" fill="#0B1220" stroke="#10B981" strokeWidth="1.5" />
          <text x="255" y="28" textAnchor="middle" fill="#A7F3D0" fontSize="10" fontFamily="monospace">LPF 15 kHz → (L + R)</text>

          <rect x="165" y="44" width="180" height="34" rx="7" fill="#0B1220" stroke="#F59E0B" strokeWidth="1.5" />
          <text x="255" y="65" textAnchor="middle" fill="#FDE68A" fontSize="10" fontFamily="monospace">BPF 19k → (·)² → BPF 38k</text>

          <rect x="165" y="82" width="180" height="34" rx="7" fill="#0B1220" stroke="#A78BFA" strokeWidth="1.5" />
          <text x="255" y="103" textAnchor="middle" fill="#E2E8F0" fontSize="10" fontFamily="monospace">BPF 23–53 kHz (L − R)</text>

          <line x1="345" y1="61" x2="405" y2="85" stroke="#F59E0B" strokeWidth="1.3" />
          <line x1="345" y1="99" x2="405" y2="99" stroke="#A78BFA" strokeWidth="1.5" />

          <rect x="405" y="72" width="185" height="42" rx="8" fill="#0B1220" stroke={isStereo ? '#A78BFA' : '#475569'} strokeWidth="1.5" />
          <text x="497" y="91" textAnchor="middle" fill="#E2E8F0" fontSize="10" fontFamily="monospace">Mixer + LPF 15k</text>
          <text x="497" y="106" textAnchor="middle" fill="#94A3B8" fontSize="9.5" fontFamily="monospace">(L − R)·cos(φ)</text>

          <line x1="345" y1="24" x2="640" y2="42" stroke="#10B981" strokeWidth="1.5" />
          <line x1="590" y1="93" x2="640" y2="75" stroke="#A78BFA" strokeWidth="1.5" />

          <rect x="640" y="25" width="225" height="68" rx="8" fill="#0B1220" stroke="#22D3EE" strokeWidth="1.5" />
          <text x="752" y="48" textAnchor="middle" fill="#E2E8F0" fontSize="11" fontFamily="monospace">Stereo Matrix (± / 2)</text>
          <text x="752" y="66" textAnchor="middle" fill="#22D3EE" fontSize="10" fontFamily="monospace">
            {isStereo ? 'L = (Σ+Δ)/2 · R = (Σ−Δ)/2' : 'Mono: L = R = (L+R)/2'}
          </text>
          <text x="752" y="82" textAnchor="middle" fill={stereoIndicator ? '#10B981' : '#F43F5E'} fontSize="9.5" fontFamily="monospace">
            Pilot: {stereoIndicator ? 'DETECTED' : 'NO PILOT'}
          </text>
        </svg>
      </div>
    );
  }

  if (scheme === 'FM' || scheme === 'PM') {
    const isFm = scheme === 'FM';
    const detLabel =
      detector === 'slope-envelope' ? 'Diff + Envelope' : 'Ideal Discriminator';
    return (
      <div className="rounded-xl bg-surface border border-borderline px-4 py-3 shadow-lg shadow-black/25">
        <div className="flex items-center justify-between mb-2">
          <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
            Angle Modulation &amp; Demodulation Path —{' '}
            <span className="text-amber-300">{scheme}</span>
          </span>
          <span className="text-[11px] font-mono text-slate-400">
            fs = 96.0 kHz · W = {wKhz} kHz · fc = {fcKhz} kHz
          </span>
        </div>
        <svg
          viewBox="0 0 880 100"
          className="w-full h-[90px] select-none"
          role="img"
          aria-label="Angle modulation and demodulation signal flow block diagram"
        >
          <rect x="16" y="25" width="120" height="50" rx="8" fill="#0B1220" stroke="#22D3EE" strokeWidth="1.5" />
          <text x="76" y="47" textAnchor="middle" fill="#E2E8F0" fontSize="11" fontFamily="monospace">Message</text>
          <text x="76" y="63" textAnchor="middle" fill="#22D3EE" fontSize="10" fontFamily="monospace">xn(t) · {wKhz}k</text>
          <line x1="136" y1="50" x2="180" y2="50" stroke="#64748B" strokeWidth="1.5" />
          <rect x="180" y="25" width="165" height="50" rx="8" fill="#0B1220" stroke="#F59E0B" strokeWidth="1.5" />
          <text x="262" y="47" textAnchor="middle" fill="#FDE68A" fontSize="11" fontFamily="monospace">
            {isFm ? 'Integrator + VCO' : 'Phase Modulator'}
          </text>
          <text x="262" y="63" textAnchor="middle" fill="#94A3B8" fontSize="10" fontFamily="monospace">
            {isFm ? 'phi = 2pi*df*int xn' : 'phi = dphi * xn'}
          </text>
          <line x1="345" y1="50" x2="390" y2="50" stroke="#64748B" strokeWidth="1.5" />
          <rect x="390" y="25" width="145" height="50" rx="8" fill="#0B1220" stroke="#A78BFA" strokeWidth="1.5" />
          <text x="462" y="47" textAnchor="middle" fill="#E2E8F0" fontSize="11" fontFamily="monospace">u(t) RF Signal</text>
          <text x="462" y="63" textAnchor="middle" fill="#A78BFA" fontSize="10" fontFamily="monospace">Ac cos(wct+phi)</text>
          <line x1="535" y1="50" x2="580" y2="50" stroke="#64748B" strokeWidth="1.5" />
          <rect x="580" y="25" width="155" height="50" rx="8" fill="#0B1220" stroke="#10B981" strokeWidth="1.5" />
          <text x="657" y="47" textAnchor="middle" fill="#A7F3D0" fontSize="11" fontFamily="monospace">{detLabel}</text>
          <text x="657" y="63" textAnchor="middle" fill="#94A3B8" fontSize="10" fontFamily="monospace">
            {isFm ? 'd phi / dt' : 'unwrap(phi)'}
          </text>
          <line x1="735" y1="50" x2="775" y2="50" stroke="#64748B" strokeWidth="1.5" />
          <rect x="775" y="25" width="90" height="50" rx="8" fill="#0B1220" stroke="#10B981" strokeWidth="1.5" />
          <text x="820" y="47" textAnchor="middle" fill="#E2E8F0" fontSize="11" fontFamily="monospace">y(t)</text>
          <text x="820" y="63" textAnchor="middle" fill="#10B981" fontSize="10" fontFamily="monospace">Recovered</text>
        </svg>
      </div>
    );
  }

  if (mode === 'modulation') {
    const isAm = scheme === 'AM';
    const isSsb = scheme === 'SSB-USB' || scheme === 'SSB-LSB';
    const isVsb = scheme === 'VSB';
    const showPilotBranch = !isAm && includePilot && pilotRatio > 0;

    return (
      <div className="rounded-xl bg-surface border border-borderline px-4 py-3 shadow-lg shadow-black/25">
        <div className="flex items-center justify-between mb-2">
          <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
            Active Transmitter Signal Path — <span className="text-amber-300">{scheme}</span>
          </span>
          <span className="text-[11px] font-mono text-slate-400">
            fs = 96.0 kHz · W = {wKhz} kHz · fc = {fcKhz} kHz
          </span>
        </div>

        <svg
          viewBox="0 0 880 120"
          className="w-full h-[106px] select-none"
          role="img"
          aria-label="Modulation signal flow block diagram"
        >
          <defs>
            <marker
              id="arrowCyan"
              markerWidth="7"
              markerHeight="7"
              refX="6"
              refY="3.5"
              orient="auto"
            >
              <polygon points="0 0, 7 3.5, 0 7" fill="#22D3EE" />
            </marker>
            <marker
              id="arrowAmber"
              markerWidth="7"
              markerHeight="7"
              refX="6"
              refY="3.5"
              orient="auto"
            >
              <polygon points="0 0, 7 3.5, 0 7" fill="#F59E0B" />
            </marker>
          </defs>

          {/* Source -> LPF(W) -> Norm */}
          <rect x="8" y="34" width="102" height="44" rx="8" fill="#0B111E" stroke="#22D3EE" strokeWidth="1.5" />
          <text x="59" y="53" textAnchor="middle" fill="#E2E8F0" fontSize="11" fontWeight="600">Message x(t)</text>
          <text x="59" y="68" textAnchor="middle" fill="#22D3EE" fontSize="10" fontFamily="JetBrains Mono">Baseband</text>

          <line x1="110" y1="56" x2="144" y2="56" stroke="#22D3EE" strokeWidth="1.8" markerEnd="url(#arrowCyan)" />

          <rect x="148" y="34" width="112" height="44" rx="8" fill="#0B111E" stroke="#22D3EE" strokeWidth="1.5" />
          <text x="204" y="53" textAnchor="middle" fill="#E2E8F0" fontSize="11" fontWeight="600">FIR LPF</text>
          <text x="204" y="68" textAnchor="middle" fill="#22D3EE" fontSize="10" fontFamily="JetBrains Mono">W = {wKhz} kHz</text>

          <line x1="260" y1="56" x2="294" y2="56" stroke="#22D3EE" strokeWidth="1.8" markerEnd="url(#arrowCyan)" />

          {/* Branching stage depending on scheme */}
          <rect
            x="298"
            y="26"
            width="156"
            height="60"
            rx="8"
            fill="#121B2E"
            stroke={isAm ? '#F59E0B' : isSsb ? '#A78BFA' : '#22D3EE'}
            strokeWidth="1.6"
          />
          <text x="376" y="48" textAnchor="middle" fill="#F1F5F9" fontSize="11" fontWeight="600">
            {isAm
              ? 'Normalize & Bias'
              : isSsb
                ? `Hilbert H(f) = -j·sgn(f)`
                : 'Gain Normalize'}
          </text>
          <text x="376" y="66" textAnchor="middle" fill="#94A3B8" fontSize="10" fontFamily="JetBrains Mono">
            {isAm
              ? `1 + m·xn(t), m=${modIndex.toFixed(2)}`
              : isSsb
                ? `x(t) & x̂(t) (${scheme.slice(4)})`
                : 'Peak |x(t)| = 1.0'}
          </text>

          <line x1="454" y1="56" x2="494" y2="56" stroke="#F59E0B" strokeWidth="1.8" markerEnd="url(#arrowAmber)" />

          {/* Product Modulator */}
          <circle cx="518" cy="56" r="20" fill="#0B111E" stroke="#F59E0B" strokeWidth="1.8" />
          <text x="518" y="61" textAnchor="middle" fill="#FBBF24" fontSize="18" fontWeight="700">×</text>

          {/* Local Oscillator feeding mixer */}
          <rect x="462" y="92" width="112" height="24" rx="6" fill="#182235" stroke="#F59E0B" strokeWidth="1.1" />
          <text x="518" y="108" textAnchor="middle" fill="#FCD34D" fontSize="10" fontFamily="JetBrains Mono">
            Ac cos(2π·{fcKhz}k·t)
          </text>
          <line x1="518" y1="92" x2="518" y2="78" stroke="#F59E0B" strokeWidth="1.4" markerEnd="url(#arrowAmber)" />

          <line x1="538" y1="56" x2="584" y2="56" stroke="#F59E0B" strokeWidth="1.8" markerEnd="url(#arrowAmber)" />

          {/* Optional Stage: VSB Shaping or Pilot Summing */}
          <rect
            x="588"
            y="28"
            width="148"
            height="56"
            rx="8"
            fill={isVsb || showPilotBranch ? '#141E33' : '#0B111E'}
            stroke={isVsb || showPilotBranch ? '#F59E0B' : '#26344D'}
            strokeWidth={isVsb || showPilotBranch ? '1.6' : '1'}
            strokeDasharray={isVsb || showPilotBranch ? undefined : '4 3'}
          />
          <text x="662" y="51" textAnchor="middle" fill={isVsb || showPilotBranch ? '#F8FAFC' : '#64748B'} fontSize="11" fontWeight="600">
            {isVsb
              ? 'VSB Filter H(f)'
              : showPilotBranch
                ? 'Pilot Adder (+PC)'
                : isSsb
                  ? 'Sideband Sum'
                  : 'Direct RF Out'}
          </text>
          <text x="662" y="68" textAnchor="middle" fill={isVsb || showPilotBranch ? '#FBBF24' : '#64748B'} fontSize="10" fontFamily="JetBrains Mono">
            {isVsb
              ? `fa = ${(vestigeHz / 1000).toFixed(2)} kHz`
              : showPilotBranch
                ? `α = ${pilotRatio.toFixed(2)}`
                : 'Bypassed'}
          </text>

          <line x1="736" y1="56" x2="770" y2="56" stroke="#F59E0B" strokeWidth="1.8" markerEnd="url(#arrowAmber)" />

          <rect x="774" y="34" width="98" height="44" rx="8" fill="#0B111E" stroke="#F59E0B" strokeWidth="1.6" />
          <text x="823" y="53" textAnchor="middle" fill="#FDE68A" fontSize="11" fontWeight="600">u(t) Output</text>
          <text x="823" y="68" textAnchor="middle" fill="#F59E0B" fontSize="10" fontFamily="JetBrains Mono">
            {scheme}
          </text>
        </svg>
      </div>
    );
  }

  // Demodulation Block Diagram
  const isEnv = detector === 'envelope-ideal' || detector === 'envelope-diode-rc';
  const isPilot = detector === 'pilot-coherent';

  return (
    <div className="rounded-xl bg-surface border border-borderline px-4 py-3 shadow-lg shadow-black/25">
      <div className="flex items-center justify-between mb-2">
        <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
          Active Receiver Path — <span className="text-emerald-300">{scheme}</span> →{' '}
          <span className="text-cyan-300">{detector}</span>
        </span>
        <span className="text-[11px] font-mono text-slate-400">
          {isEnv
            ? detector === 'envelope-diode-rc'
              ? `RC = ${rcMs.toFixed(2)} ms`
              : 'Analytic |z(t)|'
            : isPilot
              ? `Pilot α = ${pilotRatio.toFixed(2)}`
              : `φ = ${phaseErrorDeg}° · Δf = ${freqErrorHz} Hz`}
        </span>
      </div>

      <svg
        viewBox="0 0 880 120"
        className="w-full h-[106px] select-none"
        role="img"
        aria-label="Demodulation signal flow block diagram"
      >
        <defs>
          <marker id="arrowAmberD" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto">
            <polygon points="0 0, 7 3.5, 0 7" fill="#F59E0B" />
          </marker>
          <marker id="arrowGreenD" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto">
            <polygon points="0 0, 7 3.5, 0 7" fill="#10B981" />
          </marker>
        </defs>

        <rect x="8" y="34" width="126" height="44" rx="8" fill="#0B111E" stroke="#F59E0B" strokeWidth="1.5" />
        <text x="71" y="53" textAnchor="middle" fill="#FDE68A" fontSize="11" fontWeight="600">Modulated u(t)</text>
        <text x="71" y="68" textAnchor="middle" fill="#F59E0B" fontSize="10" fontFamily="JetBrains Mono">
          {scheme}{includePilot && scheme !== 'AM' ? '+PC' : ''}
        </text>

        <line x1="134" y1="56" x2="180" y2="56" stroke="#F59E0B" strokeWidth="1.8" markerEnd="url(#arrowAmberD)" />

        {isEnv ? (
          <>
            <rect x="184" y="26" width="236" height="60" rx="8" fill="#121B2E" stroke="#10B981" strokeWidth="1.6" />
            <text x="302" y="50" textAnchor="middle" fill="#F1F5F9" fontSize="11.5" fontWeight="600">
              {detector === 'envelope-ideal' ? 'Analytic Envelope |u + j·û|' : 'Diode Rectifier + RC Decay'}
            </text>
            <text x="302" y="68" textAnchor="middle" fill="#6EE7B7" fontSize="10" fontFamily="JetBrains Mono">
              {detector === 'envelope-ideal' ? 'Non-coherent sqrt(u² + û²)' : `RC = ${rcMs.toFixed(2)} ms`}
            </text>

            <line x1="420" y1="56" x2="480" y2="56" stroke="#10B981" strokeWidth="1.8" markerEnd="url(#arrowGreenD)" />

            <rect x="484" y="34" width="176" height="44" rx="8" fill="#0B111E" stroke="#10B981" strokeWidth="1.5" />
            <text x="572" y="53" textAnchor="middle" fill="#E2E8F0" fontSize="11" fontWeight="600">DC Removal & Scale</text>
            <text x="572" y="68" textAnchor="middle" fill="#34D399" fontSize="10" fontFamily="JetBrains Mono">y(t) - E[y(t)]</text>
          </>
        ) : (
          <>
            <circle cx="206" cy="56" r="20" fill="#0B111E" stroke="#10B981" strokeWidth="1.8" />
            <text x="206" y="61" textAnchor="middle" fill="#34D399" fontSize="18" fontWeight="700">×</text>

            <rect
              x="146"
              y="90"
              width="210"
              height="26"
              rx="6"
              fill="#182235"
              stroke={isPilot ? '#A78BFA' : '#10B981'}
              strokeWidth="1.2"
            />
            <text x="251" y="107" textAnchor="middle" fill={isPilot ? '#DDD6FE' : '#6EE7B7'} fontSize="10" fontFamily="JetBrains Mono">
              {isPilot
                ? `Pilot Recovery (BPF/PLL @ ${fcKhz}k)`
                : `LO cos(2π(${fcKhz}k+${freqErrorHz})t + ${phaseErrorDeg}°)`}
            </text>
            <line x1="206" y1="90" x2="206" y2="78" stroke="#10B981" strokeWidth="1.4" markerEnd="url(#arrowGreenD)" />

            <line x1="226" y1="56" x2="296" y2="56" stroke="#10B981" strokeWidth="1.8" markerEnd="url(#arrowGreenD)" />

            <rect x="300" y="28" width="174" height="56" rx="8" fill="#121B2E" stroke="#10B981" strokeWidth="1.6" />
            <text x="387" y="50" textAnchor="middle" fill="#F1F5F9" fontSize="11" fontWeight="600">FIR Low-Pass Filter</text>
            <text x="387" y="67" textAnchor="middle" fill="#6EE7B7" fontSize="10" fontFamily="JetBrains Mono">
              Cutoff W = {wKhz} kHz
            </text>

            <line x1="474" y1="56" x2="520" y2="56" stroke="#10B981" strokeWidth="1.8" markerEnd="url(#arrowGreenD)" />

            <rect x="524" y="34" width="136" height="44" rx="8" fill="#0B111E" stroke="#10B981" strokeWidth="1.4" />
            <text x="592" y="53" textAnchor="middle" fill="#E2E8F0" fontSize="11" fontWeight="600">DC Trim & Align</text>
            <text x="592" y="68" textAnchor="middle" fill="#34D399" fontSize="10" fontFamily="JetBrains Mono">Gain Match</text>
          </>
        )}

        <line x1="660" y1="56" x2="720" y2="56" stroke="#10B981" strokeWidth="1.8" markerEnd="url(#arrowGreenD)" />

        <rect x="724" y="34" width="146" height="44" rx="8" fill="#0B111E" stroke="#10B981" strokeWidth="1.7" />
        <text x="797" y="53" textAnchor="middle" fill="#A7F3D0" fontSize="11" fontWeight="600">Recovered ŷ(t)</text>
        <text x="797" y="68" textAnchor="middle" fill="#10B981" fontSize="10" fontFamily="JetBrains Mono">Audio + ρ / NMSE</text>
      </svg>
    </div>
  );
};
