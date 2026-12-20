import { SIMULATION_CONFIG } from '../../config/simulationConfig';
import { applyLinearPhaseFIR, designLowpassFIR } from '../filters';
import { peakAmplitude } from '../metrics';
import type {
  AngleDemodParams,
  AngleDemodResult,
  AngleModParams,
  AngleModResult,
  Signal,
} from '../types';
import { besselJ, harmonicsForPower } from './bessel';
import { demodulateAngle } from './demodulate';
import { computeAngleModMetrics } from './metrics';
import { modulateFM, modulatePM } from './modulate';

export { besselJ, harmonicsForPower };

/**
 * Full Angle Modulation pipeline (mirrors runModulation in src/dsp/modulation/index.ts):
 *   1. Low-pass filter input message to bandwidth W
 *   2. Normalize message so max|xn| = 1.0
 *   3. Modulate using FM or PM
 *   4. Compute angle modulation metrics (Carson BW, Bessel lines, NBFM NMSE, etc.)
 */
export function runAngleModulation(
  rawMessage: Signal,
  params: AngleModParams,
): AngleModResult {
  const { sampleRate } = rawMessage;
  const lpfKernel = designLowpassFIR(
    params.bandwidthHz,
    sampleRate,
    SIMULATION_CONFIG.FILTERS.MESSAGE_LPF_TAPS,
  );
  const filteredSamples = applyLinearPhaseFIR(rawMessage.samples, lpfKernel);

  const peak = peakAmplitude(filteredSamples);
  const normalizedMessage = new Float64Array(filteredSamples.length);
  if (peak > SIMULATION_CONFIG.METRICS.EPSILON) {
    for (let i = 0; i < filteredSamples.length; i++) {
      normalizedMessage[i] = filteredSamples[i] / peak;
    }
  }

  const messageSignal: Signal = {
    samples: normalizedMessage,
    sampleRate,
    meta: {
      ...rawMessage.meta,
      bandwidthHz: params.bandwidthHz,
    },
  };

  const modOutput =
    params.scheme === 'FM'
      ? modulateFM(
          normalizedMessage,
          sampleRate,
          params.carrierFreqHz,
          params.carrierAmp,
          params.freqDeviationHz,
        )
      : modulatePM(
          normalizedMessage,
          sampleRate,
          params.carrierFreqHz,
          params.carrierAmp,
          params.phaseDeviationRad,
        );

  const metrics = computeAngleModMetrics({
    params,
    modulatedSamples: modOutput.modulated.samples,
    phaseDeviationRad: modOutput.phaseDeviationRad,
    sampleRate,
  });

  return {
    messageSignal,
    normalizedMessage,
    modulatedSignal: modOutput.modulated,
    instantaneousFreqHz: modOutput.instantaneousFreqHz,
    metrics,
  };
}

/**
 * Full Angle Demodulation pipeline.
 */
export function runAngleDemodulation(
  modResult: AngleModResult,
  params: AngleDemodParams,
): AngleDemodResult {
  return demodulateAngle(modResult, params);
}
