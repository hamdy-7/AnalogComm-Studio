import type { Signal } from '../types';

/**
 * Generates Double-Sideband Suppressed Carrier (DSB-SC), with optional Pilot Carrier.
 *
 * Equation (DSB-SC):
 *   u(t) = Ac * x(t) * cos(2*pi*fc*t)
 * With Pilot Carrier (DSB+PC):
 *   u(t) = Ac * [x(t) + alpha] * cos(2*pi*fc*t),   alpha = Ap / Ac
 */
export function modulateDSBSC(
  message: Float64Array,
  sampleRate: number,
  carrierFreqHz: number,
  carrierAmp: number,
  options?: { includePilot?: boolean; pilotRatio?: number },
): {
  modulated: Signal;
  envelope: Float64Array;
  rectifiedEnvelope: Float64Array;
} {
  const n = message.length;
  const out = new Float64Array(n);
  const envelope = new Float64Array(n);
  const rectifiedEnvelope = new Float64Array(n);
  const omegaC = (2 * Math.PI * carrierFreqHz) / sampleRate;
  const pilot = options?.includePilot ? (options.pilotRatio ?? 0) : 0;

  for (let i = 0; i < n; i++) {
    const env = carrierAmp * (message[i] + pilot);
    envelope[i] = env;
    rectifiedEnvelope[i] = Math.abs(env);
    out[i] = env * Math.cos(omegaC * i);
  }

  return {
    modulated: {
      samples: out,
      sampleRate,
      meta: {
        scheme: 'DSB-SC',
        carrierFreqHz,
        carrierAmp,
        pilotRatio: pilot,
        label: pilot > 0 ? 'DSB+PC' : 'DSB-SC',
      },
    },
    envelope,
    rectifiedEnvelope,
  };
}
