import { SIMULATION_CONFIG } from '../config/simulationConfig';
import type { SpectrumData, WindowType } from './types';

/**
 * Returns the smallest power of 2 greater than or equal to n.
 */
export function nextPowerOfTwo(n: number): number {
  let p = 1;
  while (p < n) {
    p <<= 1;
  }
  return p;
}

/**
 * In-place iterative Radix-2 Cooley-Tukey FFT.
 *
 * Equation (Discrete Fourier Transform):
 *   X[k] = sum_{n=0}^{N-1} x[n] * exp(-j * 2*pi*k*n / N)
 *
 * @param re Real part array (length must be a power of 2)
 * @param im Imaginary part array (same length as re)
 */
export function fftInPlace(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  if (n === 0 || (n & (n - 1)) !== 0) {
    throw new Error(`FFT length must be a power of 2, got ${n}`);
  }
  if (im.length !== n) {
    throw new Error('Real and imaginary arrays must have identical length');
  }

  // Bit-reversal permutation
  let j = 0;
  for (let i = 1; i < n; i++) {
    let bit = n >> 1;
    while ((j & bit) !== 0) {
      j ^= bit;
      bit >>= 1;
    }
    j ^= bit;
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }

  // Cooley-Tukey butterfly stages
  for (let len = 2; len <= n; len <<= 1) {
    const halfLen = len >> 1;
    const angleStep = (-2 * Math.PI) / len;
    const wStepRe = Math.cos(angleStep);
    const wStepIm = Math.sin(angleStep);

    for (let start = 0; start < n; start += len) {
      let wRe = 1.0;
      let wIm = 0.0;

      for (let k = 0; k < halfLen; k++) {
        const evenIdx = start + k;
        const oddIdx = evenIdx + halfLen;

        const oddRe = re[oddIdx] * wRe - im[oddIdx] * wIm;
        const oddIm = re[oddIdx] * wIm + im[oddIdx] * wRe;

        re[oddIdx] = re[evenIdx] - oddRe;
        im[oddIdx] = im[evenIdx] - oddIm;
        re[evenIdx] += oddRe;
        im[evenIdx] += oddIm;

        const nextWRe = wRe * wStepRe - wIm * wStepIm;
        wIm = wRe * wStepIm + wIm * wStepRe;
        wRe = nextWRe;
      }
    }
  }
}

/**
 * In-place Inverse Radix-2 Cooley-Tukey FFT.
 *
 * Equation (Inverse Discrete Fourier Transform):
 *   x[n] = (1 / N) * sum_{k=0}^{N-1} X[k] * exp(+j * 2*pi*k*n / N)
 */
export function ifftInPlace(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 0; i < n; i++) {
    im[i] = -im[i];
  }
  fftInPlace(re, im);
  const invN = 1.0 / n;
  for (let i = 0; i < n; i++) {
    re[i] *= invN;
    im[i] = -im[i] * invN;
  }
}

/**
 * Generates an analysis window and returns its coherent and power gains.
 *
 * Equations:
 *   Hann:     w[n] = 0.5 * (1 - cos(2*pi*n / (L - 1)))
 *   Blackman: w[n] = 0.42 - 0.5*cos(2*pi*n/(L-1)) + 0.08*cos(4*pi*n/(L-1))
 */
export function createWindow(
  length: number,
  type: WindowType,
): { weights: Float64Array; coherentSum: number; powerSum: number } {
  const weights = new Float64Array(length);
  let coherentSum = 0;
  let powerSum = 0;

  if (length <= 1 || type === 'rectangular') {
    weights.fill(1.0);
    return { weights, coherentSum: length, powerSum: length };
  }

  const denom = length - 1;
  for (let n = 0; n < length; n++) {
    const phase = (2 * Math.PI * n) / denom;
    let w = 1.0;
    if (type === 'hann') {
      w = 0.5 * (1.0 - Math.cos(phase));
    } else if (type === 'blackman') {
      w = 0.42 - 0.5 * Math.cos(phase) + 0.08 * Math.cos(2 * phase);
    }
    weights[n] = w;
    coherentSum += w;
    powerSum += w * w;
  }

  return { weights, coherentSum, powerSum };
}

/**
 * Computes a calibrated amplitude and power spectrum.
 *
 * Normalization (Coherent Gain Calibration):
 *   Two-sided amplitude: |X[k]| / sum(w[n])  -> pure tone A*cos(2*pi*f0*t) gives A/2 at +/-f0
 *   One-sided amplitude: 2 * |X[k]| / sum(w[n]) for 0 < k < N/2 -> pure tone gives A at +f0
 */
export function computeSpectrum(
  samples: Float64Array,
  sampleRate: number,
  options?: {
    windowType?: WindowType;
    fftSize?: number;
    twoSided?: boolean;
  },
): SpectrumData {
  const windowType = options?.windowType ?? 'hann';
  const twoSided = options?.twoSided ?? true;
  const len = samples.length;
  const fftSize = options?.fftSize
    ? nextPowerOfTwo(Math.max(options.fftSize, len))
    : nextPowerOfTwo(len);

  const { weights, coherentSum, powerSum } = createWindow(len, windowType);
  const re = new Float64Array(fftSize);
  const im = new Float64Array(fftSize);

  for (let n = 0; n < len; n++) {
    re[n] = samples[n] * weights[n];
  }

  fftInPlace(re, im);

  const dbFloor = SIMULATION_CONFIG.METRICS.SPECTRUM_DB_FLOOR;
  const eps = SIMULATION_CONFIG.METRICS.EPSILON;
  const normAmp = 1.0 / Math.max(coherentSum, eps);
  // Parseval power per bin normalized so sum(power) approximates time-domain mean square power
  const normPower = 1.0 / (fftSize * Math.max(powerSum, eps));

  if (twoSided) {
    // fftshift ordering: [-fs/2, ..., 0, ..., +fs/2)
    const half = fftSize >> 1;
    const frequenciesHz = new Float64Array(fftSize);
    const magnitude = new Float64Array(fftSize);
    const magnitudeDb = new Float64Array(fftSize);
    const power = new Float64Array(fftSize);

    for (let i = 0; i < fftSize; i++) {
      const k = (i + half) % fftSize;
      const signedIndex = i - half;
      frequenciesHz[i] = (signedIndex * sampleRate) / fftSize;

      const magSq = re[k] * re[k] + im[k] * im[k];
      const mag = Math.sqrt(magSq) * normAmp;
      magnitude[i] = mag;
      magnitudeDb[i] = Math.max(dbFloor, 20 * Math.log10(Math.max(mag, eps)));
      power[i] = magSq * normPower;
    }

    return { frequenciesHz, magnitude, magnitudeDb, power, twoSided: true };
  }

  // One-sided spectrum: [0, fs/2]
  const numBins = (fftSize >> 1) + 1;
  const frequenciesHz = new Float64Array(numBins);
  const magnitude = new Float64Array(numBins);
  const magnitudeDb = new Float64Array(numBins);
  const power = new Float64Array(numBins);

  for (let k = 0; k < numBins; k++) {
    frequenciesHz[k] = (k * sampleRate) / fftSize;
    const magSq = re[k] * re[k] + im[k] * im[k];
    const scale = k === 0 || k === numBins - 1 ? 1.0 : 2.0;
    const mag = Math.sqrt(magSq) * normAmp * scale;
    magnitude[k] = mag;
    magnitudeDb[k] = Math.max(dbFloor, 20 * Math.log10(Math.max(mag, eps)));
    const pScale = k === 0 || k === numBins - 1 ? 1.0 : 2.0;
    power[k] = magSq * normPower * pScale;
  }

  return { frequenciesHz, magnitude, magnitudeDb, power, twoSided: false };
}
