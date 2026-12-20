import { hilbertTransform } from '../hilbert';
import type { Signal } from '../types';

/**
 * Generates Single-Sideband Modulation (USB or LSB) via the Phase-Shift (Hilbert) Method.
 *
 * Equations (SSB Phase-Shift Method):
 *   USB: u_USB(t) = Ac * x(t)*cos(2*pi*fc*t) - Ac * x_hat(t)*sin(2*pi*fc*t)
 *   LSB: u_LSB(t) = Ac * x(t)*cos(2*pi*fc*t) + Ac * x_hat(t)*sin(2*pi*fc*t)
 *   where x_hat(t) = H{x(t)} is the Hilbert transform of x(t).
 *
 * Optional Pilot Carrier (+ alpha * Ac * cos(2*pi*fc*t)) supports pilot recovery.
 */
export function modulateSSB(
  message: Float64Array,
  sampleRate: number,
  carrierFreqHz: number,
  carrierAmp: number,
  sideband: 'USB' | 'LSB',
  options?: { includePilot?: boolean; pilotRatio?: number },
): {
  modulated: Signal;
  hilbertMessage: Float64Array;
  envelope: Float64Array;
  rectifiedEnvelope: Float64Array;
} {
  const n = message.length;
  const xHat = hilbertTransform(message);
  const out = new Float64Array(n);
  const envelope = new Float64Array(n);
  const rectifiedEnvelope = new Float64Array(n);
  const omegaC = (2 * Math.PI * carrierFreqHz) / sampleRate;
  const sign = sideband === 'USB' ? -1.0 : 1.0;
  const pilot = options?.includePilot ? (options.pilotRatio ?? 0) : 0;

  for (let i = 0; i < n; i++) {
    const phase = omegaC * i;
    const inPhase = message[i] + pilot;
    const quad = xHat[i];
    out[i] = carrierAmp * (inPhase * Math.cos(phase) + sign * quad * Math.sin(phase));
    const instEnv = carrierAmp * Math.hypot(inPhase, quad);
    envelope[i] = instEnv;
    rectifiedEnvelope[i] = instEnv;
  }

  const scheme = sideband === 'USB' ? 'SSB-USB' : 'SSB-LSB';
  return {
    modulated: {
      samples: out,
      sampleRate,
      meta: {
        scheme,
        carrierFreqHz,
        carrierAmp,
        pilotRatio: pilot,
        label: pilot > 0 ? `${sideband}+PC` : `SSB-${sideband}`,
      },
    },
    hilbertMessage: xHat,
    envelope,
    rectifiedEnvelope,
  };
}
