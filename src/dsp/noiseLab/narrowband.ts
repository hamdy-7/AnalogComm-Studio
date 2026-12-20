import { SIMULATION_CONFIG } from '../../config/simulationConfig';
import { applyLinearPhaseFIR, designBandpassFIR, designLowpassFIR } from '../filters';
import { meanSquarePower, pearsonCorrelation } from '../metrics';
import { generateGaussianNoise } from '../noise';
import type { EnvelopeStats, NarrowbandNoiseResult, Signal } from '../types';

/**
 * Modified Bessel function of the first kind, order 0:
 *   I0(x) = sum_{k=0}^{inf} ((x / 2)^k / k!)^2
 * Uses power series for |x| < threshold and asymptotic expansion for large |x|.
 */
export function besselI0(x: number): number {
  const ax = Math.abs(x);
  if (ax < SIMULATION_CONFIG.NOISE_LAB.BESSEL_I0_ASYMPTOTIC_THRESHOLD) {
    let sum = 1.0;
    let term = 1.0;
    const halfX = 0.5 * ax;
    for (let k = 1; k <= SIMULATION_CONFIG.NOISE_LAB.BESSEL_I0_MAX_TERMS; k++) {
      const r = halfX / k;
      term *= r * r;
      sum += term;
      if (term < sum * 1e-15) break;
    }
    return sum;
  }
  // Asymptotic expansion: I0(x) ~ exp(x) / sqrt(2 * pi * x) * (1 + 1/(8x) + 9/(128x^2))
  const inv = 1 / ax;
  return (
    (Math.exp(ax) / Math.sqrt(2 * Math.PI * ax)) *
    (1 + 0.125 * inv + (9 / 128) * inv * inv)
  );
}

/**
 * Exponentially scaled I0(x) = exp(-|x|) * I0(x) to avoid overflow in Rician PDF.
 */
function besselI0Scaled(x: number): number {
  const ax = Math.abs(x);
  if (ax < SIMULATION_CONFIG.NOISE_LAB.BESSEL_I0_ASYMPTOTIC_THRESHOLD) {
    return Math.exp(-ax) * besselI0(ax);
  }
  const inv = 1 / ax;
  return (
    (1 / Math.sqrt(2 * Math.PI * ax)) *
    (1 + 0.125 * inv + (9 / 128) * inv * inv)
  );
}

/**
 * Rayleigh probability density function (narrowband noise envelope, A = 0):
 *   p_R(r) = (r / sigma^2) * exp(-r^2 / (2 * sigma^2)),   r >= 0
 */
export function rayleighPdf(r: number, sigma: number): number {
  if (r < 0 || sigma <= 0) return 0;
  const s2 = sigma * sigma;
  return (r / s2) * Math.exp(-(r * r) / (2 * s2));
}

/**
 * Rician probability density function (narrowband noise + sinusoid A*cos(wc*t)):
 *   p_R(r) = (r / sigma^2) * exp(-(r^2 + A^2) / (2 * sigma^2)) * I0(r * A / sigma^2),   r >= 0
 *
 * Computed in overflow-safe scaled form:
 *   exp(-(r^2 + A^2)/(2*s2)) * I0(rA/s2) = exp(-(r - A)^2/(2*s2)) * [exp(-rA/s2) * I0(rA/s2)]
 */
export function ricianPdf(r: number, A: number, sigma: number): number {
  if (r < 0 || sigma <= 0) return 0;
  if (A <= 0) return rayleighPdf(r, sigma);
  const s2 = sigma * sigma;
  const diff = r - A;
  const arg = (r * A) / s2;
  return (r / s2) * Math.exp(-(diff * diff) / (2 * s2)) * besselI0Scaled(arg);
}

/**
 * Rayleigh cumulative distribution function:
 *   F_Rayleigh(r) = 1 - exp(-r^2 / (2 * sigma^2))
 */
function rayleighCdf(r: number, sigma: number): number {
  if (r <= 0 || sigma <= 0) return 0;
  return 1 - Math.exp(-(r * r) / (2 * sigma * sigma));
}

/**
 * Builds a precomputed CDF lookup table for Rician distribution via trapezoidal
 * integration of ricianPdf(t, A, sigma) on [0, maxR] and evaluates KS statistic:
 *   D = max_r |F_empirical(r) - F_theoretical(r)|
 */
function computeKsStatistic(
  sortedEnvelope: Float64Array,
  sigma: number,
  sineAmplitude: number,
): number {
  const n = sortedEnvelope.length;
  if (n === 0) return 0;

  if (sineAmplitude <= 0) {
    let maxDiff = 0;
    for (let i = 0; i < n; i++) {
      const fTheo = rayleighCdf(sortedEnvelope[i], sigma);
      const fEmpHi = (i + 1) / n;
      const fEmpLo = i / n;
      const d = Math.max(Math.abs(fEmpHi - fTheo), Math.abs(fEmpLo - fTheo));
      if (d > maxDiff) maxDiff = d;
    }
    return maxDiff;
  }

  const maxR = Math.max(sortedEnvelope[n - 1], sineAmplitude + 6 * sigma);
  const gridN = SIMULATION_CONFIG.NOISE_LAB.CDF_GRID_POINTS;
  const dr = maxR / gridN;
  const cdfTable = new Float64Array(gridN + 1);
  let prevPdf = ricianPdf(0, sineAmplitude, sigma);
  for (let k = 1; k <= gridN; k++) {
    const r = k * dr;
    const curPdf = ricianPdf(r, sineAmplitude, sigma);
    cdfTable[k] = cdfTable[k - 1] + 0.5 * (prevPdf + curPdf) * dr;
    prevPdf = curPdf;
  }

  let maxDiff = 0;
  for (let i = 0; i < n; i++) {
    const r = sortedEnvelope[i];
    const pos = Math.min(gridN, Math.max(0, r / dr));
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const fTheo =
      idx >= gridN
        ? cdfTable[gridN]
        : cdfTable[idx] * (1 - frac) + cdfTable[idx + 1] * frac;
    const fEmpHi = (i + 1) / n;
    const fEmpLo = i / n;
    const d = Math.max(Math.abs(fEmpHi - fTheo), Math.abs(fEmpLo - fTheo));
    if (d > maxDiff) maxDiff = d;
  }
  return maxDiff;
}

/**
 * Narrowband Noise Quadrature Decomposition & Envelope Statistics:
 *   1. White Gaussian noise w[n] ~ N(0, 1) -> ideal BPF of width 2W centered at fc -> n(t).
 *   2. Optionally add A*cos(2*pi*fc*t) before extraction (Rician case).
 *   3. Quadrature extraction (product + LPF(W)):
 *        n_I(t) = LPF{ y(t) * 2*cos(2*pi*fc*t) }
 *        n_Q(t) = LPF{ y(t) * (-2*sin(2*pi*fc*t)) }
 *      So n(t) = n_I(t)*cos(2*pi*fc*t) - n_Q(t)*sin(2*pi*fc*t) with Var(n_I) = Var(n_Q) = Var(n) = sigma^2.
 *   4. Envelope r(t) = sqrt(n_I(t)^2 + n_Q(t)^2) -> Rayleigh (A=0) or Rician (A>0).
 */
export function analyzeNarrowbandNoise(params: {
  sampleRate: number;
  carrierFreqHz: number;
  bandwidthHz: number;
  seconds: number;
  seed: number;
  sineAmplitude?: number;
}): NarrowbandNoiseResult {
  const { sampleRate, carrierFreqHz, bandwidthHz, seconds, seed } = params;
  const sineAmplitude = params.sineAmplitude ?? 0;
  const n = Math.max(1, Math.round(seconds * sampleRate));

  const white = generateGaussianNoise(n, 1.0, seed);
  const bpfKernel = designBandpassFIR(
    carrierFreqHz - bandwidthHz,
    carrierFreqHz + bandwidthHz,
    sampleRate,
    SIMULATION_CONFIG.NOISE_LAB.BPF_TAPS,
  );
  const nbNoise = applyLinearPhaseFIR(white, bpfKernel);

  const signalPlusSine = new Float64Array(n);
  const iMixed = new Float64Array(n);
  const qMixed = new Float64Array(n);
  const twoPiFcOverFs = (2 * Math.PI * carrierFreqHz) / sampleRate;

  for (let i = 0; i < n; i++) {
    const phase = twoPiFcOverFs * i;
    const cosVal = Math.cos(phase);
    const sinVal = Math.sin(phase);
    const y = nbNoise[i] + (sineAmplitude > 0 ? sineAmplitude * cosVal : 0);
    signalPlusSine[i] = y;
    iMixed[i] = 2 * y * cosVal;
    qMixed[i] = -2 * y * sinVal;
  }

  const lpfKernel = designLowpassFIR(
    bandwidthHz,
    sampleRate,
    SIMULATION_CONFIG.NOISE_LAB.LPF_TAPS,
  );
  const nI = applyLinearPhaseFIR(iMixed, lpfKernel);
  const nQ = applyLinearPhaseFIR(qMixed, lpfKernel);

  const envelope = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    envelope[i] = Math.hypot(nI[i], nQ[i]);
  }

  const trim = Math.min(SIMULATION_CONFIG.NOISE_LAB.EDGE_TRIM_SAMPLES, Math.floor(n / 8));
  const nbTrim = nbNoise.subarray(trim, n - trim);
  const nITrim = nI.subarray(trim, n - trim);
  const nQTrim = nQ.subarray(trim, n - trim);
  const envTrim = envelope.subarray(trim, n - trim);

  const varianceN = meanSquarePower(nbTrim);
  const varianceI = meanSquarePower(nITrim);
  const varianceQ = meanSquarePower(nQTrim);
  const correlationIQ = pearsonCorrelation(nITrim, nQTrim);
  const sigma = Math.sqrt(varianceN);

  const bins = SIMULATION_CONFIG.NOISE_LAB.HISTOGRAM_BINS;
  let maxEnv = 0;
  for (let i = 0; i < envTrim.length; i++) {
    if (envTrim[i] > maxEnv) maxEnv = envTrim[i];
  }
  const binWidth = Math.max(maxEnv / bins, SIMULATION_CONFIG.METRICS.EPSILON);
  const counts = new Float64Array(bins);
  for (let i = 0; i < envTrim.length; i++) {
    const idx = Math.min(bins - 1, Math.floor(envTrim[i] / binWidth));
    counts[idx] += 1;
  }

  const histogramX = new Float64Array(bins);
  const histogramPdf = new Float64Array(bins);
  const rayleighArr = new Float64Array(bins);
  const ricianArr = sineAmplitude > 0 ? new Float64Array(bins) : undefined;

  for (let b = 0; b < bins; b++) {
    const rCenter = (b + 0.5) * binWidth;
    histogramX[b] = rCenter;
    histogramPdf[b] = counts[b] / (envTrim.length * binWidth);
    rayleighArr[b] = rayleighPdf(rCenter, sigma);
    if (ricianArr) {
      ricianArr[b] = ricianPdf(rCenter, sineAmplitude, sigma);
    }
  }

  const sortedEnv = new Float64Array(envTrim);
  sortedEnv.sort();
  const ksStatistic = computeKsStatistic(sortedEnv, sigma, sineAmplitude);

  const stats: EnvelopeStats = {
    histogramX,
    histogramPdf,
    rayleighPdf: rayleighArr,
    ricianPdf: ricianArr,
    sigma,
    ksStatistic,
  };

  const noise: Signal = {
    samples: nbNoise,
    sampleRate,
    meta: {
      carrierFreqHz,
      bandwidthHz,
      label: 'Narrowband Noise',
    },
  };

  return {
    noise,
    nI,
    nQ,
    envelope,
    varianceN,
    varianceI,
    varianceQ,
    correlationIQ,
    stats,
  };
}
