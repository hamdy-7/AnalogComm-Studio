import { SIMULATION_CONFIG } from '../../config/simulationConfig';
import { applyLinearPhaseFIR, designLowpassFIR } from '../filters';
import { computeModulationMetrics } from '../metrics';
import type { ModulationParams, ModulationResult, Signal } from '../types';
import { modulateAM } from './am';
import { modulateDSBSC } from './dsbSc';
import { modulateSSB } from './ssb';
import { modulateVSB } from './vsb';

/**
 * Full Modulation Lab pipeline:
 *   1. Low-pass filter input message to bandwidth W (windowed-sinc linear-phase FIR)
 *   2. Normalize message peak |xn(t)| <= 1 (exact textbook xn = x / max|x| for AM)
 *   3. Modulate using selected scheme (AM, DSB-SC, SSB-USB, SSB-LSB, VSB)
 *   4. Compute measured & theoretical power, efficiency, bandwidth, and spectral lines
 */
export function runModulation(
  rawMessage: Signal,
  params: ModulationParams,
): ModulationResult {
  const { sampleRate } = rawMessage;
  const lpfKernel = designLowpassFIR(
    params.bandwidthHz,
    sampleRate,
    SIMULATION_CONFIG.FILTERS.MESSAGE_LPF_TAPS,
  );
  const filteredSamples = applyLinearPhaseFIR(rawMessage.samples, lpfKernel);

  // Normalize message so steady-state max|xn| = 1.0 (excludes FIR edge transients)
  // Equation: x_n[n] = x[n] / max_{M <= n < N - M} |x[n]|, M = floor(L / 2)
  const halfLen = Math.floor(lpfKernel.length / 2);
  const hasSteadyState = filteredSamples.length > 2 * halfLen;
  const start = hasSteadyState ? halfLen : 0;
  const end = hasSteadyState ? filteredSamples.length - halfLen : filteredSamples.length;
  let peak = 0;
  for (let i = start; i < end; i++) {
    const a = Math.abs(filteredSamples[i]);
    if (a > peak) peak = a;
  }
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

  let modulatedSignal: Signal;
  let envelope: Float64Array;
  let rectifiedEnvelope: Float64Array;
  let hilbertMessage: Float64Array | undefined;
  let vsbAnalysis;

  const pilotOpts = {
    includePilot: params.includePilot && params.scheme !== 'AM',
    pilotRatio: params.pilotRatio,
  };

  switch (params.scheme) {
    case 'AM': {
      const res = modulateAM(
        normalizedMessage,
        sampleRate,
        params.carrierFreqHz,
        params.carrierAmp,
        params.modIndex,
      );
      modulatedSignal = res.modulated;
      envelope = res.envelope;
      rectifiedEnvelope = res.rectifiedEnvelope;
      break;
    }
    case 'DSB-SC': {
      const res = modulateDSBSC(
        normalizedMessage,
        sampleRate,
        params.carrierFreqHz,
        params.carrierAmp,
        pilotOpts,
      );
      modulatedSignal = res.modulated;
      envelope = res.envelope;
      rectifiedEnvelope = res.rectifiedEnvelope;
      break;
    }
    case 'SSB-USB': {
      const res = modulateSSB(
        normalizedMessage,
        sampleRate,
        params.carrierFreqHz,
        params.carrierAmp,
        'USB',
        pilotOpts,
      );
      modulatedSignal = res.modulated;
      envelope = res.envelope;
      rectifiedEnvelope = res.rectifiedEnvelope;
      hilbertMessage = res.hilbertMessage;
      break;
    }
    case 'SSB-LSB': {
      const res = modulateSSB(
        normalizedMessage,
        sampleRate,
        params.carrierFreqHz,
        params.carrierAmp,
        'LSB',
        pilotOpts,
      );
      modulatedSignal = res.modulated;
      envelope = res.envelope;
      rectifiedEnvelope = res.rectifiedEnvelope;
      hilbertMessage = res.hilbertMessage;
      break;
    }
    case 'VSB': {
      const res = modulateVSB(
        normalizedMessage,
        sampleRate,
        params.carrierFreqHz,
        params.carrierAmp,
        params.bandwidthHz,
        params.vestigeHz,
        pilotOpts,
      );
      modulatedSignal = res.modulated;
      envelope = res.envelope;
      rectifiedEnvelope = res.rectifiedEnvelope;
      vsbAnalysis = res.vsbAnalysis;
      break;
    }
  }

  modulatedSignal.meta.bandwidthHz = params.bandwidthHz;
  modulatedSignal.meta.vestigeHz = params.vestigeHz;

  const metrics = computeModulationMetrics({
    scheme: params.scheme,
    normalizedMessage,
    modulatedSamples: modulatedSignal.samples,
    sampleRate,
    carrierFreqHz: params.carrierFreqHz,
    carrierAmp: params.carrierAmp,
    bandwidthHz: params.bandwidthHz,
    modIndex: params.modIndex,
    vestigeHz: params.vestigeHz,
    includePilot: pilotOpts.includePilot,
    pilotRatio: params.pilotRatio,
    vsbMaxDistortion: vsbAnalysis?.maxDeviation,
    isSingleTone: params.isSingleTone,
    singleToneFreqHz: params.singleToneFreqHz,
  });

  return {
    messageSignal,
    normalizedMessage,
    modulatedSignal,
    envelope,
    rectifiedEnvelope,
    hilbertMessage,
    vsbAnalysis,
    metrics,
  };
}
