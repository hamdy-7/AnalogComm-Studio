import { applyVsbShaping, evaluateVsbTransfer } from '../filters';
import { computeAnalyticEnvelope } from '../hilbert';
import type { Signal, VsbFilterAnalysis } from '../types';
import { modulateDSBSC } from './dsbSc';

export { evaluateVsbTransfer };

/**
 * Generates Vestigial Sideband (VSB) Modulation.
 *
 * Equation (VSB Spectral Shaping):
 *   u_VSB(t) = F^{-1}{ H_VSB(f) * F{ Ac * x(t) * cos(2*pi*fc*t) } }
 * where H_VSB(f) satisfies the vestigial symmetry no-distortion condition:
 *   H_VSB(f - fc) + H_VSB(f + fc) = 1   for |f| <= W.
 */
export function modulateVSB(
  message: Float64Array,
  sampleRate: number,
  carrierFreqHz: number,
  carrierAmp: number,
  bandwidthHz: number,
  vestigeHz: number,
  options?: { includePilot?: boolean; pilotRatio?: number },
): {
  modulated: Signal;
  vsbAnalysis: VsbFilterAnalysis;
  envelope: Float64Array;
  rectifiedEnvelope: Float64Array;
} {
  const { modulated: dsb } = modulateDSBSC(
    message,
    sampleRate,
    carrierFreqHz,
    carrierAmp,
  );
  const { filtered, analysis } = applyVsbShaping(
    dsb.samples,
    sampleRate,
    carrierFreqHz,
    bandwidthHz,
    vestigeHz,
  );

  const pilot = options?.includePilot ? (options.pilotRatio ?? 0) : 0;
  if (pilot > 0) {
    const omegaC = (2 * Math.PI * carrierFreqHz) / sampleRate;
    for (let i = 0; i < filtered.length; i++) {
      filtered[i] += pilot * carrierAmp * Math.cos(omegaC * i);
    }
  }

  const { envelope } = computeAnalyticEnvelope(filtered);

  return {
    modulated: {
      samples: filtered,
      sampleRate,
      meta: {
        scheme: 'VSB',
        carrierFreqHz,
        carrierAmp,
        bandwidthHz,
        vestigeHz,
        pilotRatio: pilot,
        label: pilot > 0 ? 'VSB+PC' : 'VSB',
      },
    },
    vsbAnalysis: analysis,
    envelope,
    rectifiedEnvelope: envelope,
  };
}
