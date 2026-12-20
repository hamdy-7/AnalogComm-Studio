import { fftInPlace, ifftInPlace } from '../fft';
import type { FdmSideband } from '../types';

export interface ComplexSpectrum {
  re: Float64Array;
  im: Float64Array;
}

/**
 * Creates a zero-initialized complex spectrum buffer of FFT size M.
 * With clip duration T = 1 s, bin spacing is 1 Hz so bin index k = frequency in Hz.
 */
export function createComplexSpectrum(size: number): ComplexSpectrum {
  return {
    re: new Float64Array(size),
    im: new Float64Array(size),
  };
}

/**
 * Computes the unwindowed complex DFT of a real signal of length N (T = 1 s -> 1 Hz/bin).
 */
export function realToComplexSpectrum(samples: Float64Array): ComplexSpectrum {
  const n = samples.length;
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  re.set(samples);
  fftInPlace(re, im);
  return { re, im };
}

/**
 * Unit-gain SSB frequency translator on one-sided complex spectra (bin spacing 1 Hz).
 *
 * Equations (SSB Spectral Translation with DFT Size Scaling M/N):
 *   scale = M_dst / N_src
 *   USB: Y[fc + k] += (M/N) * X[k]         for k in [srcLowHz, srcHighHz]
 *   LSB: Y[fc - k] += (M/N) * conj(X[k])   for k in [srcLowHz, srcHighHz]
 *
 * A real tone of amplitude a at f_m in N_src gives X[f_m] = (N/2)*a,
 * which maps to Y[fc +/- f_m] = (M/2)*a -> time-domain amplitude a after Hermitian IFFT.
 */
export function translateBand(
  srcSpectrum: ComplexSpectrum,
  srcLowHz: number,
  srcHighHz: number,
  dst: ComplexSpectrum,
  carrierHz: number,
  sideband: FdmSideband,
): void {
  const nSrc = srcSpectrum.re.length;
  const mDst = dst.re.length;
  const scale = mDst / nSrc;
  const halfDst = mDst >> 1;

  const kStart = Math.max(0, Math.floor(srcLowHz));
  const kEnd = Math.min(nSrc >> 1, Math.floor(srcHighHz));

  for (let k = kStart; k <= kEnd; k++) {
    const dstIdx = sideband === 'USB' ? carrierHz + k : carrierHz - k;
    if (dstIdx < 0 || dstIdx > halfDst) continue;

    const re = srcSpectrum.re[k] * scale;
    const im = (sideband === 'LSB' ? -srcSpectrum.im[k] : srcSpectrum.im[k]) * scale;
    dst.re[dstIdx] += re;
    dst.im[dstIdx] += im;
  }
}

/**
 * Inverse of `translateBand`: extracts a passband slot [fc +/- srcLow..srcHigh]
 * from a composite spectrum back to baseband [srcLow..srcHigh] with unit gain (N/M scaling).
 */
export function extractBand(
  srcComposite: ComplexSpectrum,
  baseLowHz: number,
  baseHighHz: number,
  dstBaseband: ComplexSpectrum,
  carrierHz: number,
  sideband: FdmSideband,
): void {
  const mSrc = srcComposite.re.length;
  const nDst = dstBaseband.re.length;
  const scale = nDst / mSrc;
  const halfSrc = mSrc >> 1;

  const kStart = Math.max(0, Math.floor(baseLowHz));
  const kEnd = Math.min(nDst >> 1, Math.floor(baseHighHz));

  for (let k = kStart; k <= kEnd; k++) {
    const srcIdx = sideband === 'USB' ? carrierHz + k : carrierHz - k;
    if (srcIdx < 0 || srcIdx > halfSrc) continue;

    const re = srcComposite.re[srcIdx] * scale;
    const im =
      (sideband === 'LSB' ? -srcComposite.im[srcIdx] : srcComposite.im[srcIdx]) * scale;
    dstBaseband.re[k] += re;
    dstBaseband.im[k] += im;
  }
}

/**
 * Hermitian-extends a one-sided spectrum [0..M/2] to [0..M-1] and takes the inverse FFT
 * to produce a real time-domain signal of length M.
 */
export function hermitianIfft(oneSided: ComplexSpectrum): Float64Array {
  const m = oneSided.re.length;
  const half = m >> 1;
  const re = new Float64Array(m);
  const im = new Float64Array(m);

  re[0] = oneSided.re[0];
  im[0] = 0;
  re[half] = oneSided.re[half];
  im[half] = 0;

  for (let k = 1; k < half; k++) {
    re[k] = oneSided.re[k];
    im[k] = oneSided.im[k];
    re[m - k] = oneSided.re[k];
    im[m - k] = -oneSided.im[k];
  }

  ifftInPlace(re, im);
  return re;
}

/**
 * Converts a complex spectrum to its one-sided amplitude magnitude [0..M/2]:
 *   mag[k] = 2 * |X[k]| / M   for 0 < k < M/2
 *   mag[0] = |X[0]| / M,  mag[M/2] = |X[M/2]| / M
 * A real tone of amplitude a at bin k produces mag[k] = a.
 */
export function oneSidedMagnitude(spec: ComplexSpectrum): Float64Array {
  const m = spec.re.length;
  const numBins = (m >> 1) + 1;
  const mag = new Float64Array(numBins);
  const invM = 1.0 / m;

  for (let k = 0; k < numBins; k++) {
    const abs = Math.hypot(spec.re[k], spec.im[k]);
    const scale = k === 0 || k === numBins - 1 ? invM : 2.0 * invM;
    mag[k] = abs * scale;
  }
  return mag;
}
