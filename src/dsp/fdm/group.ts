import { SIMULATION_CONFIG } from '../../config/simulationConfig';
import { meanSquarePower, pearsonCorrelation } from '../metrics';
import type { FdmConvention, FdmGroupResult } from '../types';
import { buildBasicGroupPlan } from './plan';
import {
  type ComplexSpectrum,
  createComplexSpectrum,
  extractBand,
  hermitianIfft,
  oneSidedMagnitude,
  realToComplexSpectrum,
  translateBand,
} from './translate';

/**
 * Builds the 12-channel Basic Group one-sided complex spectrum (M = 2^18, fs = 262,144 Hz, 1 Hz/bin)
 * from 12 voice signals at 8,192 Hz (N = 8,192, T = 1 s).
 */
export function buildGroupSpectrum(
  voices: Float64Array[],
  convention: FdmConvention = 'lsb-64-108',
): ComplexSpectrum {
  const {
    GROUP_FFT_SIZE,
    NUM_GROUP_CHANNELS,
    SLOT_WIDTH_HZ,
    VOICE_FFT_SIZE,
  } = SIMULATION_CONFIG.FDM_LAB;

  if (voices.length !== NUM_GROUP_CHANNELS) {
    throw new Error(
      `FDM basic group requires ${NUM_GROUP_CHANNELS} voice channels, got ${voices.length}`,
    );
  }

  const plan = buildBasicGroupPlan(convention);
  const groupSpec = createComplexSpectrum(GROUP_FFT_SIZE);

  for (let i = 0; i < NUM_GROUP_CHANNELS; i++) {
    const voice = voices[i];
    if (voice.length !== VOICE_FFT_SIZE) {
      throw new Error(
        `Voice channel ${i + 1} must have ${VOICE_FFT_SIZE} samples (1 s at 8192 Hz), got ${voice.length}`,
      );
    }
    const voiceSpec = realToComplexSpectrum(voice);
    const slot = plan[i];
    translateBand(
      voiceSpec,
      0,
      SLOT_WIDTH_HZ,
      groupSpec,
      slot.carrierHz,
      slot.sideband,
    );
  }

  return groupSpec;
}

/**
 * Measures the lowest and highest active frequency bins from a one-sided magnitude spectrum.
 */
export function measureActiveBandHz(mag: Float64Array): {
  occupiedLowHz: number;
  occupiedHighHz: number;
} {
  let maxMag = 0;
  for (let k = 0; k < mag.length; k++) {
    if (mag[k] > maxMag) maxMag = mag[k];
  }
  if (maxMag <= SIMULATION_CONFIG.METRICS.EPSILON) {
    return { occupiedLowHz: 0, occupiedHighHz: 0 };
  }
  const thresh = maxMag * 1e-4;
  let low = 0;
  for (let k = 0; k < mag.length; k++) {
    if (mag[k] > thresh) {
      low = k;
      break;
    }
  }
  let high = 0;
  for (let k = mag.length - 1; k >= 0; k--) {
    if (mag[k] > thresh) {
      high = k;
      break;
    }
  }
  return { occupiedLowHz: low, occupiedHighHz: high };
}

/**
 * Runs the full 12-channel FDM Basic Group multiplexer and demultiplexer:
 *   1. Translates 12 voice channels (8,192 Hz, T=1 s) into 60-108 kHz (M = 2^18).
 *   2. Synthesizes composite time-domain signal via Hermitian IFFT.
 *   3. Demultiplexes each slot back to 8,192 Hz and measures correlation & crosstalk.
 */
export function runFdmGroup(
  voices: Float64Array[],
  convention: FdmConvention = 'lsb-64-108',
): FdmGroupResult {
  const {
    NUM_GROUP_CHANNELS,
    SLOT_WIDTH_HZ,
    VOICE_FFT_SIZE,
    POWER_EPS,
  } = SIMULATION_CONFIG.FDM_LAB;

  const plan = buildBasicGroupPlan(convention);
  const groupSpec = buildGroupSpectrum(voices, convention);
  const compositeSpectrumMag = oneSidedMagnitude(groupSpec);
  const compositeSignal = hermitianIfft(groupSpec);
  const { occupiedLowHz, occupiedHighHz } = measureActiveBandHz(compositeSpectrumMag);

  const recoveredVoices: Float64Array[] = [];
  const correlations: number[] = [];
  const crosstalkDb: number[] = [];

  for (let i = 0; i < NUM_GROUP_CHANNELS; i++) {
    const slot = plan[i];
    const recSpec = createComplexSpectrum(VOICE_FFT_SIZE);
    extractBand(
      groupSpec,
      0,
      SLOT_WIDTH_HZ,
      recSpec,
      slot.carrierHz,
      slot.sideband,
    );
    const recVoice = hermitianIfft(recSpec);
    recoveredVoices.push(recVoice);

    correlations.push(pearsonCorrelation(voices[i], recVoice));

    // Crosstalk: leaked power from other channels = meanSquare(recovered - original)
    const leak = new Float64Array(VOICE_FFT_SIZE);
    for (let n = 0; n < VOICE_FFT_SIZE; n++) {
      leak[n] = recVoice[n] - voices[i][n];
    }
    const pSig = meanSquarePower(voices[i]);
    const pLeak = meanSquarePower(leak);
    crosstalkDb.push(
      10 * Math.log10(Math.max(pLeak, POWER_EPS) / Math.max(pSig, POWER_EPS)),
    );
  }

  return {
    plan,
    compositeSpectrumMag,
    compositeSignal,
    recoveredVoices,
    correlations,
    crosstalkDb,
    occupiedLowHz,
    occupiedHighHz,
  };
}
