import { fftInPlace, ifftInPlace, nextPowerOfTwo } from './fft';

/**
 * Computes the discrete Hilbert transform of a real signal via the FFT.
 *
 * Equation (Frequency-Domain Hilbert Transform):
 *   H_hilbert(f) = -j * sgn(f)
 *     -> For 0 < k < N/2 (positive frequencies):  X_hat[k] = -j * X[k] = (Im{X[k]}, -Re{X[k]})
 *     -> For N/2 < k < N (negative frequencies):  X_hat[k] = +j * X[k] = (-Im{X[k]}, Re{X[k]})
 *     -> For k = 0 and k = N/2:                   X_hat[k] = 0
 *
 * Example identity: Hilbert{cos(2*pi*f0*t)} = sin(2*pi*f0*t).
 */
export function hilbertTransform(samples: Float64Array): Float64Array {
  const len = samples.length;
  if (len === 0) return new Float64Array(0);

  const fftSize = nextPowerOfTwo(len);
  const re = new Float64Array(fftSize);
  const im = new Float64Array(fftSize);
  re.set(samples);

  fftInPlace(re, im);

  const half = fftSize >> 1;
  // DC and Nyquist bins zeroed
  re[0] = 0;
  im[0] = 0;
  if (half < fftSize) {
    re[half] = 0;
    im[half] = 0;
  }

  // Positive frequencies: multiply by -j -> (re + j*im)*(-j) = im - j*re
  for (let k = 1; k < half; k++) {
    const origRe = re[k];
    re[k] = im[k];
    im[k] = -origRe;
  }

  // Negative frequencies: multiply by +j -> (re + j*im)*(+j) = -im + j*re
  for (let k = half + 1; k < fftSize; k++) {
    const origRe = re[k];
    re[k] = -im[k];
    im[k] = origRe;
  }

  ifftInPlace(re, im);
  return re.subarray(0, len);
}

/**
 * Computes the analytic signal z(t) = x(t) + j * x_hat(t) and its instantaneous envelope |z(t)|.
 *
 * Equation (Analytic Signal Envelope):
 *   z(t) = x(t) + j * H{x(t)}
 *   |z(t)| = sqrt(x(t)^2 + x_hat(t)^2)
 */
export function computeAnalyticEnvelope(samples: Float64Array): {
  hilbert: Float64Array;
  envelope: Float64Array;
} {
  const hilbert = hilbertTransform(samples);
  const envelope = new Float64Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const xr = samples[i];
    const xi = hilbert[i];
    envelope[i] = Math.sqrt(xr * xr + xi * xi);
  }
  return { hilbert, envelope };
}
