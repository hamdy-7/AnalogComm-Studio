import { SIMULATION_CONFIG } from '../../config/simulationConfig';
import type { Signal } from '../types';

/**
 * Generates Conventional Amplitude Modulation (AM / DSB-LC).
 *
 * Equation (Conventional AM):
 *   u(t) = Ac * [1 + m * xn(t)] * cos(2*pi*fc*t)
 *   where xn(t) = x(t) / max_t |x(t)|
 *
 * Overmodulation occurs when m > 1, causing envelope phase reversals
 * (1 + m * xn(t) < 0) and distortion in envelope detectors.
 */
export function modulateAM(
  normalizedMessage: Float64Array,
  sampleRate: number,
  carrierFreqHz: number,
  carrierAmp: number,
  modIndex: number,
): {
  modulated: Signal;
  envelope: Float64Array;
  rectifiedEnvelope: Float64Array;
} {
  const n = normalizedMessage.length;
  const out = new Float64Array(n);
  const envelope = new Float64Array(n);
  const rectifiedEnvelope = new Float64Array(n);
  const omegaC = (2 * Math.PI * carrierFreqHz) / sampleRate;

  for (let i = 0; i < n; i++) {
    const env = carrierAmp * (1.0 + modIndex * normalizedMessage[i]);
    envelope[i] = env;
    rectifiedEnvelope[i] = Math.abs(env);
    out[i] = env * Math.cos(omegaC * i);
  }

  return {
    modulated: {
      samples: out,
      sampleRate,
      meta: {
        scheme: 'AM',
        carrierFreqHz,
        carrierAmp,
        modIndex,
        label: modIndex > SIMULATION_CONFIG.MOD_INDEX.OVERMOD_THRESHOLD
          ? 'AM (Overmodulated)'
          : 'AM (DSB-LC)',
      },
    },
    envelope,
    rectifiedEnvelope,
  };
}
