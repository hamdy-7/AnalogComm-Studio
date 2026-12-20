import type { Signal } from './types';

/**
 * Deterministic Box-Muller AWGN generator (seeded LCG) ready for the future Noise/Channel module.
 *
 * Equation (AWGN Channel Model):
 *   y(t) = x(t) + n(t),   n(t) ~ N(0, sigma^2),   sigma = sqrt(Px / 10^(SNR_dB / 10))
 */
export function addAwgnNoise(signal: Signal, snrDb: number, seed = 1337): Signal {
  const { samples, sampleRate, meta } = signal;
  const n = samples.length;
  let powerSum = 0;
  for (let i = 0; i < n; i++) powerSum += samples[i] * samples[i];
  const sigPower = powerSum / Math.max(1, n);
  const snrLinear = Math.pow(10, snrDb / 10);
  const noiseStd = Math.sqrt(sigPower / Math.max(snrLinear, 1e-12));

  const out = new Float64Array(n);
  let state = seed >>> 0;
  const nextUniform = () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return Math.max(1e-12, state / 4294967296);
  };

  for (let i = 0; i < n; i += 2) {
    const u1 = nextUniform();
    const u2 = nextUniform();
    const mag = noiseStd * Math.sqrt(-2.0 * Math.log(u1));
    const z0 = mag * Math.cos(2 * Math.PI * u2);
    const z1 = mag * Math.sin(2 * Math.PI * u2);
    out[i] = samples[i] + z0;
    if (i + 1 < n) out[i + 1] = samples[i + 1] + z1;
  }

  return {
    samples: out,
    sampleRate,
    meta: { ...meta, snrDb },
  };
}

/**
 * Deterministic Mulberry32 PRNG returning uniform samples in (0, 1].
 * Ensures every Noise Lab simulation is reproducible for a given seed.
 */
export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    const u = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    return Math.max(1e-12, u);
  };
}

/**
 * Generates i.i.d. zero-mean white Gaussian noise w[n] ~ N(0, stdDev^2)
 * using a seeded PRNG and Box-Muller transform.
 *
 * Derivation of N0 from discrete-time noise variance sigma^2 and sample rate fs:
 *   White noise has constant two-sided PSD S_w(f) = N0 / 2 over [-fs/2, fs/2].
 *   Total variance: sigma^2 = integral_{-fs/2}^{fs/2} (N0 / 2) df = (N0 / 2) * fs
 *   Therefore: N0 = 2 * sigma^2 / fs, and in-band noise power in bandwidth W is N0 * W.
 */
export function generateGaussianNoise(
  length: number,
  stdDev: number,
  seed: number,
): Float64Array {
  const out = new Float64Array(length);
  const nextUniform = createSeededRng(seed);
  for (let i = 0; i < length; i += 2) {
    const u1 = nextUniform();
    const u2 = nextUniform();
    const mag = stdDev * Math.sqrt(-2.0 * Math.log(u1));
    out[i] = mag * Math.cos(2 * Math.PI * u2);
    if (i + 1 < length) {
      out[i + 1] = mag * Math.sin(2 * Math.PI * u2);
    }
  }
  return out;
}
