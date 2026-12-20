import { SIMULATION_CONFIG } from '../../config/simulationConfig';
import {
  createComplexSpectrum,
  extractBand,
  hermitianIfft,
  realToComplexSpectrum,
} from '../fdm/translate';
import { hilbertTransform } from '../hilbert';
import { meanSquarePower, pearsonCorrelation } from '../metrics';
import type { StereoParams, StereoResult } from '../types';
import { runStereoMpx } from './mpx';

/**
 * Ideal frequency-domain brick-wall bandpass/lowpass filter for 1-second (1 Hz/bin) signals.
 */
function spectralBandpass(
  samples: Float64Array,
  lowHz: number,
  highHz: number,
): Float64Array {
  const spec = realToComplexSpectrum(samples);
  const filtered = createComplexSpectrum(samples.length);
  const half = samples.length >> 1;
  const kStart = Math.max(0, Math.floor(lowHz));
  const kEnd = Math.min(half, Math.floor(highHz));
  for (let k = kStart; k <= kEnd; k++) {
    filtered.re[k] = spec.re[k];
    filtered.im[k] = spec.im[k];
  }
  return hermitianIfft(filtered);
}

/**
 * Downsamples a 262,144 Hz baseband signal (0-15 kHz) to 32,768 Hz by spectral decimation.
 */
function downsampleToAudio(samples: Float64Array): Float64Array {
  const { AUDIO_FFT_SIZE, AUDIO_BW_HZ } = SIMULATION_CONFIG.STEREO_LAB;
  const srcSpec = realToComplexSpectrum(samples);
  const dstSpec = createComplexSpectrum(AUDIO_FFT_SIZE);
  extractBand(srcSpec, 0, AUDIO_BW_HZ, dstSpec, 0, 'USB');
  return hermitianIfft(dstSpec);
}

/**
 * FM Stereo MPX Receiver.
 *
 * Equations:
 *   1. LPF 15 kHz -> (L + R) = mono output
 *   2. Pilot BPF 19 kHz +/- 100 Hz -> stereoIndicator = (pilotAmp > 0.02)
 *   3. Squarer + BPF 38 kHz +/- 1 kHz + unit normalization -> c(t) = cos(2*pi*38000*t)
 *   4. Phase error via Hilbert transform: c_phi(t) = cos(phi)*c(t) - sin(phi)*c_hat(t)
 *   5. BPF 23-53 kHz * 2 * c_phi(t) -> LPF 15 kHz -> (L - R) * cos(phi)
 *   6. Matrix: L = (sum + diff) / 2, R = (sum - diff) / 2.
 *      If stereoIndicator is false (or receiverMode === 'mono'), diff = 0 -> L = R = sum / 2.
 */
export function runStereoReceiver(
  composite: Float64Array,
  params: StereoParams,
  references?: { left: Float64Array; right: Float64Array },
): StereoResult {
  const {
    COMPOSITE_RATE_HZ,
    AUDIO_BW_HZ,
    PILOT_FREQ_HZ,
    PILOT_BPF_HALF_BW_HZ,
    SUBCARRIER_FREQ_HZ,
    SUBCARRIER_BPF_HALF_BW_HZ,
    DIFF_BAND_LOW_HZ,
    DIFF_BAND_HIGH_HZ,
    PILOT_DETECT_THRESHOLD,
    AUDIO_FFT_SIZE,
    POWER_EPS,
  } = SIMULATION_CONFIG.STEREO_LAB;

  // 1. Mono (L+R) path: LPF 15 kHz
  const sumComposite = spectralBandpass(composite, 0, AUDIO_BW_HZ);
  const sumRecovered = downsampleToAudio(sumComposite);

  // 2. Pilot recovery: BPF 19 kHz +/- 100 Hz
  const pilot = spectralBandpass(
    composite,
    PILOT_FREQ_HZ - PILOT_BPF_HALF_BW_HZ,
    PILOT_FREQ_HZ + PILOT_BPF_HALF_BW_HZ,
  );
  const pilotAmpMeasured = Math.sqrt(2 * meanSquarePower(pilot));
  const stereoIndicator = pilotAmpMeasured > PILOT_DETECT_THRESHOLD;

  // 3. Carrier regeneration: squarer -> BPF 38 kHz +/- 1 kHz -> normalize
  let diffRecovered: Float64Array;
  if (stereoIndicator && params.receiverMode === 'stereo') {
    const squared = new Float64Array(composite.length);
    for (let n = 0; n < composite.length; n++) {
      squared[n] = pilot[n] * pilot[n];
    }
    const carrierRaw = spectralBandpass(
      squared,
      SUBCARRIER_FREQ_HZ - SUBCARRIER_BPF_HALF_BW_HZ,
      SUBCARRIER_FREQ_HZ + SUBCARRIER_BPF_HALF_BW_HZ,
    );
    const carrierAmp = Math.sqrt(2 * meanSquarePower(carrierRaw));
    const norm = carrierAmp > 1e-12 ? 1.0 / carrierAmp : 0;
    const c = new Float64Array(carrierRaw.length);
    for (let n = 0; n < carrierRaw.length; n++) {
      c[n] = carrierRaw[n] * norm;
    }

    // 4. Phase error via Hilbert transform: c_phi = cos(phi)*c - sin(phi)*c_hat
    const cHat = hilbertTransform(c);
    const cosPhi = Math.cos(params.pilotPhaseErrorRad);
    const sinPhi = Math.sin(params.pilotPhaseErrorRad);

    // 5. Demodulate (L-R) from 23-53 kHz
    const diffBand = spectralBandpass(composite, DIFF_BAND_LOW_HZ, DIFF_BAND_HIGH_HZ);
    const mixed = new Float64Array(composite.length);
    for (let n = 0; n < composite.length; n++) {
      const cPhi = cosPhi * c[n] - sinPhi * cHat[n];
      mixed[n] = diffBand[n] * 2.0 * cPhi;
    }
    const diffComposite = spectralBandpass(mixed, 0, AUDIO_BW_HZ);
    diffRecovered = downsampleToAudio(diffComposite);
  } else {
    diffRecovered = new Float64Array(AUDIO_FFT_SIZE);
  }

  // 6. Matrix: L = (sum + diff)/2, R = (sum - diff)/2
  const left = new Float64Array(AUDIO_FFT_SIZE);
  const right = new Float64Array(AUDIO_FFT_SIZE);
  for (let n = 0; n < AUDIO_FFT_SIZE; n++) {
    left[n] = 0.5 * (sumRecovered[n] + diffRecovered[n]);
    right[n] = 0.5 * (sumRecovered[n] - diffRecovered[n]);
  }

  const correlationL = references
    ? pearsonCorrelation(references.left, left)
    : 0;
  const correlationR = references
    ? pearsonCorrelation(references.right, right)
    : 0;

  const pL = meanSquarePower(left);
  const pR = meanSquarePower(right);
  const separationDb =
    10 * Math.log10(Math.max(pR, POWER_EPS) / Math.max(pL, POWER_EPS));

  const cosPhi = Math.cos(params.pilotPhaseErrorRad);
  const theorySeparationDb =
    20 *
    Math.log10(
      Math.max(Math.abs(1 - cosPhi), 1e-12) /
        Math.max(Math.abs(1 + cosPhi), 1e-12),
    );

  return {
    composite,
    compositeFsHz: COMPOSITE_RATE_HZ,
    stereoIndicator,
    sumRecovered,
    diffRecovered,
    left,
    right,
    mono: sumRecovered,
    correlationL,
    correlationR,
    separationDb,
    theorySeparationDb,
  };
}

/**
 * Combined FM Stereo MPX transmitter + receiver pipeline.
 */
export function runStereo(
  left: Float64Array,
  right: Float64Array,
  params: StereoParams,
): StereoResult {
  const { composite, xLNorm, xRNorm } = runStereoMpx(left, right, params);
  return runStereoReceiver(composite, params, { left: xLNorm, right: xRNorm });
}
