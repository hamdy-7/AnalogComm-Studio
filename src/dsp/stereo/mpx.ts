import { SIMULATION_CONFIG } from '../../config/simulationConfig';
import {
  createComplexSpectrum,
  hermitianIfft,
  realToComplexSpectrum,
  translateBand,
} from '../fdm/translate';
import { peakAmplitude } from '../metrics';
import type { StereoParams } from '../types';

/**
 * Upsamples a 32,768 Hz audio signal (1 s, 1 Hz/bin) to 262,144 Hz by spectral zero-padding
 * while bandlimiting to 15 kHz.
 */
function upsampleAudioToComposite(audio: Float64Array): Float64Array {
  const { COMPOSITE_FFT_SIZE, AUDIO_BW_HZ } = SIMULATION_CONFIG.STEREO_LAB;
  const srcSpec = realToComplexSpectrum(audio);
  const dstSpec = createComplexSpectrum(COMPOSITE_FFT_SIZE);
  translateBand(srcSpec, 0, AUDIO_BW_HZ, dstSpec, 0, 'USB');
  return hermitianIfft(dstSpec);
}

/**
 * FM Stereo Multiplex (MPX) Baseband Transmitter.
 *
 * Equations:
 *   xL, xR normalized to peak 0.45 (preserving L/R balance)
 *   x_b(t) = (xL + xR) + (xL - xR) * cos(2*pi*38000*t) + Ap * cos(2*pi*19000*t)
 *   - (xL + xR) occupies 0-15 kHz (mono sum)
 *   - Pilot tone at 19 kHz with amplitude Ap
 *   - DSB-SC (xL - xR) around 38 kHz subcarrier occupies 23-53 kHz
 *   - SCA (59-75 kHz) is not simulated.
 */
export function runStereoMpx(
  left: Float64Array,
  right: Float64Array,
  params: StereoParams,
): { composite: Float64Array; xLNorm: Float64Array; xRNorm: Float64Array } {
  const {
    AUDIO_FFT_SIZE,
    COMPOSITE_FFT_SIZE,
    COMPOSITE_RATE_HZ,
    PILOT_FREQ_HZ,
    SUBCARRIER_FREQ_HZ,
    PEAK_NORM_LEVEL,
  } = SIMULATION_CONFIG.STEREO_LAB;

  if (left.length !== AUDIO_FFT_SIZE || right.length !== AUDIO_FFT_SIZE) {
    throw new Error(
      `Stereo MPX expects ${AUDIO_FFT_SIZE} samples (1 s at 32768 Hz), got ${left.length} and ${right.length}`,
    );
  }

  const maxPeak = Math.max(peakAmplitude(left), peakAmplitude(right));
  const normScale = maxPeak > 0 ? PEAK_NORM_LEVEL / maxPeak : 1.0;

  const xLNorm = new Float64Array(AUDIO_FFT_SIZE);
  const xRNorm = new Float64Array(AUDIO_FFT_SIZE);
  for (let i = 0; i < AUDIO_FFT_SIZE; i++) {
    xLNorm[i] = left[i] * normScale;
    xRNorm[i] = right[i] * normScale;
  }

  const xLUp = upsampleAudioToComposite(xLNorm);
  const xRUp = upsampleAudioToComposite(xRNorm);

  const composite = new Float64Array(COMPOSITE_FFT_SIZE);
  const omegaPilot = (2 * Math.PI * PILOT_FREQ_HZ) / COMPOSITE_RATE_HZ;
  const omegaSub = (2 * Math.PI * SUBCARRIER_FREQ_HZ) / COMPOSITE_RATE_HZ;

  for (let n = 0; n < COMPOSITE_FFT_SIZE; n++) {
    const sum = xLUp[n] + xRUp[n];
    const diff = xLUp[n] - xRUp[n];
    composite[n] =
      sum +
      diff * Math.cos(omegaSub * n) +
      params.pilotAmp * Math.cos(omegaPilot * n);
  }

  return { composite, xLNorm, xRNorm };
}
