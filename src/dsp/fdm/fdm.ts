import { SIMULATION_CONFIG } from '../../config/simulationConfig';
import { computeSpectrum } from '../fft';
import {
  applyLinearPhaseFIR,
  designBandpassFIR,
  designLowpassFIR,
} from '../filters';
import { hilbertTransform } from '../hilbert';
import {
  computeAlignmentAndNmse,
  meanSquarePower,
  measureOccupiedBandwidthHz,
} from '../metrics';
import type {
  FdmChannelResult,
  FdmParams,
  FdmResult,
  Signal,
} from '../types';

/**
 * Computes the carrier frequency fc_k for FDM channel k:
 *   fc_k = f_base + k * (W + B_guard)
 */
export function computeFdmCarrierFreqs(params: FdmParams): number[] {
  const spacing = params.channelBandwidthHz + params.guardBandHz;
  const freqs: number[] = [];
  for (let k = 0; k < params.numChannels; k++) {
    freqs.push(params.baseCarrierHz + k * spacing);
  }
  return freqs;
}

/**
 * Bandlimits each input channel to W and modulates it onto its assigned SSB carrier
 * using the phasing method, then sums all channels into a composite FDM signal:
 *
 * Equations:
 *   x_k(t) = LPF_W{ m_k(t) }
 *   s_k(t) = Ac * [ x_k(t) * cos(2*pi*fc_k*t) -/+ H{x_k(t)} * sin(2*pi*fc_k*t) ]
 *     ("-" for USB, "+" for LSB)
 *   s_FDM(t) = sum_{k=0}^{M-1} s_k(t)
 */
export function fdmMultiplex(
  channelInputs: Float64Array[],
  params: FdmParams,
  sampleRate: number = SIMULATION_CONFIG.SAMPLE_RATE_HZ,
): {
  compositeSignal: Signal;
  bandlimitedInputs: Float64Array[];
  ssbSignals: Signal[];
  carrierFreqsHz: number[];
  nyquistWarning: boolean;
} {
  if (channelInputs.length === 0) {
    throw new Error('FDM multiplex requires at least one channel.');
  }

  const numChannels = Math.min(params.numChannels, channelInputs.length);
  const length = channelInputs[0].length;
  const carrierFreqsHz = computeFdmCarrierFreqs({ ...params, numChannels });
  const lpfKernel = designLowpassFIR(
    params.channelBandwidthHz,
    sampleRate,
    SIMULATION_CONFIG.FILTERS.MESSAGE_LPF_TAPS,
  );

  const composite = new Float64Array(length);
  const bandlimitedInputs: Float64Array[] = [];
  const ssbSignals: Signal[] = [];
  const nyquistLimit = (sampleRate / 2) * SIMULATION_CONFIG.NYQUIST_WARNING_RATIO;
  let nyquistWarning = false;

  for (let k = 0; k < numChannels; k++) {
    const raw = channelInputs[k];
    if (raw.length !== length) {
      throw new Error(`Channel ${k} length (${raw.length}) does not match channel 0 (${length}).`);
    }

    const xk = applyLinearPhaseFIR(raw, lpfKernel);
    const xkHat = hilbertTransform(xk);
    const fc = carrierFreqsHz[k];
    const omega = (2 * Math.PI * fc) / sampleRate;
    const ssb = new Float64Array(length);
    const sidebandSign = params.sideband === 'USB' ? -1 : 1;

    const maxFreq = params.sideband === 'USB' ? fc + params.channelBandwidthHz : fc;
    const minFreq = params.sideband === 'USB' ? fc : fc - params.channelBandwidthHz;
    if (maxFreq > nyquistLimit || minFreq <= 0) {
      nyquistWarning = true;
    }

    for (let n = 0; n < length; n++) {
      const theta = omega * n;
      const val =
        params.carrierAmp *
        (xk[n] * Math.cos(theta) + sidebandSign * xkHat[n] * Math.sin(theta));
      ssb[n] = val;
      composite[n] += val;
    }

    bandlimitedInputs.push(xk);
    ssbSignals.push({
      samples: ssb,
      sampleRate,
      meta: {
        carrierFreqHz: fc,
        bandwidthHz: params.channelBandwidthHz,
        carrierAmp: params.carrierAmp,
        scheme: params.sideband === 'USB' ? 'SSB-USB' : 'SSB-LSB',
        label: `FDM Ch ${k + 1} (${params.sideband})`,
      },
    });
  }

  return {
    compositeSignal: {
      samples: composite,
      sampleRate,
      meta: {
        bandwidthHz:
          numChannels * params.channelBandwidthHz +
          Math.max(0, numChannels - 1) * params.guardBandHz,
        carrierAmp: params.carrierAmp,
        label: `FDM Composite (${numChannels} ch ${params.sideband})`,
      },
    },
    bandlimitedInputs,
    ssbSignals,
    carrierFreqsHz,
    nyquistWarning,
  };
}

/**
 * Demultiplexes a single FDM channel k from the composite signal using
 * channel-selection BPF + coherent product detection + baseband LPF:
 *
 * Equations:
 *   y_k(t) = BPF_k{ s_FDM(t) }
 *   v_k(t) = y_k(t) * 2 * cos(2*pi*(fc_k + df)*t + phi)
 *   x_rec_k(t) = LPF_W{ v_k(t) }
 */
export function fdmDemultiplexChannel(
  compositeSignal: Signal,
  params: FdmParams,
  channelIndex: number,
): Signal {
  const { samples, sampleRate } = compositeSignal;
  const spacing = params.channelBandwidthHz + params.guardBandHz;
  const fc = params.baseCarrierHz + channelIndex * spacing;
  const margin = Math.min(params.guardBandHz * 0.25, 150);

  const fLow =
    params.sideband === 'USB'
      ? Math.max(20, fc - margin)
      : Math.max(20, fc - params.channelBandwidthHz - margin);
  const fHigh =
    params.sideband === 'USB'
      ? Math.min(sampleRate * 0.49, fc + params.channelBandwidthHz + margin)
      : Math.min(sampleRate * 0.49, fc + margin);

  const bpfKernel = designBandpassFIR(
    fLow,
    fHigh,
    sampleRate,
    SIMULATION_CONFIG.FDM_LAB.CHANNEL_BPF_TAPS,
  );
  const channelBand = applyLinearPhaseFIR(samples, bpfKernel);

  const freqErrorHz = params.freqErrorHz ?? 0;
  const phaseRad = ((params.phaseErrorDeg ?? 0) * Math.PI) / 180;
  const omegaLo = (2 * Math.PI * (fc + freqErrorHz)) / sampleRate;
  const mixed = new Float64Array(samples.length);

  for (let n = 0; n < samples.length; n++) {
    mixed[n] = channelBand[n] * 2 * Math.cos(omegaLo * n + phaseRad);
  }

  const lpfKernel = designLowpassFIR(
    params.channelBandwidthHz,
    sampleRate,
    SIMULATION_CONFIG.FDM_LAB.DEMOD_LPF_TAPS,
  );
  const recovered = applyLinearPhaseFIR(mixed, lpfKernel);

  return {
    samples: recovered,
    sampleRate,
    meta: {
      carrierFreqHz: fc,
      bandwidthHz: params.channelBandwidthHz,
      label: `Recovered Ch ${channelIndex + 1}`,
    },
  };
}

/**
 * Runs the complete FDM Telephony transmit-and-receive simulation for all channels.
 *
 * Equations:
 *   B_total_theory = M * W + (M - 1) * B_guard
 *   P_total = (1 / N) * sum_{n=0}^{N-1} s_FDM[n]^2
 */
export function simulateFdmTelephony(
  channelInputs: Float64Array[],
  params: FdmParams,
  sampleRate: number = SIMULATION_CONFIG.SAMPLE_RATE_HZ,
): FdmResult {
  const {
    compositeSignal,
    bandlimitedInputs,
    ssbSignals,
    carrierFreqsHz,
    nyquistWarning,
  } = fdmMultiplex(channelInputs, params, sampleRate);

  const channels: FdmChannelResult[] = [];
  const trim = SIMULATION_CONFIG.FDM_LAB.EDGE_TRIM_SAMPLES;

  for (let k = 0; k < bandlimitedInputs.length; k++) {
    const recoveredSignal = fdmDemultiplexChannel(compositeSignal, params, k);
    const { alignedRecovered, nmse, correlation } = computeAlignmentAndNmse(
      bandlimitedInputs[k],
      recoveredSignal.samples,
      trim,
    );

    channels.push({
      channelIndex: k,
      carrierFreqHz: carrierFreqsHz[k],
      inputSignal: {
        samples: bandlimitedInputs[k],
        sampleRate,
        meta: {
          bandwidthHz: params.channelBandwidthHz,
          label: `Input Ch ${k + 1}`,
        },
      },
      ssbSignal: ssbSignals[k],
      recoveredSignal,
      alignedRecovered,
      correlation,
      nmse,
    });
  }

  const spectrum = computeSpectrum(compositeSignal.samples, sampleRate, {
    windowType: 'blackman',
    twoSided: false,
  });
  const measuredBandwidthHz = measureOccupiedBandwidthHz(spectrum);
  const numChannels = bandlimitedInputs.length;
  const channelSpacingHz = params.channelBandwidthHz + params.guardBandHz;
  const theoreticalBandwidthHz =
    numChannels * params.channelBandwidthHz + Math.max(0, numChannels - 1) * params.guardBandHz;

  return {
    compositeSignal,
    channels,
    channelSpacingHz,
    measuredBandwidthHz,
    theoreticalBandwidthHz,
    totalPower: meanSquarePower(compositeSignal.samples),
    nyquistWarning,
  };
}

/**
 * Measures adjacent/inter-channel crosstalk (dB) on `targetChannel` by comparing
 * recovered power when only `targetChannel` is active vs when only other channels are active:
 *
 * Equation:
 *   Crosstalk_dB = 10 * log10( P_leakage / P_desired )
 */
export function measureFdmCrosstalkDb(
  channelInputs: Float64Array[],
  params: FdmParams,
  targetChannel: number,
  sampleRate: number = SIMULATION_CONFIG.SAMPLE_RATE_HZ,
): number {
  const numChannels = Math.min(params.numChannels, channelInputs.length);
  const length = channelInputs[0].length;
  const trim = SIMULATION_CONFIG.FDM_LAB.EDGE_TRIM_SAMPLES;

  const onlyTarget = channelInputs.map((ch, idx) =>
    idx === targetChannel ? ch : new Float64Array(length),
  );
  const onlyOthers = channelInputs.map((ch, idx) =>
    idx === targetChannel ? new Float64Array(length) : ch,
  );

  const muxTarget = fdmMultiplex(onlyTarget, { ...params, numChannels }, sampleRate);
  const recTarget = fdmDemultiplexChannel(muxTarget.compositeSignal, params, targetChannel);

  const muxOthers = fdmMultiplex(onlyOthers, { ...params, numChannels }, sampleRate);
  const recOthers = fdmDemultiplexChannel(muxOthers.compositeSignal, params, targetChannel);

  const start = Math.min(trim, Math.floor(length / 4));
  const end = Math.max(start + 1, length - start);
  const pDesired = meanSquarePower(recTarget.samples.subarray(start, end));
  const pLeak = meanSquarePower(recOthers.samples.subarray(start, end));
  const eps = SIMULATION_CONFIG.METRICS.EPSILON;

  return 10 * Math.log10(Math.max(pLeak, eps) / Math.max(pDesired, eps));
}
