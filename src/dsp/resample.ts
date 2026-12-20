/**
 * Windowed-sinc resampler with anti-aliasing when downsampling.
 *
 * Equation (Bandlimited Interpolation / Decimation):
 *   y[m] = sum_{n} x[n] * h(m * (fromHz / toHz) - n) / sum_{n} h(...)
 *   h(u) = cutoffScale * sinc(cutoffScale * u) * w_blackman(u / L)
 *   where cutoffScale = min(1, toHz / fromHz) and L = ceil(halfWidth / cutoffScale).
 */

function sinc(x: number): number {
  if (Math.abs(x) < 1e-12) return 1.0;
  const px = Math.PI * x;
  return Math.sin(px) / px;
}

function blackmanSymmetric(r: number): number {
  if (Math.abs(r) >= 1.0) return 0.0;
  const pr = Math.PI * r;
  return 0.42 + 0.5 * Math.cos(pr) + 0.08 * Math.cos(2 * pr);
}

/**
 * Resamples a real signal from `fromHz` to `toHz` using a Blackman-windowed sinc kernel.
 * Applies anti-aliasing low-pass scaling when `toHz < fromHz`.
 */
export function resampleSinc(
  x: Float64Array,
  fromHz: number,
  toHz: number,
  halfWidth = 16,
): Float64Array {
  if (x.length === 0 || fromHz <= 0 || toHz <= 0) {
    return new Float64Array(0);
  }
  if (fromHz === toHz) {
    return new Float64Array(x);
  }

  const ratio = toHz / fromHz;
  const cutoffScale = Math.min(1.0, ratio);
  const effectiveHalfWidth = Math.ceil(halfWidth / cutoffScale);
  const outLen = Math.max(1, Math.round(x.length * ratio));
  const out = new Float64Array(outLen);

  for (let m = 0; m < outLen; m++) {
    const tIn = m / ratio;
    const center = Math.floor(tIn);
    const nStart = Math.max(0, center - effectiveHalfWidth);
    const nEnd = Math.min(x.length - 1, center + effectiveHalfWidth);

    let acc = 0;
    let wSum = 0;
    for (let n = nStart; n <= nEnd; n++) {
      const u = tIn - n;
      const h =
        cutoffScale *
        sinc(cutoffScale * u) *
        blackmanSymmetric(u / effectiveHalfWidth);
      acc += x[n] * h;
      wSum += h;
    }
    out[m] = Math.abs(wSum) > 1e-12 ? acc / wSum : 0;
  }

  return out;
}
