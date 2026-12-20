import { describe, expect, it } from 'vitest';
import { SIMULATION_CONFIG } from '../../config/simulationConfig';
import {
  FDM_HIERARCHY,
  buildBasicGroupPlan,
  buildGroupSpectrum,
  buildSupergroupPlan,
  runFdmGroup,
  runFdmSupergroup,
} from '../fdm';
import { computeSpectrum } from '../fft';
import { peakAmplitude } from '../metrics';
import { resampleSinc } from '../resample';

function makeTone(
  freqHz: number,
  sampleRate: number,
  length: number,
  amp = 1.0,
): Float64Array {
  const out = new Float64Array(length);
  const w = (2 * Math.PI * freqHz) / sampleRate;
  for (let n = 0; n < length; n++) {
    out[n] = amp * Math.cos(w * n);
  }
  return out;
}

describe('resampleSinc', () => {
  it('downsamples 1 kHz tone 96000 -> 8192 keeping amplitude within 1% and frequency', () => {
    const srcFs = SIMULATION_CONFIG.SAMPLE_RATE_HZ;
    const dstFs = SIMULATION_CONFIG.FDM_LAB.VOICE_RATE_HZ;
    const tone = makeTone(1000, srcFs, srcFs, 1.0);
    const resampled = resampleSinc(tone, srcFs, dstFs, 16);

    expect(resampled.length).toBe(dstFs);
    // Trim edges slightly for boundary sinc truncation
    const interior = resampled.subarray(64, resampled.length - 64);
    const amp = peakAmplitude(interior);
    expect(Math.abs(amp - 1.0)).toBeLessThan(0.01);

    const spec = computeSpectrum(resampled, dstFs, {
      twoSided: false,
      windowType: 'hann',
    });
    let maxIdx = 0;
    for (let k = 1; k < spec.magnitude.length; k++) {
      if (spec.magnitude[k] > spec.magnitude[maxIdx]) maxIdx = k;
    }
    expect(Math.abs(spec.frequenciesHz[maxIdx] - 1000)).toBeLessThanOrEqual(2);
  });
});

describe('FDM Frequency Plans & Hierarchy', () => {
  it('builds basic group plan for lsb-64-108 and usb-60-104 without overlaps', () => {
    const lsb = buildBasicGroupPlan('lsb-64-108');
    expect(lsb).toHaveLength(12);
    expect(lsb[0].carrierHz).toBe(108_000);
    expect(lsb[11].carrierHz).toBe(64_000);

    const usb = buildBasicGroupPlan('usb-60-104');
    expect(usb).toHaveLength(12);
    expect(usb[0].carrierHz).toBe(104_000);
    expect(usb[11].carrierHz).toBe(60_000);

    for (const plan of [lsb, usb]) {
      const sorted = [...plan].sort((a, b) => a.bandLowHz - b.bandLowHz);
      expect(sorted[0].bandLowHz).toBe(60_000);
      expect(sorted[sorted.length - 1].bandHighHz).toBe(108_000);
      for (let i = 1; i < sorted.length; i++) {
        expect(sorted[i].bandLowHz).toBe(sorted[i - 1].bandHighHz);
      }
    }
  });

  it('builds supergroup plan spanning 312-552 kHz (240 kHz, 60 channels)', () => {
    const sg = buildSupergroupPlan();
    expect(sg).toHaveLength(5);
    expect(sg.map((g) => g.carrierHz)).toEqual([
      420_000, 468_000, 516_000, 564_000, 612_000,
    ]);
    const totalBw = sg.reduce((acc, g) => acc + (g.bandHighHz - g.bandLowHz), 0);
    expect(totalBw).toBe(240_000);
    expect(sg[0].bandLowHz).toBe(312_000);
    expect(sg[4].bandHighHz).toBe(552_000);
    expect(sg.length * 12).toBe(60);
  });

  it('matches the lecture FDM_HIERARCHY table', () => {
    expect(FDM_HIERARCHY).toHaveLength(4);
    expect(FDM_HIERARCHY[0]).toMatchObject({
      name: 'Group',
      bandLabel: '60-108 kHz',
      bandwidthLabel: '48 kHz',
      channels: 12,
    });
    expect(FDM_HIERARCHY[1]).toMatchObject({
      name: 'SuperGroup',
      bandLabel: '312-552 kHz',
      bandwidthLabel: '240 kHz',
      channels: 60,
    });
    expect(FDM_HIERARCHY[2]).toMatchObject({
      name: 'MasterGroup',
      bandLabel: '564-3084 kHz',
      bandwidthLabel: '2.52 MHz',
      channels: 600,
    });
    expect(FDM_HIERARCHY[3]).toMatchObject({
      name: 'JumboGroup',
      bandLabel: '0.5-15.5 MHz',
      bandwidthLabel: '17 MHz',
      channels: 3600,
    });
    expect(FDM_HIERARCHY[3].note).toBeTruthy();
  });
});

describe('FDM Group & Supergroup Engines', () => {
  const N = SIMULATION_CONFIG.FDM_LAB.VOICE_FFT_SIZE;

  it('preserves unit translator gain: 1 kHz tone amp 1 in ch 1 -> amp 1 +/- 1% at 107 kHz (lsb) and 105 kHz (usb)', () => {
    const empty = () => new Float64Array(N);
    const voicesLsb = Array.from({ length: 12 }, (_, i) =>
      i === 0 ? makeTone(1000, N, N, 1.0) : empty(),
    );
    const resLsb = runFdmGroup(voicesLsb, 'lsb-64-108');
    expect(resLsb.compositeSpectrumMag[107_000]).toBeCloseTo(1.0, 2);

    const voicesUsb = Array.from({ length: 12 }, (_, i) =>
      i === 0 ? makeTone(1000, N, N, 1.0) : empty(),
    );
    const resUsb = runFdmGroup(voicesUsb, 'usb-60-104');
    expect(resUsb.compositeSpectrumMag[105_000]).toBeCloseTo(1.0, 2);
  });

  it('round-trips 12 distinct tones with correlation > 0.999, crosstalk < -60 dB, and out-of-band power < 1e-6', () => {
    const voices = Array.from({ length: 12 }, (_, k) =>
      makeTone(400 + 250 * k, N, N, 0.8),
    );
    const res = runFdmGroup(voices, 'lsb-64-108');

    for (let i = 0; i < 12; i++) {
      expect(res.correlations[i]).toBeGreaterThan(0.999);
      expect(res.crosstalkDb[i]).toBeLessThan(-60);
    }

    let totalPower = 0;
    let outOfBandPower = 0;
    for (let k = 0; k < res.compositeSpectrumMag.length; k++) {
      const p = res.compositeSpectrumMag[k] * res.compositeSpectrumMag[k];
      totalPower += p;
      if (k < 60_000 || k > 108_000) {
        outOfBandPower += p;
      }
    }
    expect(outOfBandPower / totalPower).toBeLessThan(1e-6);
  });

  it('round-trips 60-channel supergroup with correlation > 0.999 on 3 sample channels and band 312-552 kHz', () => {
    const allVoices: Float64Array[][] = [];
    const groupSpectra = [];
    for (let g = 0; g < 5; g++) {
      const gVoices = Array.from({ length: 12 }, (_, k) =>
        makeTone(400 + 200 * k + 30 * g, N, N, 0.8),
      );
      allVoices.push(gVoices);
      groupSpectra.push(buildGroupSpectrum(gVoices, 'lsb-64-108'));
    }

    const sampleRefs = [
      { channel: 1, voice: allVoices[0][0] },
      { channel: 25, voice: allVoices[2][0] },
      { channel: 60, voice: allVoices[4][11] },
    ];

    const res = runFdmSupergroup(groupSpectra, 'lsb-64-108', sampleRefs);
    expect(res.occupiedLowHz).toBeGreaterThanOrEqual(312_000);
    expect(res.occupiedHighHz).toBeLessThanOrEqual(552_000);
    expect(res.sampleRecovered).toHaveLength(3);
    for (const s of res.sampleRecovered) {
      expect(s.correlation).toBeGreaterThan(0.999);
    }
  });
});
