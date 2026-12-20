import { describe, expect, it } from 'vitest';
import { SIMULATION_CONFIG } from '../../config/simulationConfig';
import { peakAmplitude } from '../metrics';
import { runQam } from '../qam';

const FS = SIMULATION_CONFIG.SAMPLE_RATE_HZ;
const N = FS; // 1 s

function makeTone(freqHz: number, amp = 1.0): Float64Array {
  const out = new Float64Array(N);
  const w = (2 * Math.PI * freqHz) / FS;
  for (let n = 0; n < N; n++) {
    out[n] = amp * Math.cos(w * n);
  }
  return out;
}

describe('QAM Engine', () => {
  const baseParams = {
    carrierFreqHz: SIMULATION_CONFIG.QAM_LAB.CARRIER_FREQ_HZ,
    carrierAmp: SIMULATION_CONFIG.QAM_LAB.CARRIER_AMP_V,
    bandwidthHz: SIMULATION_CONFIG.QAM_LAB.BANDWIDTH_HZ,
  };

  it('recovers orthogonal channels at phi = 0 (corr11, corr22 > 0.999; |corr12|, |corr21| < 0.01)', () => {
    const x1 = makeTone(1000, 1.0);
    const x2 = makeTone(2300, 1.0);
    const res = runQam(x1, x2, { ...baseParams, phaseErrorRad: 0 });

    expect(res.corr11).toBeGreaterThan(0.999);
    expect(res.corr22).toBeGreaterThan(0.999);
    expect(Math.abs(res.corr12)).toBeLessThan(0.01);
    expect(Math.abs(res.corr21)).toBeLessThan(0.01);
  });

  it('swaps channels with sign flip at phi = 90 deg (corr12 ~ -1, corr11 ~ 0)', () => {
    const x1 = makeTone(1000, 1.0);
    const x2 = makeTone(2300, 1.0);
    const res = runQam(x1, x2, { ...baseParams, phaseErrorRad: Math.PI / 2 });

    expect(res.corr12).toBeLessThan(-0.99);
    expect(Math.abs(res.corr11)).toBeLessThan(0.02);
  });

  it('attenuates y1 from x1 by cos(45 deg) = 0.707 +/- 2% at phi = 45 deg', () => {
    const x1 = makeTone(1000, 1.0);
    const x2 = new Float64Array(N);
    const res = runQam(x1, x2, { ...baseParams, phaseErrorRad: Math.PI / 4 });

    const interior = res.recovered1.subarray(1024, N - 1024);
    const amp = peakAmplitude(interior);
    expect(Math.abs(amp - Math.SQRT1_2)).toBeLessThan(0.02 * Math.SQRT1_2);
  });

  it('occupies bandwidth ~ 2W shared by two signals', () => {
    const w = baseParams.bandwidthHz; // 3400 Hz
    const x1 = new Float64Array(N);
    const x2 = new Float64Array(N);
    for (let n = 0; n < N; n++) {
      x1[n] =
        0.5 * Math.cos((2 * Math.PI * 500 * n) / FS) +
        0.5 * Math.cos((2 * Math.PI * (w - 100) * n) / FS);
      x2[n] =
        0.5 * Math.cos((2 * Math.PI * 900 * n) / FS) +
        0.5 * Math.cos((2 * Math.PI * (w - 100) * n) / FS);
    }

    const res = runQam(x1, x2, { ...baseParams, phaseErrorRad: 0 });
    expect(res.measuredBandwidthHz).toBeGreaterThan(2 * (w - 300));
    expect(res.measuredBandwidthHz).toBeLessThan(2 * (w + 300));
  });
});
