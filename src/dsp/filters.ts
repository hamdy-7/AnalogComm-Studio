import { SIMULATION_CONFIG } from '../config/simulationConfig';
import { fftInPlace, ifftInPlace, nextPowerOfTwo } from './fft';
import type { VsbFilterAnalysis } from './types';

function blackmanValue(n: number, order: number): number {
  const phase = (2 * Math.PI * n) / order;
  return 0.42 - 0.5 * Math.cos(phase) + 0.08 * Math.cos(2 * phase);
}

function sinc(x: number): number {
  if (Math.abs(x) < 1e-12) return 1.0;
  const px = Math.PI * x;
  return Math.sin(px) / px;
}

/**
 * Designs a linear-phase Windowed-Sinc FIR Low-Pass Filter (Blackman window).
 *
 * Equation (Ideal Sinc Impulse Response + Blackman Window):
 *   h[n] = 2 * fc_norm * sinc(2 * fc_norm * (n - M/2)) * w_blackman[n]
 */
export function designLowpassFIR(
  cutoffHz: number,
  sampleRate: number,
  taps: number = SIMULATION_CONFIG.FILTERS.MESSAGE_LPF_TAPS,
): Float64Array {
  const oddTaps = taps % 2 === 0 ? taps + 1 : taps;
  const order = oddTaps - 1;
  const half = order / 2;
  const fcNorm = Math.min(0.49, Math.max(1e-5, cutoffHz / sampleRate));
  const h = new Float64Array(oddTaps);

  let sum = 0;
  for (let n = 0; n < oddTaps; n++) {
    const m = n - half;
    const val = 2 * fcNorm * sinc(2 * fcNorm * m) * blackmanValue(n, order);
    h[n] = val;
    sum += val;
  }

  // Normalize DC gain to 1.0
  if (Math.abs(sum) > 1e-12) {
    for (let n = 0; n < oddTaps; n++) h[n] /= sum;
  }
  return h;
}

/**
 * Designs a linear-phase Windowed-Sinc FIR High-Pass Filter via spectral inversion.
 *
 * Equation (Spectral Inversion):
 *   h_hpf[n] = delta[n - M/2] - h_lpf[n]
 */
export function designHighpassFIR(
  cutoffHz: number,
  sampleRate: number,
  taps: number = SIMULATION_CONFIG.FILTERS.MESSAGE_LPF_TAPS,
): Float64Array {
  const lpf = designLowpassFIR(cutoffHz, sampleRate, taps);
  const hpf = new Float64Array(lpf.length);
  const half = (lpf.length - 1) >> 1;
  for (let n = 0; n < lpf.length; n++) {
    hpf[n] = -lpf[n];
  }
  hpf[half] += 1.0;
  return hpf;
}

/**
 * Designs a linear-phase Windowed-Sinc FIR Band-Pass Filter.
 *
 * Equation (Difference of Two Ideal Low-Pass Kernels):
 *   h_bpf[n] = h_lpf(f_high)[n] - h_lpf(f_low)[n]
 */
export function designBandpassFIR(
  lowCutoffHz: number,
  highCutoffHz: number,
  sampleRate: number,
  taps: number = SIMULATION_CONFIG.FILTERS.PILOT_BPF_TAPS,
): Float64Array {
  const fLow = Math.max(10, Math.min(lowCutoffHz, sampleRate * 0.48));
  const fHigh = Math.max(fLow + 20, Math.min(highCutoffHz, sampleRate * 0.49));
  const hHigh = designLowpassFIR(fHigh, sampleRate, taps);
  const hLow = designLowpassFIR(fLow, sampleRate, taps);
  const h = new Float64Array(hHigh.length);
  for (let n = 0; n < h.length; n++) {
    h[n] = hHigh[n] - hLow[n];
  }

  // Normalize gain at center frequency f_center = (fLow + fHigh)/2 to 1.0
  const fCenter = 0.5 * (fLow + fHigh);
  const omega = (2 * Math.PI * fCenter) / sampleRate;
  const half = (h.length - 1) >> 1;
  let reSum = 0;
  let imSum = 0;
  for (let n = 0; n < h.length; n++) {
    const angle = omega * (n - half);
    reSum += h[n] * Math.cos(angle);
    imSum -= h[n] * Math.sin(angle);
  }
  const centerMag = Math.hypot(reSum, imSum);
  if (centerMag > 1e-12) {
    for (let n = 0; n < h.length; n++) h[n] /= centerMag;
  }
  return h;
}

/**
 * Applies a symmetric odd-length FIR kernel via FFT linear convolution
 * with exact group-delay compensation ((M - 1) / 2 samples) so output
 * remains phase-aligned with input.
 */
export function applyLinearPhaseFIR(
  samples: Float64Array,
  kernel: Float64Array,
): Float64Array {
  const sigLen = samples.length;
  const kerLen = kernel.length;
  if (sigLen === 0 || kerLen === 0) return new Float64Array(sigLen);

  const halfDelay = (kerLen - 1) >> 1;
  const convLen = sigLen + kerLen - 1;
  const fftSize = nextPowerOfTwo(convLen);

  const xRe = new Float64Array(fftSize);
  const xIm = new Float64Array(fftSize);
  xRe.set(samples);

  const hRe = new Float64Array(fftSize);
  const hIm = new Float64Array(fftSize);
  hRe.set(kernel);

  fftInPlace(xRe, xIm);
  fftInPlace(hRe, hIm);

  for (let k = 0; k < fftSize; k++) {
    const a = xRe[k];
    const b = xIm[k];
    const c = hRe[k];
    const d = hIm[k];
    xRe[k] = a * c - b * d;
    xIm[k] = a * d + b * c;
  }

  ifftInPlace(xRe, xIm);
  return xRe.slice(halfDelay, halfDelay + sigLen);
}

/**
 * Single-pole IIR DC-blocking filter:
 *   y[n] = x[n] - x[n-1] + alpha * y[n-1]
 */
export function applyDcBlock(
  samples: Float64Array,
  alpha: number = SIMULATION_CONFIG.FILTERS.DC_BLOCK_ALPHA,
): Float64Array {
  const out = new Float64Array(samples.length);
  let xPrev = 0;
  let yPrev = 0;
  for (let i = 0; i < samples.length; i++) {
    const y = samples[i] - xPrev + alpha * yPrev;
    out[i] = y;
    xPrev = samples[i];
    yPrev = y;
  }
  return out;
}

/**
 * Evaluates the VSB asymmetric shaping filter H(f) at an arbitrary frequency f (Hz).
 *
 * Equation (Textbook Raised-Cosine Vestigial Sideband Filter, USB-preserving):
 *   - Vestige transition band |f| in [fc - fa, fc + fa]:
 *       H(f) = 0.5 * (1 + sin(pi * (|f| - fc) / (2 * fa)))
 *   - Main USB passband |f| in [fc + fa, fc + W]:
 *       H(f) = 1.0
 *   - Smooth upper skirt above fc + W to prevent aliasing/ringing.
 *
 * Odd symmetry around fc guarantees H(f - fc) + H(f + fc) = 1 for |f| <= W.
 */
export function evaluateVsbTransfer(
  absFreqHz: number,
  fcHz: number,
  bandwidthW: number,
  vestigeFa: number,
): number {
  const f = Math.abs(absFreqHz);
  const fa = Math.max(1, Math.min(vestigeFa, bandwidthW));
  const fLowerEdge = fcHz - fa;
  const fUpperEdge = fcHz + fa;
  const fPassTop = fcHz + bandwidthW;
  const upperSkirt = Math.max(fa, 500);

  if (f <= fLowerEdge) {
    return 0.0;
  }
  if (f < fUpperEdge) {
    return 0.5 * (1.0 + Math.sin((Math.PI * (f - fcHz)) / (2.0 * fa)));
  }
  if (f <= fPassTop) {
    return 1.0;
  }
  if (f < fPassTop + upperSkirt) {
    const u = (f - fPassTop) / upperSkirt;
    return 0.5 * (1.0 + Math.cos(Math.PI * u));
  }
  return 0.0;
}

/**
 * Applies the VSB frequency-domain sideband shaping filter H(f) to a DSB-SC signal
 * and checks the textbook no-distortion vestigial symmetry condition:
 *   H(f - fc) + H(f + fc) = constant (= 1.0) over |f| <= W.
 */
export function applyVsbShaping(
  dsbSignal: Float64Array,
  sampleRate: number,
  fcHz: number,
  bandwidthW: number,
  vestigeFa: number,
): { filtered: Float64Array; analysis: VsbFilterAnalysis } {
  const len = dsbSignal.length;
  const fftSize = nextPowerOfTwo(len);
  const re = new Float64Array(fftSize);
  const im = new Float64Array(fftSize);
  re.set(dsbSignal);

  fftInPlace(re, im);

  for (let k = 0; k < fftSize; k++) {
    const signedBin = k <= fftSize >> 1 ? k : k - fftSize;
    const freqHz = (signedBin * sampleRate) / fftSize;
    const gain = evaluateVsbTransfer(freqHz, fcHz, bandwidthW, vestigeFa);
    re[k] *= gain;
    im[k] *= gain;
  }

  ifftInPlace(re, im);

  // Evaluate H(f - fc) + H(f + fc) over baseband f in [-W, +W]
  const nPts = SIMULATION_CONFIG.FILTERS.VSB_RESPONSE_POINTS;
  const frequenciesBasebandHz = new Float64Array(nPts);
  const hUpperShifted = new Float64Array(nPts);
  const hLowerShifted = new Float64Array(nPts);
  const sumResponse = new Float64Array(nPts);

  let maxDeviation = 0;
  for (let i = 0; i < nPts; i++) {
    const f = -bandwidthW + (2 * bandwidthW * i) / (nPts - 1);
    frequenciesBasebandHz[i] = f;
    const hPlus = evaluateVsbTransfer(f + fcHz, fcHz, bandwidthW, vestigeFa);
    const hMinus = evaluateVsbTransfer(f - fcHz, fcHz, bandwidthW, vestigeFa);
    const total = hPlus + hMinus;
    hUpperShifted[i] = hPlus;
    hLowerShifted[i] = hMinus;
    sumResponse[i] = total;
    maxDeviation = Math.max(maxDeviation, Math.abs(total - 1.0));
  }

  return {
    filtered: re.slice(0, len),
    analysis: {
      frequenciesBasebandHz,
      hUpperShifted,
      hLowerShifted,
      sumResponse,
      maxDeviation,
      satisfiesNoDistortion: maxDeviation <= SIMULATION_CONFIG.VSB_VESTIGE.SYMMETRY_TOLERANCE,
    },
  };
}

/**
 * Evaluates the zero-phase Butterworth band-pass magnitude response at frequency f (Hz).
 *
 * Equation (Butterworth Band-Pass Magnitude Response):
 *   |H(f)| = 1 / sqrt(1 + ((f^2 - f0^2) / (B * f))^(2*n))
 */
export function evaluateButterworthBandpass(
  freqHz: number,
  centerFreqHz: number,
  bandwidthHz: number,
  order: number,
): number {
  const f = Math.abs(freqHz);
  if (f <= 0 || centerFreqHz <= 0 || bandwidthHz <= 0 || order <= 0) {
    return 0.0;
  }
  const ratio = Math.abs((f * f - centerFreqHz * centerFreqHz) / (bandwidthHz * f));
  return 1.0 / Math.sqrt(1.0 + Math.pow(ratio, 2 * order));
}

/**
 * Applies a zero-phase frequency-domain Butterworth band-pass filter via FFT.
 *
 * Equation:
 *   Y(f) = X(f) * |H(f)|,  |H(f)| = 1 / sqrt(1 + ((f^2 - f0^2) / (B * f))^(2*n))
 */
export function applyButterworthBandpass(
  samples: Float64Array,
  sampleRate: number,
  centerFreqHz: number,
  bandwidthHz: number,
  order: number,
): Float64Array {
  const len = samples.length;
  if (len === 0) return new Float64Array(0);

  const fftSize = nextPowerOfTwo(len);
  const re = new Float64Array(fftSize);
  const im = new Float64Array(fftSize);
  re.set(samples);

  fftInPlace(re, im);

  for (let k = 0; k < fftSize; k++) {
    const signedBin = k <= fftSize >> 1 ? k : k - fftSize;
    const freqHz = (signedBin * sampleRate) / fftSize;
    const gain = evaluateButterworthBandpass(freqHz, centerFreqHz, bandwidthHz, order);
    re[k] *= gain;
    im[k] *= gain;
  }

  ifftInPlace(re, im);
  return re.slice(0, len);
}
