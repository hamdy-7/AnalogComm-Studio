import { describe, expect, it } from 'vitest';
import { SIMULATION_CONFIG } from '../../config/simulationConfig';
import { computeAnalyticEnvelope, hilbertTransform } from '../hilbert';

describe('Hilbert Transform & Analytic Signal', () => {
  it('transforms cos(2*pi*f0*t) into sin(2*pi*f0*t)', () => {
    const fs = SIMULATION_CONFIG.SAMPLE_RATE_HZ;
    const n = 16384; // power of 2 -> exact FFT periodicity for integer cycles
    const cycles = 171;
    const f0 = (cycles * fs) / n;

    const cosWave = new Float64Array(n);
    const expectedSin = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const phase = (2 * Math.PI * f0 * i) / fs;
      cosWave[i] = Math.cos(phase);
      expectedSin[i] = Math.sin(phase);
    }

    const xHat = hilbertTransform(cosWave);
    let maxErr = 0;
    for (let i = 0; i < n; i++) {
      const err = Math.abs(xHat[i] - expectedSin[i]);
      if (err > maxErr) maxErr = err;
    }

    expect(maxErr).toBeLessThan(1e-10);
  });

  it('produces constant analytic envelope Ac for Ac*cos(2*pi*fc*t)', () => {
    const fs = SIMULATION_CONFIG.SAMPLE_RATE_HZ;
    const n = 8192;
    const fc = (1024 * fs) / n;
    const ac = 1.6;
    const carrier = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      carrier[i] = ac * Math.cos((2 * Math.PI * fc * i) / fs);
    }

    const { envelope } = computeAnalyticEnvelope(carrier);
    for (let i = 64; i < n - 64; i++) {
      expect(envelope[i]).toBeCloseTo(ac, 6);
    }
  });
});
