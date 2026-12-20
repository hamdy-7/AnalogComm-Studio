import { SIMULATION_CONFIG } from '../../config/simulationConfig';
import { demodulateEnvelopeIdeal } from '../demodulation/envelope';
import {
  applyButterworthBandpass,
  applyDcBlock,
  applyLinearPhaseFIR,
  designLowpassFIR,
  evaluateButterworthBandpass,
} from '../filters';
import { computeAnalyticEnvelope } from '../hilbert';
import { computeAlignmentAndNmse, meanSquarePower, peakAmplitude } from '../metrics';
import { modulateAM } from '../modulation/am';
import type { Signal, SuperhetParams, SuperhetResult } from '../types';
import { computeSuperhetFrequencies } from './frequencies';

function normalizeMessage(samples: Float64Array): Float64Array {
  const peak = peakAmplitude(samples);
  if (peak <= SIMULATION_CONFIG.METRICS.EPSILON) {
    return new Float64Array(samples.length);
  }
  const out = new Float64Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    out[i] = samples[i] / peak;
  }
  return out;
}

/**
 * Mixer stage: multiplies the RF signal x(t) by 2 * cos(2 * pi * f_LO * t).
 *
 * Equation:
 *   v(t) = 2 * x(t) * cos(2 * pi * f_LO * t)
 *   Using cos(A)*cos(B) = 0.5*[cos(A - B) + cos(A + B)], the factor of 2 cancels
 *   the 0.5 trigonometric scaling so the difference term at f_IF = |f_c - f_LO|
 *   preserves the original signal amplitude.
 */
function mixWithLo(samples: Float64Array, sampleRate: number, loHz: number): Float64Array {
  const n = samples.length;
  const out = new Float64Array(n);
  const omegaLo = (2 * Math.PI * loHz) / sampleRate;
  const mixerGain = SIMULATION_CONFIG.SUPERHET_LAB.MIXER_GAIN;
  for (let i = 0; i < n; i++) {
    out[i] = mixerGain * samples[i] * Math.cos(omegaLo * i);
  }
  return out;
}

/**
 * Runs a single AM station through RF filter -> Mixer -> IF filter and returns
 * the mean-square power at the IF-filter output.
 */
function measureSingleStationIfPower(
  normMessage: Float64Array,
  stationFreqHz: number,
  loHz: number,
  sampleRate: number,
  params: SuperhetParams,
): number {
  const { modulated } = modulateAM(
    normMessage,
    sampleRate,
    stationFreqHz,
    params.carrierAmp * params.inputLevel,
    params.modIndex,
  );
  const rfOut = applyButterworthBandpass(
    modulated.samples,
    sampleRate,
    params.stationFreqHz,
    params.rfBandwidthHz,
    params.rfOrder,
  );
  const mixed = mixWithLo(rfOut, sampleRate, loHz);
  const ifOut = applyButterworthBandpass(
    mixed,
    sampleRate,
    params.ifFreqHz,
    params.ifBandwidthHz,
    params.ifOrder,
  );
  return meanSquarePower(ifOut);
}

/**
 * Wraps a frequency above Nyquist into [0, fs/2] to check for mixer sum-term aliasing.
 */
function foldToNyquist(freqHz: number, sampleRate: number): number {
  const nyquist = sampleRate * 0.5;
  const mod = ((freqHz % sampleRate) + sampleRate) % sampleRate;
  return mod > nyquist ? sampleRate - mod : mod;
}

/**
 * Estimates the dominant tone frequency of a zero-mean message via positive-going zero crossings.
 */
function estimateToneFreqHz(samples: Float64Array, sampleRate: number, maxHz: number): number {
  const n = samples.length;
  if (n < 4) return Math.min(1000, maxHz);
  let firstCross = -1;
  let lastCross = -1;
  let crossings = 0;
  for (let i = 1; i < n; i++) {
    const prev = samples[i - 1];
    const curr = samples[i];
    if (prev <= 0 && curr > 0) {
      const frac = prev === curr ? 0 : -prev / (curr - prev);
      const pos = i - 1 + frac;
      if (firstCross < 0) firstCross = pos;
      lastCross = pos;
      crossings++;
    }
  }
  if (crossings >= 2 && lastCross > firstCross) {
    const freq = ((crossings - 1) * sampleRate) / (lastCross - firstCross);
    return Math.min(Math.max(freq, 0), maxHz);
  }
  return Math.min(1000, maxHz);
}

/**
 * Computes the theoretical power-weighted IF output power for an AM station
 * over its three real spectral lines (carrier at f_s, LSB at f_s - f_m, USB at f_s + f_m).
 *
 * Equation:
 *   P_IF,theory(f_s) = sum_{k in {0, -, +}} w_k * |H_rf(f_k)|^2 * |H_if(|f_k - f_LO|)|^2
 *   where w_0 = 1 (carrier), w_- = w_+ = 0.5 * mu^2 * P_m (equals (mu/2)^2 for a unit-peak tone).
 */
function computeStationIfTheoryPower(
  stationFreqHz: number,
  toneFreqHz: number,
  messagePower: number,
  loHz: number,
  params: SuperhetParams,
): number {
  const sidebandWeight = 0.5 * params.modIndex * params.modIndex * messagePower;
  const lines: Array<{ freqHz: number; weight: number }> = [
    { freqHz: stationFreqHz, weight: 1 },
    { freqHz: stationFreqHz - toneFreqHz, weight: sidebandWeight },
    { freqHz: stationFreqHz + toneFreqHz, weight: sidebandWeight },
  ];

  let totalPower = 0;
  for (const line of lines) {
    const hRf = evaluateButterworthBandpass(
      Math.abs(line.freqHz),
      params.stationFreqHz,
      params.rfBandwidthHz,
      params.rfOrder,
    );
    const fMix = Math.abs(line.freqHz - loHz);
    const hIf = evaluateButterworthBandpass(
      fMix,
      params.ifFreqHz,
      params.ifBandwidthHz,
      params.ifOrder,
    );
    totalPower += line.weight * hRf * hRf * hIf * hIf;
  }
  return totalPower;
}

/**
 * Runs the full Superheterodyne Receiver chain:
 *   RF input (desired + optional image + optional adjacent, scaled by inputLevel)
 *   -> RF Butterworth BPF (centered on f_c, order n_rf)
 *   -> Mixer v(t) = 2 * x(t) * cos(2*pi*f_LO*t)
 *   -> IF Butterworth BPF (centered on f_IF, order n_if)
 *   -> Optional AGC: gain = A_ref / LPF_tau(envelope of IF output)
 *   -> Ideal Envelope Detector
 *   -> DC Block -> Message LPF (cutoff W)
 *
 * Lecture rule:
 *   The image station at f_image = f_c +/- 2*f_IF lands on f_IF after mixing,
 *   identical to the desired station, so only the RF filter can reject it.
 *   To reject the image before mixing, the RF filter bandwidth must satisfy B_rf < 2*f_IF.
 */
export function runSuperhet(
  rawDesiredMessage: Float64Array,
  rawInterfererMessage: Float64Array,
  params: SuperhetParams,
): SuperhetResult {
  const sampleRate = SIMULATION_CONFIG.SAMPLE_RATE_HZ;
  const nyquist = SIMULATION_CONFIG.NYQUIST_HZ;
  const cfg = SIMULATION_CONFIG.SUPERHET_LAB;

  const normDesired = normalizeMessage(rawDesiredMessage);
  const normInterferer =
    rawInterfererMessage.length === normDesired.length
      ? normalizeMessage(rawInterfererMessage)
      : normDesired;

  const { loHz, imageHz } = computeSuperhetFrequencies(
    params.stationFreqHz,
    params.ifFreqHz,
    params.conversion,
  );

  // Lecture rule: RF bandwidth < 2 * f_IF
  const rfBandwidthBelow2If = params.rfBandwidthHz < 2 * params.ifFreqHz;
  const imageInsideRfBand = Math.abs(imageHz - params.stationFreqHz) <= params.rfBandwidthHz * 0.5;

  // Validate spectral & Nyquist constraints without throwing
  const warnings: string[] = [];
  if (imageHz <= params.bandwidthHz) {
    warnings.push(
      `Image frequency (${imageHz.toFixed(0)} Hz) is at or below baseband W (${params.bandwidthHz.toFixed(0)} Hz).`,
    );
  }
  if (imageHz > nyquist || loHz > nyquist) {
    warnings.push(
      `f_image (${imageHz.toFixed(0)} Hz) or f_LO (${loHz.toFixed(0)} Hz) exceeds Nyquist (${nyquist} Hz).`,
    );
  }

  const fAdj = params.stationFreqHz + params.adjacentStation.offsetHz;
  const activeStations: Array<{ label: string; freqHz: number }> = [
    { label: 'desired', freqHz: params.stationFreqHz },
  ];
  if (params.imageStation.enabled) {
    activeStations.push({ label: 'image', freqHz: imageHz });
  }
  if (params.adjacentStation.enabled) {
    activeStations.push({ label: 'adjacent', freqHz: fAdj });
  }
  const ifHalfBand = params.ifBandwidthHz * 0.5 + params.bandwidthHz;
  for (const st of activeStations) {
    const sumFreq = Math.abs(st.freqHz) + Math.abs(loHz);
    if (sumFreq > nyquist) {
      const aliased = foldToNyquist(sumFreq, sampleRate);
      if (Math.abs(aliased - params.ifFreqHz) <= ifHalfBand) {
        warnings.push(
          `Mixer sum term for ${st.label} station (${sumFreq.toFixed(0)} Hz) aliases to ${aliased.toFixed(0)} Hz inside the IF passband.`,
        );
      }
    }
  }
  const warning = warnings.length > 0 ? warnings.join(' ') : undefined;

  // 1. Construct RF antenna input: desired + optional image + optional adjacent, scaled by inputLevel
  const n = normDesired.length;
  const desiredMod = modulateAM(
    normDesired,
    sampleRate,
    params.stationFreqHz,
    params.carrierAmp,
    params.modIndex,
  );
  const antennaSamples = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    antennaSamples[i] = desiredMod.modulated.samples[i];
  }

  if (params.imageStation.enabled) {
    const imageMod = modulateAM(
      normInterferer,
      sampleRate,
      imageHz,
      params.carrierAmp * params.imageStation.amplitudeRatio,
      params.modIndex,
    );
    for (let i = 0; i < n; i++) {
      antennaSamples[i] += imageMod.modulated.samples[i];
    }
  }

  if (params.adjacentStation.enabled) {
    const adjMod = modulateAM(
      normInterferer,
      sampleRate,
      fAdj,
      params.carrierAmp * params.adjacentStation.amplitudeRatio,
      params.modIndex,
    );
    for (let i = 0; i < n; i++) {
      antennaSamples[i] += adjMod.modulated.samples[i];
    }
  }

  for (let i = 0; i < n; i++) {
    antennaSamples[i] *= params.inputLevel;
  }

  // 2. RF Butterworth Band-Pass Filter (tunable, centered on f_c, order n_rf)
  const afterRfSamples = applyButterworthBandpass(
    antennaSamples,
    sampleRate,
    params.stationFreqHz,
    params.rfBandwidthHz,
    params.rfOrder,
  );

  // 3. Mixer: v(t) = 2 * x(t) * cos(2 * pi * f_LO * t)
  const afterMixerSamples = mixWithLo(afterRfSamples, sampleRate, loHz);

  // 4. IF Butterworth Band-Pass Filter (fixed at f_IF, order n_if)
  const afterIfSamples = applyButterworthBandpass(
    afterMixerSamples,
    sampleRate,
    params.ifFreqHz,
    params.ifBandwidthHz,
    params.ifOrder,
  );

  // 5. Optional AGC: gain = A_ref / LPF_tau(envelope of IF output)
  const tau = cfg.agcTauSec;
  const trimAgcSamples = Math.min(
    Math.floor(n * 0.45),
    Math.round(cfg.AGC_TRIM_TAUS * tau * sampleRate),
  );
  const defaultTrim = Math.min(256, Math.floor(n * 0.01));
  const metricTrim = params.agcEnabled ? Math.max(defaultTrim, trimAgcSamples) : defaultTrim;

  let ifToDemod = afterIfSamples;
  let agcGainDb = 0;

  if (params.agcEnabled && n > 0) {
    const { envelope } = computeAnalyticEnvelope(afterIfSamples);
    const alpha = 1.0 - Math.exp(-1.0 / (tau * sampleRate));
    let envAvg = Math.max(envelope[0], cfg.MIN_ENVELOPE_EPS);
    const agcOut = new Float64Array(n);
    let gainDbSum = 0;
    let gainDbCount = 0;

    for (let i = 0; i < n; i++) {
      envAvg = (1.0 - alpha) * envAvg + alpha * envelope[i];
      const gain = cfg.agcRefLevel / Math.max(envAvg, cfg.MIN_ENVELOPE_EPS);
      agcOut[i] = afterIfSamples[i] * gain;
      if (i >= metricTrim) {
        gainDbSum += 20 * Math.log10(Math.max(gain, cfg.MIN_ENVELOPE_EPS));
        gainDbCount++;
      }
    }
    ifToDemod = agcOut;
    agcGainDb = gainDbCount > 0 ? gainDbSum / gainDbCount : 0;
  }

  // 6. Ideal Envelope Detector -> DC Block -> Message LPF W
  const ifSignalForDemod: Signal = {
    samples: ifToDemod,
    sampleRate,
    meta: {
      carrierFreqHz: params.ifFreqHz,
      bandwidthHz: params.bandwidthHz,
      label: 'IF Output',
    },
  };
  const envResult = demodulateEnvelopeIdeal(ifSignalForDemod, normDesired);
  const dcBlocked = applyDcBlock(envResult.recoveredSignal.samples);
  const lpfKernel = designLowpassFIR(params.bandwidthHz, sampleRate);
  const recoveredSamples = applyLinearPhaseFIR(dcBlocked, lpfKernel);

  const { alignedRecovered, nmse, correlation } = computeAlignmentAndNmse(
    normDesired,
    recoveredSamples,
    metricTrim,
  );

  // 7. Image & Adjacent-Channel Rejection (measured at IF output & theoretical)
  // Image rejection: 10 * log10( P_IF(desired alone) / P_IF(image alone, same amplitude) )
  const pIfDesired = measureSingleStationIfPower(
    normDesired,
    params.stationFreqHz,
    loHz,
    sampleRate,
    params,
  );
  const pIfImage = measureSingleStationIfPower(
    normInterferer,
    imageHz,
    loHz,
    sampleRate,
    params,
  );
  const imageRejectionMeasuredDb =
    10 * Math.log10(Math.max(pIfDesired, cfg.MIN_POWER_EPS) / Math.max(pIfImage, cfg.MIN_POWER_EPS));

  // Theory: power-weighted over carrier + +/- tone sidebands for desired and interferer
  // R_theory_dB = 10 * log10( P_IF,theory(desired) / P_IF,theory(interferer) )
  const desiredToneHz = estimateToneFreqHz(normDesired, sampleRate, params.bandwidthHz);
  const interfererToneHz = estimateToneFreqHz(normInterferer, sampleRate, params.bandwidthHz);
  const desiredMsgPower = meanSquarePower(normDesired);
  const interfererMsgPower = meanSquarePower(normInterferer);

  const pIfDesiredTheory = computeStationIfTheoryPower(
    params.stationFreqHz,
    desiredToneHz,
    desiredMsgPower,
    loHz,
    params,
  );
  const pIfImageTheory = computeStationIfTheoryPower(
    imageHz,
    interfererToneHz,
    interfererMsgPower,
    loHz,
    params,
  );
  const imageRejectionTheoryDb =
    10 *
    Math.log10(
      Math.max(pIfDesiredTheory, cfg.MIN_POWER_EPS) / Math.max(pIfImageTheory, cfg.MIN_POWER_EPS),
    );

  // Adjacent-channel rejection: 10 * log10( P_IF(desired alone) / P_IF(adjacent alone, same amplitude) )
  const pIfAdjacent = measureSingleStationIfPower(
    normInterferer,
    fAdj,
    loHz,
    sampleRate,
    params,
  );
  const adjacentRejectionMeasuredDb =
    10 * Math.log10(Math.max(pIfDesired, cfg.MIN_POWER_EPS) / Math.max(pIfAdjacent, cfg.MIN_POWER_EPS));

  const pIfAdjacentTheory = computeStationIfTheoryPower(
    fAdj,
    interfererToneHz,
    interfererMsgPower,
    loHz,
    params,
  );
  const adjacentRejectionTheoryDb =
    10 *
    Math.log10(
      Math.max(pIfDesiredTheory, cfg.MIN_POWER_EPS) / Math.max(pIfAdjacentTheory, cfg.MIN_POWER_EPS),
    );

  return {
    loFreqHz: loHz,
    imageFreqHz: imageHz,
    rfBandwidthBelow2If,
    imageInsideRfBand,
    warning,
    antennaSignal: {
      samples: antennaSamples,
      sampleRate,
      meta: { carrierFreqHz: params.stationFreqHz, bandwidthHz: params.bandwidthHz, label: 'Antenna RF' },
    },
    afterRf: {
      samples: afterRfSamples,
      sampleRate,
      meta: { carrierFreqHz: params.stationFreqHz, bandwidthHz: params.bandwidthHz, label: 'After RF Filter' },
    },
    afterMixer: {
      samples: afterMixerSamples,
      sampleRate,
      meta: { carrierFreqHz: params.ifFreqHz, bandwidthHz: params.bandwidthHz, label: 'After Mixer' },
    },
    afterIf: {
      samples: afterIfSamples,
      sampleRate,
      meta: { carrierFreqHz: params.ifFreqHz, bandwidthHz: params.bandwidthHz, label: 'After IF Filter' },
    },
    recovered: {
      samples: recoveredSamples,
      sampleRate,
      meta: { bandwidthHz: params.bandwidthHz, label: 'Recovered Message' },
    },
    alignedRecovered,
    correlation,
    nmse,
    imageRejectionMeasuredDb,
    imageRejectionTheoryDb,
    adjacentRejectionMeasuredDb,
    adjacentRejectionTheoryDb,
    agcGainDb,
  };
}
