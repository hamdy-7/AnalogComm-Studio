import { SIMULATION_CONFIG } from '../../config/simulationConfig';
import { runAngleDemodulation, runAngleModulation } from '../angle';
import { runDemodulation } from '../demodulation';
import { applyLinearPhaseFIR, designBandpassFIR, designLowpassFIR } from '../filters';
import { computeAlignmentAndNmse, meanSquarePower } from '../metrics';
import { runModulation } from '../modulation';
import { generateGaussianNoise } from '../noise';
import type {
  AngleModResult,
  ModulationResult,
  NoiseChainParams,
  NoiseChainResult,
  Signal,
} from '../types';

/**
 * Noise & SNR Simulation Chain (Lecture: "Noise in CW modulation systems")
 *
 * Definitions:
 *   - White noise two-sided PSD = N0 / 2. Noise power inside message bandwidth W is N0 * W.
 *   - (SNR)_I = P_s / (N0 * W), where P_s is the average power of the modulated signal s(t).
 *   - (SNR)_O = power of the recovered message / power of the output noise.
 *   - Figure of merit (FoM) = (SNR)_O / (SNR)_I.
 *
 * Receiver model:
 *   s(t) + w(t) -> ideal band-pass filter (width B_T, centered at fc for AM/DSB-SC/FM, or [fc, fc+W] for SSB)
 *               -> demodulator -> baseband LPF of bandwidth W.
 *
 * Theoretical Figure of Merit:
 *   - DSB-SC: FoM = 1 (0 dB)
 *   - SSB:    FoM = 1 (0 dB)
 *   - AM coherent / envelope (above threshold):
 *       FoM = (mu^2 * P_m) / (1 + mu^2 * P_m), where P_m = meanSquarePower(x_n).
 *       For single tone (P_m = 1/2): FoM = mu^2 / (2 + mu^2).
 *   - FM:
 *       Single tone: FoM = (3/2) * beta^2.
 *       General:     FoM = 3 * k_f^2 * P_m / W^2 = 3 * D^2 * P_m, where D = delta_f / W = fmBeta.
 */
export function runNoiseChain(
  rawMessage: Signal,
  params: NoiseChainParams,
): NoiseChainResult {
  const { sampleRate } = rawMessage;
  const nyquist = sampleRate / 2;
  const wHz = params.bandwidthHz;
  const fc = params.carrierFreqHz;

  let modSignal: Signal;
  let normalizedMessage: Float64Array;
  let angleModResult: AngleModResult | undefined;
  let phaseModResult: ModulationResult | undefined;

  let transmissionBandwidthHz: number;
  let bpfLowHz: number;
  let bpfHighHz: number;
  const freqDeviationHz = params.fmBeta * wHz;

  if (params.scheme === 'FM') {
    angleModResult = runAngleModulation(rawMessage, {
      scheme: 'FM',
      carrierFreqHz: fc,
      carrierAmp: params.carrierAmp,
      bandwidthHz: wHz,
      freqDeviationHz,
      phaseDeviationRad: 0,
      isSingleTone: params.isSingleTone,
      singleToneFreqHz: params.singleToneFreqHz,
    });
    modSignal = angleModResult.modulatedSignal;
    normalizedMessage = angleModResult.normalizedMessage;
    // Carson's rule: B_T = 2 * (delta_f + W) = 2 * (fmBeta + 1) * W
    transmissionBandwidthHz = 2 * (freqDeviationHz + wHz);
    bpfLowHz = fc - transmissionBandwidthHz / 2;
    bpfHighHz = fc + transmissionBandwidthHz / 2;
  } else {
    const modScheme =
      params.scheme === 'AM-env' || params.scheme === 'AM-coh'
        ? 'AM'
        : params.scheme === 'SSB'
          ? 'SSB-USB'
          : 'DSB-SC';

    phaseModResult = runModulation(rawMessage, {
      scheme: modScheme,
      carrierFreqHz: fc,
      carrierAmp: params.carrierAmp,
      bandwidthHz: wHz,
      modIndex: params.modIndex,
      vestigeHz: SIMULATION_CONFIG.VSB_VESTIGE.DEFAULT_HZ,
      pilotRatio: 0,
      includePilot: false,
      isSingleTone: params.isSingleTone,
      singleToneFreqHz: params.singleToneFreqHz,
    });
    modSignal = phaseModResult.modulatedSignal;
    normalizedMessage = phaseModResult.normalizedMessage;

    if (params.scheme === 'SSB') {
      transmissionBandwidthHz = wHz;
      bpfLowHz = fc;
      bpfHighHz = fc + wHz;
    } else {
      transmissionBandwidthHz = 2 * wHz;
      bpfLowHz = fc - wHz;
      bpfHighHz = fc + wHz;
    }
  }

  const normalizedBandwidth = transmissionBandwidthHz / Math.max(wHz, SIMULATION_CONFIG.METRICS.EPSILON);

  let warning: string | undefined;
  if (bpfLowHz <= 0 || bpfHighHz >= nyquist) {
    warning = `Passband [${bpfLowHz.toFixed(0)} Hz, ${bpfHighHz.toFixed(0)} Hz] exceeds (0, ${nyquist.toFixed(0)} Hz) Nyquist range.`;
  }

  // Noise generation:
  //   (SNR)_I = P_s / (N0 * W) => N0 = P_s / (W * 10^(snrInDb / 10))
  //   White noise variance at sample rate fs: sigma^2 = (N0 / 2) * fs
  const n = modSignal.samples.length;
  const sigPower = meanSquarePower(modSignal.samples);
  const snrInLinear = Math.pow(10, params.snrInDb / 10);
  const n0Target = sigPower / Math.max(wHz * snrInLinear, SIMULATION_CONFIG.METRICS.EPSILON);
  const sigma = Math.sqrt((n0Target * sampleRate) / 2);

  const whiteNoise = generateGaussianNoise(n, sigma, params.seed);
  const noisySamples = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    noisySamples[i] = modSignal.samples[i] + whiteNoise[i];
  }

  const noisyReceived: Signal = {
    samples: noisySamples,
    sampleRate,
    meta: { ...modSignal.meta, snrDb: params.snrInDb },
  };

  // Measured (SNR)_I = P_s / (N0_measured * W), where N0_measured = 2 * Var(w) / fs
  const noiseVarMeasured = meanSquarePower(whiteNoise);
  const n0Measured = (2 * noiseVarMeasured) / sampleRate;
  const noisePowerInW = Math.max(n0Measured * wHz, SIMULATION_CONFIG.METRICS.EPSILON);
  const snrInMeasuredDb = 10 * Math.log10(Math.max(sigPower, SIMULATION_CONFIG.METRICS.EPSILON) / noisePowerInW);

  // Receiver BPF (width B_T) -> Demodulator -> Baseband LPF (bandwidth W)
  const bpfKernel = designBandpassFIR(
    bpfLowHz,
    bpfHighHz,
    sampleRate,
    SIMULATION_CONFIG.NOISE_LAB.BPF_TAPS,
  );
  const cleanBpf: Signal = {
    samples: applyLinearPhaseFIR(modSignal.samples, bpfKernel),
    sampleRate,
    meta: modSignal.meta,
  };
  const noisyBpf: Signal = {
    samples: applyLinearPhaseFIR(noisySamples, bpfKernel),
    sampleRate,
    meta: noisyReceived.meta,
  };

  const demodulate = (inputSig: Signal): Float64Array => {
    if (params.scheme === 'FM' && angleModResult) {
      return runAngleDemodulation(
        { ...angleModResult, modulatedSignal: inputSig },
        {
          scheme: 'FM',
          detector: 'discriminator-ideal',
          carrierFreqHz: fc,
          freqDeviationHz,
          phaseDeviationRad: 0,
        },
      ).recoveredSignal.samples;
    }

    const detector = params.scheme === 'AM-env' ? 'envelope-ideal' : 'coherent';
    return runDemodulation(inputSig, normalizedMessage, {
      detector,
      phaseErrorDeg: 0,
      freqErrorHz: 0,
      rcTimeConstantMs: SIMULATION_CONFIG.DIODE_RC.DEFAULT_MS,
      diodeDropV: SIMULATION_CONFIG.DIODE_RC.DEFAULT_DIODE_DROP_V,
      pilotRecoveryMethod: 'bpf',
    }).recoveredSignal.samples;
  };

  const lpfKernel = designLowpassFIR(
    wHz,
    sampleRate,
    SIMULATION_CONFIG.NOISE_LAB.LPF_TAPS,
  );
  const cleanFiltered = applyLinearPhaseFIR(demodulate(cleanBpf), lpfKernel);
  const noisyFiltered = applyLinearPhaseFIR(demodulate(noisyBpf), lpfKernel);

  // (SNR)_O estimation:
  //   cleanRecovered = demodulator(s) without noise
  //   noiseOut = demodulator(s + w) - cleanRecovered
  //   (SNR)_O = P(cleanRecovered) / P(noiseOut)
  // This differential definition naturally captures both additive output noise and
  // nonlinear threshold distortion (envelope rectification / FM click noise).
  const trim = Math.min(SIMULATION_CONFIG.NOISE_LAB.EDGE_TRIM_SAMPLES, Math.floor(n / 8));
  const cleanTrim = cleanFiltered.subarray(trim, n - trim);
  const noisyTrim = noisyFiltered.subarray(trim, n - trim);

  let cleanMean = 0;
  for (let i = 0; i < cleanTrim.length; i++) {
    cleanMean += cleanTrim[i];
  }
  cleanMean /= Math.max(1, cleanTrim.length);

  let cleanAcPowerSum = 0;
  let noiseOutPowerSum = 0;
  for (let i = 0; i < cleanTrim.length; i++) {
    const cAc = cleanTrim[i] - cleanMean;
    const nOut = noisyTrim[i] - cleanTrim[i];
    cleanAcPowerSum += cAc * cAc;
    noiseOutPowerSum += nOut * nOut;
  }
  const cleanPower = cleanAcPowerSum / Math.max(1, cleanTrim.length);
  const noiseOutPower = Math.max(
    noiseOutPowerSum / Math.max(1, cleanTrim.length),
    SIMULATION_CONFIG.METRICS.EPSILON,
  );
  const snrOutDb = 10 * Math.log10(Math.max(cleanPower, SIMULATION_CONFIG.METRICS.EPSILON) / noiseOutPower);
  const figureOfMeritDb = snrOutDb - snrInMeasuredDb;

  // Theoretical Figure of Merit
  const msgPower = meanSquarePower(normalizedMessage);
  let theoreticalFomLinear: number;
  if (params.scheme === 'DSB-SC' || params.scheme === 'SSB') {
    theoreticalFomLinear = 1.0;
  } else if (params.scheme === 'AM-env' || params.scheme === 'AM-coh') {
    const mu2P = params.modIndex * params.modIndex * msgPower;
    theoreticalFomLinear = mu2P / (1 + mu2P);
  } else {
    // FM: single tone = (3/2) * beta^2; general = 3 * k_f^2 * P / W^2 = 3 * fmBeta^2 * P
    theoreticalFomLinear = params.isSingleTone
      ? 1.5 * params.fmBeta * params.fmBeta
      : 3 * params.fmBeta * params.fmBeta * msgPower;
  }
  const theoreticalFigureOfMeritDb = 10 * Math.log10(
    Math.max(theoreticalFomLinear, SIMULATION_CONFIG.METRICS.EPSILON),
  );

  const { alignedRecovered, nmse, correlation } = computeAlignmentAndNmse(
    normalizedMessage,
    noisyFiltered,
    trim,
  );

  const recovered: Signal = {
    samples: noisyFiltered,
    sampleRate,
    meta: { ...rawMessage.meta, scheme: params.scheme === 'FM' ? 'FM' : 'AM' },
  };
  const cleanRecovered: Signal = {
    samples: cleanFiltered,
    sampleRate,
    meta: { ...rawMessage.meta, scheme: params.scheme === 'FM' ? 'FM' : 'AM' },
  };

  return {
    noisyReceived,
    recovered,
    cleanRecovered,
    alignedRecovered,
    snrInMeasuredDb,
    snrOutDb,
    figureOfMeritDb,
    theoreticalFigureOfMeritDb,
    correlation,
    nmse,
    transmissionBandwidthHz,
    normalizedBandwidth,
    warning,
  };
}
