import { describe, expect, it } from 'vitest';
import { generateSingleTone } from '../../audio/testSignals';
import { SIMULATION_CONFIG } from '../../config/simulationConfig';
import { computeSpectrum } from '../fft';
import { runModulation } from '../modulation';
import type { Signal } from '../types';

function generateBandlimitedMultiTone(
  bandwidthW: number,
  durationSec = 1.0,
  sampleRate = SIMULATION_CONFIG.SAMPLE_RATE_HZ,
): Signal {
  const n = Math.floor(durationSec * sampleRate);
  const samples = new Float64Array(n);
  // Dense uniform tones spanning [200 Hz, W - 100 Hz] so 99% power BW matches W / 2W accurately
  const numTones = 16;
  const fMin = 200;
  const fMax = bandwidthW - 100;
  for (let t = 0; t < numTones; t++) {
    const f = fMin + ((fMax - fMin) * t) / (numTones - 1);
    const omega = (2 * Math.PI * f) / sampleRate;
    for (let i = 0; i < n; i++) {
      samples[i] += Math.cos(omega * i + t * 0.7);
    }
  }
  return {
    samples,
    sampleRate,
    meta: { bandwidthHz: bandwidthW, label: 'Multi-tone W test' },
  };
}

describe('Modulation Schemes & Spectral Accuracy', () => {
  it('DSB-SC occupied bandwidth is ~2W and SSB occupied bandwidth is ~W', () => {
    const wHz = 3400;
    const fc = 12000;
    const msg = generateBandlimitedMultiTone(wHz, 1.0);

    const dsb = runModulation(msg, {
      scheme: 'DSB-SC',
      carrierFreqHz: fc,
      carrierAmp: 1.0,
      bandwidthHz: wHz,
      modIndex: 0.8,
      vestigeHz: 1000,
      pilotRatio: 0,
      includePilot: false,
    });

    const usb = runModulation(msg, {
      scheme: 'SSB-USB',
      carrierFreqHz: fc,
      carrierAmp: 1.0,
      bandwidthHz: wHz,
      modIndex: 0.8,
      vestigeHz: 1000,
      pilotRatio: 0,
      includePilot: false,
    });

    const lsb = runModulation(msg, {
      scheme: 'SSB-LSB',
      carrierFreqHz: fc,
      carrierAmp: 1.0,
      bandwidthHz: wHz,
      modIndex: 0.8,
      vestigeHz: 1000,
      pilotRatio: 0,
      includePilot: false,
    });

    // DSB-SC spans [fc - W, fc + W] => ~2W (within 10% tolerance for 99% power BW)
    expect(dsb.metrics.measuredBandwidthHz).toBeGreaterThan(2 * wHz * 0.85);
    expect(dsb.metrics.measuredBandwidthHz).toBeLessThan(2 * wHz * 1.08);

    // SSB spans [fc, fc + W] or [fc - W, fc] => ~W
    expect(usb.metrics.measuredBandwidthHz).toBeGreaterThan(wHz * 0.85);
    expect(usb.metrics.measuredBandwidthHz).toBeLessThan(wHz * 1.1);

    expect(lsb.metrics.measuredBandwidthHz).toBeGreaterThan(wHz * 0.85);
    expect(lsb.metrics.measuredBandwidthHz).toBeLessThan(wHz * 1.1);
  });

  it('AM single-tone two-sided spectral lines equal Ac/2 at fc and Ac*m/4 at fc +/- fm', () => {
    const fs = SIMULATION_CONFIG.SAMPLE_RATE_HZ;
    const fc = 12_000;
    const fm = 1_000;
    const ac = 1.4;
    const m = 0.7;
    const msg = generateSingleTone(fm, 1.0, fs);

    const am = runModulation(msg, {
      scheme: 'AM',
      carrierFreqHz: fc,
      carrierAmp: ac,
      bandwidthHz: 3400,
      modIndex: m,
      vestigeHz: 1000,
      pilotRatio: 0,
      includePilot: false,
      isSingleTone: true,
      singleToneFreqHz: fm,
    });

    const twoSided = computeSpectrum(am.modulatedSignal.samples, fs, {
      windowType: 'hann',
      fftSize: SIMULATION_CONFIG.SPECTRUM_FFT_SIZE,
      twoSided: true,
    });

    const findPeak = (targetHz: number) => {
      let bestIdx = -1;
      let best = 0;
      for (let i = 0; i < twoSided.frequenciesHz.length; i++) {
        if (Math.abs(twoSided.frequenciesHz[i] - targetHz) <= 40) {
          if (twoSided.magnitude[i] > best) {
            best = twoSided.magnitude[i];
            bestIdx = i;
          }
        }
      }
      if (bestIdx > 0 && bestIdx < twoSided.magnitude.length - 1) {
        const yL = twoSided.magnitude[bestIdx - 1];
        const yC = twoSided.magnitude[bestIdx];
        const yR = twoSided.magnitude[bestIdx + 1];
        const denom = yL - 2 * yC + yR;
        if (denom < -1e-12) {
          const delta = (0.5 * (yL - yR)) / denom;
          return yC - 0.25 * (yL - yR) * delta;
        }
      }
      return best;
    };

    const carrierPeakPos = findPeak(fc);
    const carrierPeakNeg = findPeak(-fc);
    const usbPeakPos = findPeak(fc + fm);
    const lsbPeakPos = findPeak(fc - fm);

    expect(carrierPeakPos).toBeCloseTo(ac / 2, 2);
    expect(carrierPeakNeg).toBeCloseTo(ac / 2, 2);
    expect(usbPeakPos).toBeCloseTo((ac * m) / 4, 2);
    expect(lsbPeakPos).toBeCloseTo((ac * m) / 4, 2);

    // Sideband relative to carrier ratio = (Ac*m/4) / (Ac/2) = m/2 each
    expect(usbPeakPos / carrierPeakPos).toBeCloseTo(m / 2, 2);
    // Total sideband amplitude relative to carrier is Ac*m/2
    expect((usbPeakPos + lsbPeakPos) / carrierPeakPos).toBeCloseTo(m, 2);

    // Efficiency eta = m^2 * Px / (1 + m^2 * Px); for cos, Px = 0.5
    const expectedEta = (m * m * 0.5) / (1 + m * m * 0.5);
    expect(am.metrics.theoreticalEfficiency).toBeCloseTo(expectedEta, 3);
    expect(am.metrics.measuredEfficiency).toBeCloseTo(expectedEta, 2);
  });

  it('VSB shaping satisfies H(f - fc) + H(f + fc) = 1 over |f| <= W', () => {
    const msg = generateSingleTone(1000, 0.5);
    const vsb = runModulation(msg, {
      scheme: 'VSB',
      carrierFreqHz: 12000,
      carrierAmp: 1.0,
      bandwidthHz: 3400,
      modIndex: 0.8,
      vestigeHz: 1000,
      pilotRatio: 0,
      includePilot: false,
    });

    expect(vsb.vsbAnalysis).toBeDefined();
    expect(vsb.vsbAnalysis!.satisfiesNoDistortion).toBe(true);
    expect(vsb.vsbAnalysis!.maxDeviation).toBeLessThan(1e-6);
  });

  it('flags AM overmodulation when m > 1', () => {
    const msg = generateSingleTone(1000, 0.5);
    const amOver = runModulation(msg, {
      scheme: 'AM',
      carrierFreqHz: 12000,
      carrierAmp: 1.0,
      bandwidthHz: 3400,
      modIndex: 1.35,
      vestigeHz: 1000,
      pilotRatio: 0,
      includePilot: false,
    });
    expect(amOver.metrics.isOvermodulated).toBe(true);
  });
});
