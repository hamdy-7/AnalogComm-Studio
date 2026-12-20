import { SIMULATION_CONFIG } from '../../config/simulationConfig';
import { applyLinearPhaseFIR, designBandpassFIR } from '../filters';
import { peakAmplitude } from '../metrics';
import type { DemodulationResult, PilotRecoveryMethod, Signal } from '../types';
import { demodulateCoherent } from './coherent';

/**
 * Recovers a unit-amplitude coherent carrier reference from a signal containing
 * a pilot tone alpha * Ac * cos(2*pi*fc*t).
 *
 * Two methods:
 * 1. Narrowband BPF ('bpf'):
 *    Extracts spectral line at fc via high-Q linear-phase BPF (fc +/- 180 Hz)
 *    and normalizes to unit peak amplitude.
 * 2. Second-Order Digital Phase-Locked Loop ('pll'):
 *    Tracks phase & frequency of the BPF-conditioned pilot via:
 *      e[n]     = -p[n] * sin(theta[n])
 *      v[n]     = Kp * e[n] + integrator
 *      theta[n+1] = theta[n] + omega_0 + v[n]
 *    outputting clean constant-envelope cos(theta[n]).
 */
export function recoverPilotCarrier(
  modulated: Signal,
  method: PilotRecoveryMethod = 'bpf',
): {
  recoveredCarrier: Float64Array;
  pilotPresent: boolean;
} {
  const { samples, sampleRate, meta } = modulated;
  const fc = meta.carrierFreqHz ?? SIMULATION_CONFIG.CARRIER_FREQ.DEFAULT_HZ;
  const halfBw = SIMULATION_CONFIG.FILTERS.PILOT_BPF_HALF_BW_HZ;

  const bpfKernel = designBandpassFIR(
    fc - halfBw,
    fc + halfBw,
    sampleRate,
    SIMULATION_CONFIG.FILTERS.PILOT_BPF_TAPS,
  );
  const pilotTone = applyLinearPhaseFIR(samples, bpfKernel);

  // Measure RMS of extracted pilot tone vs total signal RMS
  let pilotSq = 0;
  let totalSq = 0;
  for (let i = 0; i < samples.length; i++) {
    pilotSq += pilotTone[i] * pilotTone[i];
    totalSq += samples[i] * samples[i];
  }
  const pilotRms = Math.sqrt(pilotSq / Math.max(1, samples.length));
  const totalRms = Math.sqrt(totalSq / Math.max(1, samples.length));
  const pilotPresent = pilotRms > totalRms * 0.015 && pilotRms > 1e-5;

  const peak = peakAmplitude(pilotTone);
  const normPilot = new Float64Array(samples.length);
  if (peak > 1e-7) {
    // Normalize using RMS*sqrt(2) so steady-state sinusoidal amplitude = 1.0
    const ampScale = Math.max(pilotRms * Math.SQRT2, 1e-7);
    for (let i = 0; i < samples.length; i++) {
      normPilot[i] = pilotTone[i] / ampScale;
    }
  }

  if (method === 'bpf') {
    return { recoveredCarrier: normPilot, pilotPresent };
  }

  // Second-Order Type-2 Digital PLL locking onto normPilot
  const bwNorm = (2 * Math.PI * SIMULATION_CONFIG.PLL.LOOP_BW_HZ) / sampleRate;
  const zeta = SIMULATION_CONFIG.PLL.DAMPING_FACTOR;
  const denom = 1 + 2 * zeta * bwNorm + bwNorm * bwNorm;
  // Loop filter gains for K_d = 0.5 (since cos * -sin = -0.5 * sin(phase_err))
  const kd = 0.5;
  const kp = ((4 * zeta * bwNorm) / denom) / kd;
  const ki = ((4 * bwNorm * bwNorm) / denom) / kd;

  const omega0 = (2 * Math.PI * fc) / sampleRate;
  const pllCarrier = new Float64Array(samples.length);
  let theta = 0;
  let integrator = 0;

  for (let i = 0; i < samples.length; i++) {
    pllCarrier[i] = Math.cos(theta);
    const phaseError = -normPilot[i] * Math.sin(theta);
    integrator += ki * phaseError;
    const freqAdj = kp * phaseError + integrator;
    theta += omega0 + freqAdj;
    if (theta > Math.PI * 2) theta -= Math.PI * 2;
    else if (theta < -Math.PI * 2) theta += Math.PI * 2;
  }

  return { recoveredCarrier: pllCarrier, pilotPresent };
}

/**
 * Pilot-Carrier Demodulator: recovers carrier via BPF or PLL, then runs
 * synchronous product detection + LPF(W).
 */
export function demodulateWithPilotCarrier(
  modulated: Signal,
  originalMessage: Float64Array,
  method: PilotRecoveryMethod,
  phaseErrorDeg = 0,
): DemodulationResult {
  const { recoveredCarrier, pilotPresent } = recoverPilotCarrier(modulated, method);

  if (!pilotPresent) {
    // No pilot carrier present -> product with zero LO yields zero output (fail cleanly)
    const zeros = new Float64Array(modulated.samples.length);
    return {
      recoveredSignal: {
        samples: zeros,
        sampleRate: modulated.sampleRate,
        meta: {
          bandwidthHz: modulated.meta.bandwidthHz,
          label: `Pilot Coherent (${method.toUpperCase()})`,
        },
      },
      alignedRecovered: zeros,
      recoveredCarrier,
      correlation: 0,
      nmse: 1,
    };
  }

  // Apply optional manual phase offset perturbation to study sensitivity if desired
  let loSignal = recoveredCarrier;
  if (Math.abs(phaseErrorDeg) > 0.01) {
    const phiRad = (phaseErrorDeg * Math.PI) / 180;
    const shifted = new Float64Array(recoveredCarrier.length);
    const fc = modulated.meta.carrierFreqHz ?? SIMULATION_CONFIG.CARRIER_FREQ.DEFAULT_HZ;
    const omegaC = (2 * Math.PI * fc) / modulated.sampleRate;
    for (let i = 0; i < shifted.length; i++) {
      // Shift recovered cosine by phi: cos(wt)*cos(phi) - sin(wt)*sin(phi)
      shifted[i] =
        recoveredCarrier[i] * Math.cos(phiRad) -
        Math.sin(omegaC * i) * Math.sin(phiRad);
    }
    loSignal = shifted;
  }

  const res = demodulateCoherent(modulated, originalMessage, {
    phaseErrorDeg: 0,
    freqErrorHz: 0,
    customLoSignal: loSignal,
  });

  return {
    ...res,
    recoveredCarrier,
  };
}
