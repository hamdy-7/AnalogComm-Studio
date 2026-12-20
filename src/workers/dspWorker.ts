import { SIMULATION_CONFIG } from '../config/simulationConfig';
import {
  computeSpectrum,
  evaluateButterworthBandpass,
  evaluateCompatibilityMatrix,
  runDemodulation,
  runModulation,
} from '../dsp';
import { runAngleDemodulation, runAngleModulation } from '../dsp/angle';
import {
  buildGroupSpectrum,
  runFdmGroup,
  runFdmSupergroup,
  oneSidedMagnitude,
  realToComplexSpectrum,
} from '../dsp/fdm';
import { generateGaussianNoise } from '../dsp/noise';
import {
  analyzeNarrowbandNoise,
  runNoiseChain,
  runSnrSweep,
} from '../dsp/noiseLab';
import { runQam } from '../dsp/qam/qam';
import { resampleSinc } from '../dsp/resample';
import { runStereo } from '../dsp/stereo';
import { runSuperhet } from '../dsp/superhet';
import type {
  AngleDemodParams,
  AngleModMetrics,
  AngleModParams,
  DemodulationParams,
  DemodulationResult,
  FdmChannelSlot,
  FdmConvention,
  MatrixCellResult,
  ModulationParams,
  ModulationMetrics,
  NoiseChainParams,
  PhaseCurvePoint,
  QamParams,
  Signal,
  SnrSweepResult,
  StereoParams,
  SuperhetParams,
  VsbFilterAnalysis,
} from '../dsp/types';

export interface NoiseNarrowbandWorkerParams {
  carrierFreqHz: number;
  bandwidthHz: number;
  seconds: number;
  seed: number;
  sineAmplitude: number;
}

export interface NoiseSweepConfigItem {
  params: NoiseChainParams;
  normalizedBandwidth: number;
}

export interface NoiseSweepWorkerParams {
  configs: NoiseSweepConfigItem[];
  snrInDbList: number[];
}

export interface NoiseNarrowbandWorkerData {
  whiteSpectrum: CompactSpectrumSeries;
  bandpassSpectrum: CompactSpectrumSeries;
  timeMs: number[];
  nI: number[];
  nQ: number[];
  histogramX: number[];
  histogramPdf: number[];
  rayleighPdf: number[];
  ricianPdf?: number[];
  sigma: number;
  varianceN: number;
  varianceI: number;
  varianceQ: number;
  correlationIQ: number;
  ksStatistic: number;
  warning?: string;
}

export interface NoiseChainWorkerData {
  snrInMeasuredDb: number;
  snrOutDb: number;
  figureOfMeritDb: number;
  theoreticalFigureOfMeritDb: number;
  correlation: number;
  nmse: number;
  transmissionBandwidthHz: number;
  normalizedBandwidth: number;
  warning?: string;
}

export interface NoiseSweepEntry {
  result: SnrSweepResult;
  normalizedBandwidth: number;
}

export type DspWorkerRequestKind =
  | 'amplitude'
  | 'angle'
  | 'noiseChain'
  | 'noiseSweep'
  | 'noiseNarrowband'
  | 'superhet'
  | 'fdmGroup'
  | 'fdmSupergroup'
  | 'stereo'
  | 'qam';

export interface SuperhetWorkerData {
  loFreqHz: number;
  imageFreqHz: number;
  rfBandwidthBelow2If: boolean;
  imageInsideRfBand: boolean;
  warning?: string;
  correlation: number;
  nmse: number;
  imageRejectionMeasuredDb: number;
  imageRejectionTheoryDb: number;
  adjacentRejectionMeasuredDb: number;
  adjacentRejectionTheoryDb: number;
  agcGainDb: number;
  antennaSpectrum: CompactSpectrumSeries;
  afterRfSpectrum: CompactSpectrumSeries;
  afterMixerSpectrum: CompactSpectrumSeries;
  afterIfSpectrum: CompactSpectrumSeries;
  rfFilterDb: number[];
  ifFilterDb: number[];
}

export interface FdmGroupWorkerParams {
  convention: FdmConvention;
  userChannel: number;
  selectedRxChannel: number;
}

export interface FdmGroupWorkerData {
  plan: FdmChannelSlot[];
  spectrumFreqHz: number[];
  spectrumMagDb: number[];
  correlations: number[];
  crosstalkDb: number[];
  occupiedLowHz: number;
  occupiedHighHz: number;
}

export interface FdmSupergroupWorkerParams {
  convention: FdmConvention;
  userChannel: number;
}

export interface FdmSupergroupWorkerData {
  groupPlan: { group: number; carrierHz: number; bandLowHz: number; bandHighHz: number }[];
  spectrumFreqHz: number[];
  spectrumMagDb: number[];
  occupiedLowHz: number;
  occupiedHighHz: number;
  sampleRecovered: { channel: number; correlation: number }[];
}

export interface StereoWorkerParams extends StereoParams {
  messageChoice: 'L-only' | 'R-only' | 'both';
}

export interface StereoWorkerData {
  stereoIndicator: boolean;
  correlationL: number;
  correlationR: number;
  separationDb: number;
  theorySeparationDb: number;
  mpxFreqHz: number[];
  mpxMagDb: number[];
  leftAudio: Float32Array;
  rightAudio: Float32Array;
  monoAudio: Float32Array;
}

export interface QamWorkerParams extends QamParams {
  tone1Hz: number;
  tone2Hz: number;
}

export interface QamWorkerData {
  corr11: number;
  corr12: number;
  corr21: number;
  corr22: number;
  measuredBandwidthHz: number;
  measuredY1AmpFromX1: number;
  compositeSpectrum: CompactSpectrumSeries;
  timeMs: number[];
  x1: number[];
  x2: number[];
  y1: number[];
  y2: number[];
}

export interface DspWorkerRequest {
  requestId: number;
  kind?: DspWorkerRequestKind;
  messageSamples: Float64Array;
  sampleRate: number;
  messageLabel: string;
  modulationParams?: ModulationParams;
  demodulationParams?: DemodulationParams;
  angleModParams?: AngleModParams;
  angleDemodParams?: AngleDemodParams;
  noiseChainParams?: NoiseChainParams;
  noiseSweepParams?: NoiseSweepWorkerParams;
  noiseNarrowbandParams?: NoiseNarrowbandWorkerParams;
  superhetParams?: SuperhetParams;
  fdmGroupParams?: FdmGroupWorkerParams;
  fdmSupergroupParams?: FdmSupergroupWorkerParams;
  stereoParams?: StereoWorkerParams;
  qamParams?: QamWorkerParams;
  runDemodulation: boolean;
  runMatrix: boolean;
  timeWindowMs: number;
  spectrumTwoSided: boolean;
}

export interface CompactSpectrumSeries {
  frequenciesHz: number[];
  magnitude: number[];
  magnitudeDb: number[];
}

export interface CompactTimeSeries {
  timeMs: number[];
  message: number[];
  modulated: number[];
  envelopePos: number[];
  envelopeNeg: number[];
  instantaneousFreqHz?: number[];
  recovered?: number[];
  desired?: number[];
  interference?: number[];
  recoveredCarrier?: number[];
}

export interface DspWorkerResponse {
  requestId: number;
  kind?: DspWorkerRequestKind;
  elapsedMs: number;
  timeSeries: CompactTimeSeries;
  messageSpectrum: CompactSpectrumSeries;
  modulatedSpectrum: CompactSpectrumSeries;
  recoveredSpectrum?: CompactSpectrumSeries;
  modulationMetrics?: ModulationMetrics;
  angleModMetrics?: AngleModMetrics;
  angleDemodMetrics?: {
    correlation: number;
    nmse: number;
  };
  noiseNarrowband?: NoiseNarrowbandWorkerData;
  noiseChain?: NoiseChainWorkerData;
  noiseSweep?: NoiseSweepEntry[];
  superhet?: SuperhetWorkerData;
  fdmGroup?: FdmGroupWorkerData;
  fdmSupergroup?: FdmSupergroupWorkerData;
  stereo?: StereoWorkerData;
  qam?: QamWorkerData;
  vsbAnalysis?: {
    frequenciesBasebandHz: number[];
    hUpperShifted: number[];
    hLowerShifted: number[];
    sumResponse: number[];
    maxDeviation: number;
    satisfiesNoDistortion: boolean;
  };
  demodMetrics?: {
    correlation: number;
    nmse: number;
    diagonalClippingDetected?: boolean;
    excessiveRippleDetected?: boolean;
    phaseCurve?: PhaseCurvePoint[];
  };
  matrixResults?: MatrixCellResult[];
  audioBuffers: {
    original: Float32Array;
    modulated: Float32Array;
    recovered?: Float32Array;
  };
}

function decimateWaveform(
  samples: Float64Array,
  sampleRate: number,
  windowMs: number,
  maxPoints: number,
): { indices: number[]; values: number[] } {
  const totalInWindow = Math.min(
    samples.length,
    Math.max(64, Math.floor((windowMs / 1000) * sampleRate)),
  );
  if (totalInWindow <= maxPoints) {
    const indices: number[] = new Array(totalInWindow);
    const values: number[] = new Array(totalInWindow);
    for (let i = 0; i < totalInWindow; i++) {
      indices[i] = i;
      values[i] = samples[i];
    }
    return { indices, values };
  }

  // Min-max peak-preserving decimation so high-frequency carrier envelopes never alias visually
  const buckets = Math.floor(maxPoints / 2);
  const step = totalInWindow / buckets;
  const indices: number[] = [];
  const values: number[] = [];

  for (let b = 0; b < buckets; b++) {
    const start = Math.floor(b * step);
    const end = Math.min(totalInWindow, Math.floor((b + 1) * step));
    let minVal = Infinity;
    let maxVal = -Infinity;
    let minIdx = start;
    let maxIdx = start;
    for (let i = start; i < end; i++) {
      const v = samples[i];
      if (v < minVal) {
        minVal = v;
        minIdx = i;
      }
      if (v > maxVal) {
        maxVal = v;
        maxIdx = i;
      }
    }
    if (minIdx <= maxIdx) {
      indices.push(minIdx, maxIdx);
      values.push(minVal, maxVal);
    } else {
      indices.push(maxIdx, minIdx);
      values.push(maxVal, minVal);
    }
  }
  return { indices, values };
}

function decimateSpectrum(
  freq: Float64Array,
  mag: Float64Array,
  magDb: Float64Array,
  maxPoints: number,
  twoSided: boolean,
  fcHz: number,
  wHz: number,
): CompactSpectrumSeries {
  // Keep full relevant display span around [-fc - 2.5*W, +fc + 2.5*W] or [0, fc + 2.5*W]
  const spanHalf = Math.min(
    SIMULATION_CONFIG.NYQUIST_HZ,
    Math.max(fcHz + 2.5 * wHz, 26_000),
  );
  const minF = twoSided ? -spanHalf : 0;
  const maxF = spanHalf;

  let startIdx = 0;
  let endIdx = freq.length - 1;
  while (startIdx < freq.length && freq[startIdx] < minF) startIdx++;
  while (endIdx > startIdx && freq[endIdx] > maxF) endIdx--;

  const sliceLen = Math.max(1, endIdx - startIdx + 1);
  if (sliceLen <= maxPoints) {
    return {
      frequenciesHz: Array.from(freq.subarray(startIdx, endIdx + 1)),
      magnitude: Array.from(mag.subarray(startIdx, endIdx + 1)),
      magnitudeDb: Array.from(magDb.subarray(startIdx, endIdx + 1)),
    };
  }

  // Peak-hold bucket decimation so narrow spectral lines are never missed
  const stride = sliceLen / maxPoints;
  const frequenciesHz: number[] = [];
  const magnitude: number[] = [];
  const magnitudeDb: number[] = [];

  for (let b = 0; b < maxPoints; b++) {
    const lo = startIdx + Math.floor(b * stride);
    const hi = Math.min(endIdx + 1, startIdx + Math.floor((b + 1) * stride));
    let bestIdx = lo;
    let bestMag = -1;
    for (let i = lo; i < hi; i++) {
      if (mag[i] > bestMag) {
        bestMag = mag[i];
        bestIdx = i;
      }
    }
    frequenciesHz.push(freq[bestIdx]);
    magnitude.push(mag[bestIdx]);
    magnitudeDb.push(magDb[bestIdx]);
  }

  return { frequenciesHz, magnitude, magnitudeDb };
}

function toCompactVsb(vsb?: VsbFilterAnalysis) {
  if (!vsb) return undefined;
  return {
    frequenciesBasebandHz: Array.from(vsb.frequenciesBasebandHz),
    hUpperShifted: Array.from(vsb.hUpperShifted),
    hLowerShifted: Array.from(vsb.hLowerShifted),
    sumResponse: Array.from(vsb.sumResponse),
    maxDeviation: vsb.maxDeviation,
    satisfiesNoDistortion: vsb.satisfiesNoDistortion,
  };
}

function toFloat32Normalized(samples: Float64Array): Float32Array {
  let maxVal = 0;
  for (let i = 0; i < samples.length; i++) {
    const a = Math.abs(samples[i]);
    if (a > maxVal) maxVal = a;
  }
  const scale = maxVal > 1.0 ? 1.0 / maxVal : 1.0;
  const out = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    out[i] = samples[i] * scale;
  }
  return out;
}

function decimateSpectrumRange(
  freq: Float64Array,
  mag: Float64Array,
  magDb: Float64Array,
  maxPoints: number,
  minF: number,
  maxF: number,
): CompactSpectrumSeries {
  let startIdx = 0;
  let endIdx = freq.length - 1;
  while (startIdx < freq.length && freq[startIdx] < minF) startIdx++;
  while (endIdx > startIdx && freq[endIdx] > maxF) endIdx--;

  const sliceLen = Math.max(1, endIdx - startIdx + 1);
  if (sliceLen <= maxPoints) {
    return {
      frequenciesHz: Array.from(freq.subarray(startIdx, endIdx + 1)),
      magnitude: Array.from(mag.subarray(startIdx, endIdx + 1)),
      magnitudeDb: Array.from(magDb.subarray(startIdx, endIdx + 1)),
    };
  }

  const stride = sliceLen / maxPoints;
  const frequenciesHz: number[] = [];
  const magnitude: number[] = [];
  const magnitudeDb: number[] = [];
  for (let b = 0; b < maxPoints; b++) {
    const lo = startIdx + Math.floor(b * stride);
    const hi = Math.min(endIdx + 1, startIdx + Math.floor((b + 1) * stride));
    let bestIdx = lo;
    let bestMag = -1;
    for (let i = lo; i < hi; i++) {
      if (mag[i] > bestMag) {
        bestMag = mag[i];
        bestIdx = i;
      }
    }
    frequenciesHz.push(freq[bestIdx]);
    magnitude.push(mag[bestIdx]);
    magnitudeDb.push(magDb[bestIdx]);
  }
  return { frequenciesHz, magnitude, magnitudeDb };
}

function decimateMagRangeDb(
  mag: Float64Array,
  minHz: number,
  maxHz: number,
  maxPoints: number,
): { frequenciesHz: number[]; magnitudeDb: number[] } {
  const lo = Math.max(0, Math.floor(minHz));
  const hi = Math.min(mag.length - 1, Math.ceil(maxHz));
  const sliceLen = Math.max(1, hi - lo + 1);
  const eps = 1e-12;
  const frequenciesHz: number[] = [];
  const magnitudeDb: number[] = [];
  if (sliceLen <= maxPoints) {
    for (let k = lo; k <= hi; k++) {
      frequenciesHz.push(k);
      magnitudeDb.push(20 * Math.log10(Math.max(mag[k], eps)));
    }
    return { frequenciesHz, magnitudeDb };
  }
  const stride = sliceLen / maxPoints;
  for (let b = 0; b < maxPoints; b++) {
    const s = lo + Math.floor(b * stride);
    const e = Math.min(hi + 1, lo + Math.floor((b + 1) * stride));
    let bestIdx = s;
    let bestMag = -1;
    for (let k = s; k < e; k++) {
      if (mag[k] > bestMag) {
        bestMag = mag[k];
        bestIdx = k;
      }
    }
    frequenciesHz.push(bestIdx);
    magnitudeDb.push(20 * Math.log10(Math.max(mag[bestIdx], eps)));
  }
  return { frequenciesHz, magnitudeDb };
}

function prepareVoiceAt8192(
  samples: Float64Array,
  sourceRate: number,
): Float64Array {
  const targetRate = SIMULATION_CONFIG.FDM_LAB.VOICE_RATE_HZ;
  const targetLen = SIMULATION_CONFIG.FDM_LAB.VOICE_FFT_SIZE;
  const resampled = resampleSinc(samples, sourceRate, targetRate);
  const out = new Float64Array(targetLen);
  const copyLen = Math.min(targetLen, resampled.length);
  let peak = 0;
  for (let i = 0; i < copyLen; i++) {
    const a = Math.abs(resampled[i]);
    if (a > peak) peak = a;
  }
  const scale = peak > 1e-9 ? 1.0 / peak : 1.0;
  for (let i = 0; i < copyLen; i++) {
    out[i] = resampled[i] * scale;
  }
  return out;
}

function makeTone(freqHz: number, sampleRate: number, length: number): Float64Array {
  const out = new Float64Array(length);
  const omega = (2 * Math.PI * freqHz) / sampleRate;
  for (let i = 0; i < length; i++) {
    out[i] = Math.cos(omega * i);
  }
  return out;
}

self.onmessage = (event: MessageEvent<DspWorkerRequest>) => {
  const t0 = performance.now();
  const req = event.data;
  const emptySpec: CompactSpectrumSeries = {
    frequenciesHz: [],
    magnitude: [],
    magnitudeDb: [],
  };
  const emptyTime: CompactTimeSeries = {
    timeMs: [],
    message: [],
    modulated: [],
    envelopePos: [],
    envelopeNeg: [],
  };

  if (req.kind === 'superhet' && req.superhetParams) {
    const p = req.superhetParams;
    const interferer = makeTone(
      SIMULATION_CONFIG.SUPERHET_LAB.interfererToneHz,
      req.sampleRate,
      req.messageSamples.length,
    );
    const res = runSuperhet(req.messageSamples, interferer, p);

    const fftSize = SIMULATION_CONFIG.SPECTRUM_FFT_SIZE;
    const specOpts = { windowType: 'hann' as const, fftSize, twoSided: false };
    const antRaw = computeSpectrum(res.antennaSignal.samples, req.sampleRate, specOpts);
    const rfRaw = computeSpectrum(res.afterRf.samples, req.sampleRate, specOpts);
    const mixRaw = computeSpectrum(res.afterMixer.samples, req.sampleRate, specOpts);
    const ifRaw = computeSpectrum(res.afterIf.samples, req.sampleRate, specOpts);

    const maxSpecPts = SIMULATION_CONFIG.UI.MAX_SPECTRUM_PLOT_POINTS;
    const nyq = SIMULATION_CONFIG.NYQUIST_HZ;
    const antennaSpectrum = decimateSpectrumRange(
      antRaw.frequenciesHz,
      antRaw.magnitude,
      antRaw.magnitudeDb,
      maxSpecPts,
      0,
      nyq,
    );
    const afterRfSpectrum = decimateSpectrumRange(
      rfRaw.frequenciesHz,
      rfRaw.magnitude,
      rfRaw.magnitudeDb,
      maxSpecPts,
      0,
      nyq,
    );
    const afterMixerSpectrum = decimateSpectrumRange(
      mixRaw.frequenciesHz,
      mixRaw.magnitude,
      mixRaw.magnitudeDb,
      maxSpecPts,
      0,
      nyq,
    );
    const afterIfSpectrum = decimateSpectrumRange(
      ifRaw.frequenciesHz,
      ifRaw.magnitude,
      ifRaw.magnitudeDb,
      maxSpecPts,
      0,
      nyq,
    );

    const rfFilterDb = afterRfSpectrum.frequenciesHz.map((f) => {
      const h = evaluateButterworthBandpass(f, p.stationFreqHz, p.rfBandwidthHz, p.rfOrder);
      return 20 * Math.log10(Math.max(h, 1e-6));
    });
    const ifFilterDb = afterIfSpectrum.frequenciesHz.map((f) => {
      const h = evaluateButterworthBandpass(f, p.ifFreqHz, p.ifBandwidthHz, p.ifOrder);
      return 20 * Math.log10(Math.max(h, 1e-6));
    });

    const originalAudio = toFloat32Normalized(req.messageSamples);
    const modulatedAudio = toFloat32Normalized(res.afterIf.samples);
    const recoveredAudio = toFloat32Normalized(res.alignedRecovered);

    const response: DspWorkerResponse = {
      requestId: req.requestId,
      kind: 'superhet',
      elapsedMs: performance.now() - t0,
      timeSeries: emptyTime,
      messageSpectrum: emptySpec,
      modulatedSpectrum: antennaSpectrum,
      superhet: {
        loFreqHz: res.loFreqHz,
        imageFreqHz: res.imageFreqHz,
        rfBandwidthBelow2If: res.rfBandwidthBelow2If,
        imageInsideRfBand: res.imageInsideRfBand,
        warning: res.warning,
        correlation: res.correlation,
        nmse: res.nmse,
        imageRejectionMeasuredDb: res.imageRejectionMeasuredDb,
        imageRejectionTheoryDb: res.imageRejectionTheoryDb,
        adjacentRejectionMeasuredDb: res.adjacentRejectionMeasuredDb,
        adjacentRejectionTheoryDb: res.adjacentRejectionTheoryDb,
        agcGainDb: res.agcGainDb,
        antennaSpectrum,
        afterRfSpectrum,
        afterMixerSpectrum,
        afterIfSpectrum,
        rfFilterDb,
        ifFilterDb,
      },
      audioBuffers: {
        original: originalAudio,
        modulated: modulatedAudio,
        recovered: recoveredAudio,
      },
    };
    const transferables: Transferable[] = [
      originalAudio.buffer,
      modulatedAudio.buffer,
      recoveredAudio.buffer,
    ];
    (self as unknown as DedicatedWorkerGlobalScope).postMessage(response, transferables);
    return;
  }

  if (req.kind === 'fdmGroup' && req.fdmGroupParams) {
    const { convention, userChannel, selectedRxChannel } = req.fdmGroupParams;
    const { NUM_GROUP_CHANNELS, VOICE_RATE_HZ, VOICE_FFT_SIZE } = SIMULATION_CONFIG.FDM_LAB;
    const userVoice = prepareVoiceAt8192(req.messageSamples, req.sampleRate);
    const voices: Float64Array[] = [];
    for (let k = 1; k <= NUM_GROUP_CHANNELS; k++) {
      if (k === userChannel) {
        voices.push(userVoice);
      } else {
        voices.push(makeTone(400 + (k - 1) * 220, VOICE_RATE_HZ, VOICE_FFT_SIZE));
      }
    }

    const res = runFdmGroup(voices, convention);
    const dec = decimateMagRangeDb(
      res.compositeSpectrumMag,
      0,
      120_000,
      SIMULATION_CONFIG.UI.MAX_SPECTRUM_PLOT_POINTS,
    );

    const rxIdx = Math.max(0, Math.min(NUM_GROUP_CHANNELS - 1, selectedRxChannel - 1));
    const userIdx = Math.max(0, Math.min(NUM_GROUP_CHANNELS - 1, userChannel - 1));
    const origResampled = resampleSinc(
      voices[userIdx],
      VOICE_RATE_HZ,
      SIMULATION_CONFIG.SAMPLE_RATE_HZ,
    );
    const recResampled = resampleSinc(
      res.recoveredVoices[rxIdx],
      VOICE_RATE_HZ,
      SIMULATION_CONFIG.SAMPLE_RATE_HZ,
    );

    const originalAudio = toFloat32Normalized(origResampled);
    const emptyAudio = new Float32Array(0);
    const recoveredAudio = toFloat32Normalized(recResampled);

    const response: DspWorkerResponse = {
      requestId: req.requestId,
      kind: 'fdmGroup',
      elapsedMs: performance.now() - t0,
      timeSeries: emptyTime,
      messageSpectrum: emptySpec,
      modulatedSpectrum: emptySpec,
      fdmGroup: {
        plan: res.plan,
        spectrumFreqHz: dec.frequenciesHz,
        spectrumMagDb: dec.magnitudeDb,
        correlations: res.correlations,
        crosstalkDb: res.crosstalkDb,
        occupiedLowHz: res.occupiedLowHz,
        occupiedHighHz: res.occupiedHighHz,
      },
      audioBuffers: {
        original: originalAudio,
        modulated: emptyAudio,
        recovered: recoveredAudio,
      },
    };
    const transferables: Transferable[] = [
      originalAudio.buffer,
      recoveredAudio.buffer,
    ];
    (self as unknown as DedicatedWorkerGlobalScope).postMessage(response, transferables);
    return;
  }

  if (req.kind === 'fdmSupergroup' && req.fdmSupergroupParams) {
    const { convention, userChannel } = req.fdmSupergroupParams;
    const {
      NUM_SUPERGROUP_GROUPS,
      NUM_GROUP_CHANNELS,
      VOICE_RATE_HZ,
      VOICE_FFT_SIZE,
      SAMPLE_CHANNEL_INDICES,
    } = SIMULATION_CONFIG.FDM_LAB;
    const userVoice = prepareVoiceAt8192(req.messageSamples, req.sampleRate);
    const groupComposites = [];
    const allVoices: Float64Array[] = [];

    for (let g = 0; g < NUM_SUPERGROUP_GROUPS; g++) {
      const voices: Float64Array[] = [];
      for (let k = 1; k <= NUM_GROUP_CHANNELS; k++) {
        const globalIdx = g * NUM_GROUP_CHANNELS + (k - 1);
        const v =
          g === 0 && k === userChannel
            ? userVoice
            : makeTone(350 + ((globalIdx * 173) % 2700), VOICE_RATE_HZ, VOICE_FFT_SIZE);
        voices.push(v);
        allVoices.push(v);
      }
      groupComposites.push(buildGroupSpectrum(voices, convention));
    }

    const sampleRefs = SAMPLE_CHANNEL_INDICES.map((zeroIdx) => ({
      channel: zeroIdx + 1,
      voice: allVoices[zeroIdx],
    }));

    const res = runFdmSupergroup(groupComposites, convention, sampleRefs);
    const dec = decimateMagRangeDb(
      res.compositeSpectrumMag,
      300_000,
      560_000,
      SIMULATION_CONFIG.UI.MAX_SPECTRUM_PLOT_POINTS,
    );

    const emptyAudio = new Float32Array(0);
    const response: DspWorkerResponse = {
      requestId: req.requestId,
      kind: 'fdmSupergroup',
      elapsedMs: performance.now() - t0,
      timeSeries: emptyTime,
      messageSpectrum: emptySpec,
      modulatedSpectrum: emptySpec,
      fdmSupergroup: {
        groupPlan: res.groupPlan,
        spectrumFreqHz: dec.frequenciesHz,
        spectrumMagDb: dec.magnitudeDb,
        occupiedLowHz: res.occupiedLowHz,
        occupiedHighHz: res.occupiedHighHz,
        sampleRecovered: res.sampleRecovered,
      },
      audioBuffers: {
        original: emptyAudio,
        modulated: emptyAudio,
      },
    };
    (self as unknown as DedicatedWorkerGlobalScope).postMessage(response);
    return;
  }

  if (req.kind === 'stereo' && req.stereoParams) {
    const p = req.stereoParams;
    const { AUDIO_RATE_HZ, AUDIO_FFT_SIZE } = SIMULATION_CONFIG.STEREO_LAB;
    const leftTone = makeTone(1000, AUDIO_RATE_HZ, AUDIO_FFT_SIZE);
    const rightTone = makeTone(2500, AUDIO_RATE_HZ, AUDIO_FFT_SIZE);
    const zeros = new Float64Array(AUDIO_FFT_SIZE);

    const leftIn = p.messageChoice === 'R-only' ? zeros : leftTone;
    const rightIn = p.messageChoice === 'L-only' ? zeros : rightTone;

    const res = runStereo(leftIn, rightIn, p);
    const mpxSpec = realToComplexSpectrum(res.composite);
    const mpxMag = oneSidedMagnitude(mpxSpec);
    const dec = decimateMagRangeDb(
      mpxMag,
      0,
      80_000,
      SIMULATION_CONFIG.UI.MAX_SPECTRUM_PLOT_POINTS,
    );

    const leftResampled = resampleSinc(
      res.left,
      AUDIO_RATE_HZ,
      SIMULATION_CONFIG.SAMPLE_RATE_HZ,
    );
    const rightResampled = resampleSinc(
      res.right,
      AUDIO_RATE_HZ,
      SIMULATION_CONFIG.SAMPLE_RATE_HZ,
    );
    const monoResampled = resampleSinc(
      res.mono,
      AUDIO_RATE_HZ,
      SIMULATION_CONFIG.SAMPLE_RATE_HZ,
    );

    const leftAudio = toFloat32Normalized(leftResampled);
    const rightAudio = toFloat32Normalized(rightResampled);
    const monoAudio = toFloat32Normalized(monoResampled);
    const emptyAudio = new Float32Array(0);

    const response: DspWorkerResponse = {
      requestId: req.requestId,
      kind: 'stereo',
      elapsedMs: performance.now() - t0,
      timeSeries: emptyTime,
      messageSpectrum: emptySpec,
      modulatedSpectrum: emptySpec,
      stereo: {
        stereoIndicator: res.stereoIndicator,
        correlationL: res.correlationL,
        correlationR: res.correlationR,
        separationDb: res.separationDb,
        theorySeparationDb: res.theorySeparationDb,
        mpxFreqHz: dec.frequenciesHz,
        mpxMagDb: dec.magnitudeDb,
        leftAudio,
        rightAudio,
        monoAudio,
      },
      audioBuffers: {
        original: emptyAudio,
        modulated: emptyAudio,
      },
    };
    const transferables: Transferable[] = [
      leftAudio.buffer,
      rightAudio.buffer,
      monoAudio.buffer,
    ];
    (self as unknown as DedicatedWorkerGlobalScope).postMessage(response, transferables);
    return;
  }

  if (req.kind === 'qam' && req.qamParams) {
    const p = req.qamParams;
    const len = req.messageSamples.length;
    const x1 = makeTone(p.tone1Hz, req.sampleRate, len);
    const x2 = makeTone(p.tone2Hz, req.sampleRate, len);
    const res = runQam(x1, x2, p, req.sampleRate);

    const compSpecRaw = computeSpectrum(res.composite.samples, req.sampleRate, {
      windowType: 'hann',
      fftSize: SIMULATION_CONFIG.SPECTRUM_FFT_SIZE,
      twoSided: false,
    });
    const compositeSpectrum = decimateSpectrum(
      compSpecRaw.frequenciesHz,
      compSpecRaw.magnitude,
      compSpecRaw.magnitudeDb,
      SIMULATION_CONFIG.UI.MAX_SPECTRUM_PLOT_POINTS,
      false,
      p.carrierFreqHz,
      p.bandwidthHz,
    );

    const trim = Math.min(SIMULATION_CONFIG.QAM_LAB.EDGE_TRIM_SAMPLES, Math.floor(len * 0.05));
    let dotY1X1 = 0;
    let dotX1X1 = 0;
    for (let i = trim; i < len - trim; i++) {
      dotY1X1 += res.recovered1[i] * x1[i];
      dotX1X1 += x1[i] * x1[i];
    }
    const measuredY1AmpFromX1 = dotX1X1 > 0 ? dotY1X1 / dotX1X1 : 0;

    const maxTimePts = SIMULATION_CONFIG.UI.MAX_TIME_PLOT_POINTS;
    const dec1 = decimateWaveform(x1, req.sampleRate, req.timeWindowMs, maxTimePts);
    const timeMs = dec1.indices.map((idx) => (idx * 1000) / req.sampleRate);

    const originalAudio = toFloat32Normalized(x1);
    const modulatedAudio = toFloat32Normalized(res.composite.samples);
    const recoveredAudio = toFloat32Normalized(res.recovered1);

    const response: DspWorkerResponse = {
      requestId: req.requestId,
      kind: 'qam',
      elapsedMs: performance.now() - t0,
      timeSeries: emptyTime,
      messageSpectrum: emptySpec,
      modulatedSpectrum: compositeSpectrum,
      qam: {
        corr11: res.corr11,
        corr12: res.corr12,
        corr21: res.corr21,
        corr22: res.corr22,
        measuredBandwidthHz: res.measuredBandwidthHz,
        measuredY1AmpFromX1,
        compositeSpectrum,
        timeMs,
        x1: dec1.values,
        x2: dec1.indices.map((idx) => x2[idx]),
        y1: dec1.indices.map((idx) => res.recovered1[idx]),
        y2: dec1.indices.map((idx) => res.recovered2[idx]),
      },
      audioBuffers: {
        original: originalAudio,
        modulated: modulatedAudio,
        recovered: recoveredAudio,
      },
    };
    const transferables: Transferable[] = [
      originalAudio.buffer,
      modulatedAudio.buffer,
      recoveredAudio.buffer,
    ];
    (self as unknown as DedicatedWorkerGlobalScope).postMessage(response, transferables);
    return;
  }

  if (req.kind === 'noiseNarrowband' && req.noiseNarrowbandParams) {
    const p = req.noiseNarrowbandParams;
    const nyquist = req.sampleRate / 2;
    const lowHz = p.carrierFreqHz - p.bandwidthHz;
    const highHz = p.carrierFreqHz + p.bandwidthHz;
    const warning =
      lowHz <= 0 || highHz >= nyquist
        ? `Passband [${lowHz.toFixed(0)} Hz, ${highHz.toFixed(0)} Hz] exceeds (0, ${nyquist.toFixed(0)} Hz) Nyquist range.`
        : undefined;

    const nbResult = analyzeNarrowbandNoise({
      sampleRate: req.sampleRate,
      carrierFreqHz: p.carrierFreqHz,
      bandwidthHz: p.bandwidthHz,
      seconds: p.seconds,
      seed: p.seed,
      sineAmplitude: p.sineAmplitude,
    });

    const nSamples = nbResult.noise.samples.length;
    const whiteRef = generateGaussianNoise(nSamples, 1.0, p.seed);
    const fftSize = SIMULATION_CONFIG.SPECTRUM_FFT_SIZE;
    const whiteSpecRaw = computeSpectrum(whiteRef, req.sampleRate, {
      windowType: 'hann',
      fftSize,
      twoSided: req.spectrumTwoSided,
    });
    const bpSpecRaw = computeSpectrum(nbResult.noise.samples, req.sampleRate, {
      windowType: 'hann',
      fftSize,
      twoSided: req.spectrumTwoSided,
    });

    const maxSpecPts = SIMULATION_CONFIG.UI.MAX_SPECTRUM_PLOT_POINTS;
    const whiteSpectrum = decimateSpectrum(
      whiteSpecRaw.frequenciesHz,
      whiteSpecRaw.magnitude,
      whiteSpecRaw.magnitudeDb,
      maxSpecPts,
      req.spectrumTwoSided,
      p.carrierFreqHz,
      p.bandwidthHz,
    );
    const bandpassSpectrum = decimateSpectrum(
      bpSpecRaw.frequenciesHz,
      bpSpecRaw.magnitude,
      bpSpecRaw.magnitudeDb,
      maxSpecPts,
      req.spectrumTwoSided,
      p.carrierFreqHz,
      p.bandwidthHz,
    );

    const maxTimePts = SIMULATION_CONFIG.UI.MAX_TIME_PLOT_POINTS;
    const trimOffset = Math.min(
      SIMULATION_CONFIG.NOISE_LAB.EDGE_TRIM_SAMPLES,
      Math.floor(nSamples / 8),
    );
    const nIDec = decimateWaveform(
      nbResult.nI.subarray(trimOffset),
      req.sampleRate,
      req.timeWindowMs,
      maxTimePts,
    );
    const timeMs = nIDec.indices.map((idx) => (idx * 1000) / req.sampleRate);
    const nQSub = nbResult.nQ.subarray(trimOffset);

    const emptySpec: CompactSpectrumSeries = {
      frequenciesHz: [],
      magnitude: [],
      magnitudeDb: [],
    };
    const emptyAudio = new Float32Array(0);

    const response: DspWorkerResponse = {
      requestId: req.requestId,
      kind: 'noiseNarrowband',
      elapsedMs: performance.now() - t0,
      timeSeries: {
        timeMs,
        message: nIDec.values,
        modulated: [],
        envelopePos: [],
        envelopeNeg: [],
      },
      messageSpectrum: emptySpec,
      modulatedSpectrum: emptySpec,
      noiseNarrowband: {
        whiteSpectrum,
        bandpassSpectrum,
        timeMs,
        nI: nIDec.values,
        nQ: nIDec.indices.map((idx) => nQSub[idx]),
        histogramX: Array.from(nbResult.stats.histogramX),
        histogramPdf: Array.from(nbResult.stats.histogramPdf),
        rayleighPdf: Array.from(nbResult.stats.rayleighPdf),
        ricianPdf: nbResult.stats.ricianPdf
          ? Array.from(nbResult.stats.ricianPdf)
          : undefined,
        sigma: nbResult.stats.sigma,
        varianceN: nbResult.varianceN,
        varianceI: nbResult.varianceI,
        varianceQ: nbResult.varianceQ,
        correlationIQ: nbResult.correlationIQ,
        ksStatistic: nbResult.stats.ksStatistic,
        warning,
      },
      audioBuffers: {
        original: emptyAudio,
        modulated: emptyAudio,
      },
    };
    (self as unknown as DedicatedWorkerGlobalScope).postMessage(response);
    return;
  }

  if (req.kind === 'noiseChain' && req.noiseChainParams) {
    const rawSignal: Signal = {
      samples: req.messageSamples,
      sampleRate: req.sampleRate,
      meta: { label: req.messageLabel, bandwidthHz: req.noiseChainParams.bandwidthHz },
    };
    const chainRes = runNoiseChain(rawSignal, req.noiseChainParams);

    const maxTimePts = SIMULATION_CONFIG.UI.MAX_TIME_PLOT_POINTS;
    const recTimeDec = decimateWaveform(
      chainRes.alignedRecovered,
      req.sampleRate,
      req.timeWindowMs,
      maxTimePts,
    );
    const timeMs = recTimeDec.indices.map((idx) => (idx * 1000) / req.sampleRate);

    // Normalize original message to unit peak to match alignedRecovered scale
    let maxMsg = 0;
    for (let i = 0; i < req.messageSamples.length; i++) {
      const a = Math.abs(req.messageSamples[i]);
      if (a > maxMsg) maxMsg = a;
    }
    const msgScale = maxMsg > 0 ? 1 / maxMsg : 1;

    const emptySpec: CompactSpectrumSeries = {
      frequenciesHz: [],
      magnitude: [],
      magnitudeDb: [],
    };
    const originalAudio = toFloat32Normalized(req.messageSamples);
    const modulatedAudio = toFloat32Normalized(chainRes.noisyReceived.samples);
    const recoveredAudio = toFloat32Normalized(chainRes.alignedRecovered);

    const response: DspWorkerResponse = {
      requestId: req.requestId,
      kind: 'noiseChain',
      elapsedMs: performance.now() - t0,
      timeSeries: {
        timeMs,
        message: recTimeDec.indices.map((idx) => req.messageSamples[idx] * msgScale),
        modulated: recTimeDec.indices.map((idx) => chainRes.noisyReceived.samples[idx]),
        envelopePos: [],
        envelopeNeg: [],
        recovered: recTimeDec.values,
      },
      messageSpectrum: emptySpec,
      modulatedSpectrum: emptySpec,
      noiseChain: {
        snrInMeasuredDb: chainRes.snrInMeasuredDb,
        snrOutDb: chainRes.snrOutDb,
        figureOfMeritDb: chainRes.figureOfMeritDb,
        theoreticalFigureOfMeritDb: chainRes.theoreticalFigureOfMeritDb,
        correlation: chainRes.correlation,
        nmse: chainRes.nmse,
        transmissionBandwidthHz: chainRes.transmissionBandwidthHz,
        normalizedBandwidth: chainRes.normalizedBandwidth,
        warning: chainRes.warning,
      },
      audioBuffers: {
        original: originalAudio,
        modulated: modulatedAudio,
        recovered: recoveredAudio,
      },
    };
    const transferables: Transferable[] = [
      originalAudio.buffer,
      modulatedAudio.buffer,
      recoveredAudio.buffer,
    ];
    (self as unknown as DedicatedWorkerGlobalScope).postMessage(
      response,
      transferables,
    );
    return;
  }

  if (req.kind === 'noiseSweep' && req.noiseSweepParams) {
    const rawSignal: Signal = {
      samples: req.messageSamples,
      sampleRate: req.sampleRate,
      meta: { label: req.messageLabel },
    };
    const { configs, snrInDbList } = req.noiseSweepParams;
    const noiseSweep: NoiseSweepEntry[] = configs.map((cfg) => ({
      result: runSnrSweep(rawSignal, cfg.params, snrInDbList),
      normalizedBandwidth: cfg.normalizedBandwidth,
    }));

    const emptySpec: CompactSpectrumSeries = {
      frequenciesHz: [],
      magnitude: [],
      magnitudeDb: [],
    };
    const emptyAudio = new Float32Array(0);
    const response: DspWorkerResponse = {
      requestId: req.requestId,
      kind: 'noiseSweep',
      elapsedMs: performance.now() - t0,
      timeSeries: {
        timeMs: [],
        message: [],
        modulated: [],
        envelopePos: [],
        envelopeNeg: [],
      },
      messageSpectrum: emptySpec,
      modulatedSpectrum: emptySpec,
      noiseSweep,
      audioBuffers: {
        original: emptyAudio,
        modulated: emptyAudio,
      },
    };
    (self as unknown as DedicatedWorkerGlobalScope).postMessage(response);
    return;
  }

  if (req.kind === 'angle' && req.angleModParams && req.angleDemodParams) {
    const rawSignal: Signal = {
      samples: req.messageSamples,
      sampleRate: req.sampleRate,
      meta: { label: req.messageLabel, bandwidthHz: req.angleModParams.bandwidthHz },
    };

    const angleModResult = runAngleModulation(rawSignal, req.angleModParams);
    const angleDemodResult = runAngleDemodulation(angleModResult, req.angleDemodParams);

    const fftSize = SIMULATION_CONFIG.SPECTRUM_FFT_SIZE;
    const msgSpecRaw = computeSpectrum(angleModResult.normalizedMessage, req.sampleRate, {
      windowType: 'hann',
      fftSize,
      twoSided: req.spectrumTwoSided,
    });
    const modSpecRaw = computeSpectrum(angleModResult.modulatedSignal.samples, req.sampleRate, {
      windowType: 'hann',
      fftSize,
      twoSided: req.spectrumTwoSided,
    });
    const recSpecRaw = computeSpectrum(angleDemodResult.alignedRecovered, req.sampleRate, {
      windowType: 'hann',
      fftSize,
      twoSided: req.spectrumTwoSided,
    });

    const maxSpecPts = SIMULATION_CONFIG.UI.MAX_SPECTRUM_PLOT_POINTS;
    const spanW = Math.max(
      req.angleModParams.bandwidthHz,
      angleModResult.metrics.carsonBandwidthHz * 0.5,
    );
    const messageSpectrum = decimateSpectrum(
      msgSpecRaw.frequenciesHz,
      msgSpecRaw.magnitude,
      msgSpecRaw.magnitudeDb,
      maxSpecPts,
      req.spectrumTwoSided,
      req.angleModParams.carrierFreqHz,
      spanW,
    );
    const modulatedSpectrum = decimateSpectrum(
      modSpecRaw.frequenciesHz,
      modSpecRaw.magnitude,
      modSpecRaw.magnitudeDb,
      maxSpecPts,
      req.spectrumTwoSided,
      req.angleModParams.carrierFreqHz,
      spanW,
    );
    const recoveredSpectrum = decimateSpectrum(
      recSpecRaw.frequenciesHz,
      recSpecRaw.magnitude,
      recSpecRaw.magnitudeDb,
      maxSpecPts,
      req.spectrumTwoSided,
      req.angleModParams.carrierFreqHz,
      spanW,
    );

    const maxTimePts = SIMULATION_CONFIG.UI.MAX_TIME_PLOT_POINTS;
    const modTimeDec = decimateWaveform(
      angleModResult.modulatedSignal.samples,
      req.sampleRate,
      req.timeWindowMs,
      maxTimePts,
    );

    const timeMs = modTimeDec.indices.map((idx) => (idx * 1000) / req.sampleRate);
    const ac = req.angleModParams.carrierAmp;
    const timeSeries: CompactTimeSeries = {
      timeMs,
      message: modTimeDec.indices.map((idx) => angleModResult.normalizedMessage[idx]),
      modulated: modTimeDec.values,
      envelopePos: modTimeDec.indices.map(() => ac),
      envelopeNeg: modTimeDec.indices.map(() => -ac),
      instantaneousFreqHz: modTimeDec.indices.map(
        (idx) => angleModResult.instantaneousFreqHz[idx],
      ),
      recovered: modTimeDec.indices.map((idx) => angleDemodResult.alignedRecovered[idx]),
    };

    const originalAudio = toFloat32Normalized(angleModResult.normalizedMessage);
    const modulatedAudio = toFloat32Normalized(angleModResult.modulatedSignal.samples);
    const recoveredAudio = toFloat32Normalized(angleDemodResult.alignedRecovered);

    const response: DspWorkerResponse = {
      requestId: req.requestId,
      kind: 'angle',
      elapsedMs: performance.now() - t0,
      timeSeries,
      messageSpectrum,
      modulatedSpectrum,
      recoveredSpectrum,
      angleModMetrics: angleModResult.metrics,
      angleDemodMetrics: {
        correlation: angleDemodResult.correlation,
        nmse: angleDemodResult.nmse,
      },
      audioBuffers: {
        original: originalAudio,
        modulated: modulatedAudio,
        recovered: recoveredAudio,
      },
    };

    const transferables: Transferable[] = [
      originalAudio.buffer,
      modulatedAudio.buffer,
      recoveredAudio.buffer,
    ];
    (self as unknown as DedicatedWorkerGlobalScope).postMessage(
      response,
      transferables,
    );
    return;
  }

  if (!req.modulationParams) return;

  const rawSignal: Signal = {
    samples: req.messageSamples,
    sampleRate: req.sampleRate,
    meta: { label: req.messageLabel, bandwidthHz: req.modulationParams.bandwidthHz },
  };

  const modResult = runModulation(rawSignal, req.modulationParams);

  let demodResult: DemodulationResult | undefined;
  if (req.runDemodulation && req.demodulationParams) {
    demodResult = runDemodulation(
      modResult.modulatedSignal,
      modResult.normalizedMessage,
      req.demodulationParams,
      { computePhaseSweep: req.demodulationParams.detector === 'coherent' },
    );
  }

  let matrixResults: MatrixCellResult[] | undefined;
  if (req.runDemodulation && req.runMatrix && req.demodulationParams) {
    matrixResults = evaluateCompatibilityMatrix(rawSignal, {
      carrierFreqHz: req.modulationParams.carrierFreqHz,
      carrierAmp: req.modulationParams.carrierAmp,
      bandwidthHz: req.modulationParams.bandwidthHz,
      modIndex: req.modulationParams.modIndex,
      vestigeHz: req.modulationParams.vestigeHz,
      pilotRatio: req.modulationParams.pilotRatio,
      rcTimeConstantMs: req.demodulationParams.rcTimeConstantMs,
      phaseErrorDeg: req.demodulationParams.phaseErrorDeg,
      freqErrorHz: req.demodulationParams.freqErrorHz,
      pilotRecoveryMethod: req.demodulationParams.pilotRecoveryMethod,
    });
  }

  // Spectra
  const fftSize = SIMULATION_CONFIG.SPECTRUM_FFT_SIZE;
  const msgSpecRaw = computeSpectrum(modResult.normalizedMessage, req.sampleRate, {
    windowType: 'hann',
    fftSize,
    twoSided: req.spectrumTwoSided,
  });
  const modSpecRaw = computeSpectrum(modResult.modulatedSignal.samples, req.sampleRate, {
    windowType: 'hann',
    fftSize,
    twoSided: req.spectrumTwoSided,
  });

  const maxSpecPts = SIMULATION_CONFIG.UI.MAX_SPECTRUM_PLOT_POINTS;
  const messageSpectrum = decimateSpectrum(
    msgSpecRaw.frequenciesHz,
    msgSpecRaw.magnitude,
    msgSpecRaw.magnitudeDb,
    maxSpecPts,
    req.spectrumTwoSided,
    req.modulationParams.carrierFreqHz,
    req.modulationParams.bandwidthHz,
  );
  const modulatedSpectrum = decimateSpectrum(
    modSpecRaw.frequenciesHz,
    modSpecRaw.magnitude,
    modSpecRaw.magnitudeDb,
    maxSpecPts,
    req.spectrumTwoSided,
    req.modulationParams.carrierFreqHz,
    req.modulationParams.bandwidthHz,
  );

  let recoveredSpectrum: CompactSpectrumSeries | undefined;
  if (demodResult) {
    const recSpecRaw = computeSpectrum(
      demodResult.alignedRecovered,
      req.sampleRate,
      {
        windowType: 'hann',
        fftSize,
        twoSided: req.spectrumTwoSided,
      },
    );
    recoveredSpectrum = decimateSpectrum(
      recSpecRaw.frequenciesHz,
      recSpecRaw.magnitude,
      recSpecRaw.magnitudeDb,
      maxSpecPts,
      req.spectrumTwoSided,
      req.modulationParams.carrierFreqHz,
      req.modulationParams.bandwidthHz,
    );
  }

  // Time-domain decimation on the same sample indices
  const maxTimePts = SIMULATION_CONFIG.UI.MAX_TIME_PLOT_POINTS;
  const modTimeDec = decimateWaveform(
    modResult.modulatedSignal.samples,
    req.sampleRate,
    req.timeWindowMs,
    maxTimePts,
  );

  const timeMs = modTimeDec.indices.map((idx) => (idx * 1000) / req.sampleRate);
  const messageVals = modTimeDec.indices.map((idx) => modResult.normalizedMessage[idx]);
  const envPos = modTimeDec.indices.map((idx) =>
    req.modulationParams!.scheme === 'AM'
      ? modResult.envelope[idx]
      : modResult.rectifiedEnvelope[idx],
  );
  const envNeg = modTimeDec.indices.map((idx) =>
    req.modulationParams!.scheme === 'AM'
      ? -modResult.envelope[idx]
      : -modResult.rectifiedEnvelope[idx],
  );

  const timeSeries: CompactTimeSeries = {
    timeMs,
    message: messageVals,
    modulated: modTimeDec.values,
    envelopePos: envPos,
    envelopeNeg: envNeg,
    recovered: demodResult
      ? modTimeDec.indices.map((idx) => demodResult!.alignedRecovered[idx])
      : undefined,
    desired: demodResult?.desiredComponent
      ? modTimeDec.indices.map((idx) => demodResult!.desiredComponent![idx])
      : undefined,
    interference: demodResult?.interferenceComponent
      ? modTimeDec.indices.map((idx) => demodResult!.interferenceComponent![idx])
      : undefined,
    recoveredCarrier: demodResult?.recoveredCarrier
      ? modTimeDec.indices.map((idx) => demodResult!.recoveredCarrier![idx])
      : undefined,
  };

  const originalAudio = toFloat32Normalized(modResult.normalizedMessage);
  const modulatedAudio = toFloat32Normalized(modResult.modulatedSignal.samples);
  const recoveredAudio = demodResult
    ? toFloat32Normalized(demodResult.alignedRecovered)
    : undefined;

  const response: DspWorkerResponse = {
    requestId: req.requestId,
    elapsedMs: performance.now() - t0,
    timeSeries,
    messageSpectrum,
    modulatedSpectrum,
    recoveredSpectrum,
    modulationMetrics: modResult.metrics,
    vsbAnalysis: toCompactVsb(modResult.vsbAnalysis),
    demodMetrics: demodResult
      ? {
          correlation: demodResult.correlation,
          nmse: demodResult.nmse,
          diagonalClippingDetected: demodResult.diagonalClippingDetected,
          excessiveRippleDetected: demodResult.excessiveRippleDetected,
          phaseCurve: demodResult.phaseCurve,
        }
      : undefined,
    matrixResults,
    audioBuffers: {
      original: originalAudio,
      modulated: modulatedAudio,
      recovered: recoveredAudio,
    },
  };

  const transferables: Transferable[] = [
    originalAudio.buffer,
    modulatedAudio.buffer,
  ];
  if (recoveredAudio) transferables.push(recoveredAudio.buffer);

  (self as unknown as DedicatedWorkerGlobalScope).postMessage(
    response,
    transferables,
  );
};
