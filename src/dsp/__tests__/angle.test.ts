import { describe, expect, it } from 'vitest';
import { SIMULATION_CONFIG } from '../../config/simulationConfig';
import {
  besselJ,
  harmonicsForPower,
  runAngleDemodulation,
  runAngleModulation,
} from '../angle';
import { hilbertTransform } from '../hilbert';
import type { AngleModParams, Signal } from '../types';

function makeSingleTone(
  fmHz: number,
  durationSec = 1.0,
  sampleRate = SIMULATION_CONFIG.SAMPLE_RATE_HZ,
): Signal {
  const n = Math.round(durationSec * sampleRate);
  const samples = new Float64Array(n);
  const omega = (2 * Math.PI * fmHz) / sampleRate;
  for (let i = 0; i < n; i++) {
    samples[i] = Math.cos(omega * i);
  }
  return {
    samples,
    sampleRate,
    meta: { bandwidthHz: fmHz, label: `Tone ${fmHz} Hz` },
  };
}

function makeFmParams(overrides: Partial<AngleModParams> = {}): AngleModParams {
  return {
    scheme: 'FM',
    carrierFreqHz: 12_000,
    carrierAmp: 1.0,
    bandwidthHz: 3_400,
    freqDeviationHz: 2_000,
    phaseDeviationRad: 2.0,
    isSingleTone: true,
    singleToneFreqHz: 1_000,
    ...overrides,
  };
}

describe('Bessel functions', () => {
  it('computes J0(0)=1, J1(0)=0, and first root J0(2.4048) ~ 0', () => {
    expect(besselJ(0, 0)).toBeCloseTo(1, 6);
    expect(Math.abs(besselJ(1, 0))).toBeLessThan(1e-6);
    expect(Math.abs(besselJ(0, 2.4048))).toBeLessThan(1e-3);
  });

  it('satisfies J_{-n}(x) = (-1)^n J_n(x)', () => {
    const x = 3.2;
    for (let n = 1; n <= 5; n++) {
      const sign = n % 2 === 0 ? 1 : -1;
      expect(besselJ(-n, x)).toBeCloseTo(sign * besselJ(n, x), 10);
    }
  });

  it('satisfies Parseval identity sum_n Jn(5)^2 = 1 within 1e-4', () => {
    let sum = besselJ(0, 5) ** 2;
    for (let n = 1; n <= 25; n++) {
      sum += 2 * besselJ(n, 5) ** 2;
    }
    expect(Math.abs(sum - 1)).toBeLessThan(1e-4);
  });

  it('matches lecture example: beta = 5 -> harmonicsFor99 === 6', () => {
    expect(harmonicsForPower(5, 0.99)).toBe(6);
  });
});

describe('FM/PM modulation and metrics', () => {
  it('computes Carson bandwidth and beta for delta_f = 5 kHz, fm = 1 kHz', () => {
    const msg = makeSingleTone(1_000);
    const res = runAngleModulation(
      msg,
      makeFmParams({ freqDeviationHz: 5_000, singleToneFreqHz: 1_000 }),
    );
    expect(res.metrics.beta).toBe(5);
    expect(res.metrics.carsonBandwidthHz).toBe(12_000);
  });

  it('maintains constant envelope power Ac^2/2 within 1% for beta = 0.5, 2, 5', () => {
    const msg = makeSingleTone(1_000);
    const ac = 1.4;
    const expectedPower = (ac * ac) / 2;

    for (const beta of [0.5, 2, 5]) {
      const res = runAngleModulation(
        msg,
        makeFmParams({
          carrierAmp: ac,
          freqDeviationHz: beta * 1_000,
          singleToneFreqHz: 1_000,
        }),
      );
      const relErr =
        Math.abs(res.metrics.totalPower - expectedPower) / expectedPower;
      expect(relErr).toBeLessThan(0.01);
    }
  });

  it('matches Bessel spectral line amplitudes for beta = 2, fc = 12 kHz, fm = 1 kHz, Ac = 1 within 3%', () => {
    const msg = makeSingleTone(1_000, 2.0);
    const res = runAngleModulation(
      msg,
      makeFmParams({
        carrierFreqHz: 12_000,
        carrierAmp: 1.0,
        freqDeviationHz: 2_000,
        singleToneFreqHz: 1_000,
      }),
    );

    const lines = res.metrics.besselLines!;
    expect(lines).toBeDefined();
    const n0 = lines.find((l) => l.n === 0)!;
    const nPos1 = lines.find((l) => l.n === 1)!;
    const nNeg1 = lines.find((l) => l.n === -1)!;

    expect(n0.theoreticalAmp).toBeCloseTo(0.2239, 3);
    expect(Math.abs(n0.measuredAmp - 0.2239) / 0.2239).toBeLessThan(0.03);

    expect(nPos1.theoreticalAmp).toBeCloseTo(0.5767, 3);
    expect(Math.abs(nPos1.measuredAmp - 0.5767) / 0.5767).toBeLessThan(0.03);
    expect(Math.abs(nNeg1.measuredAmp - 0.5767) / 0.5767).toBeLessThan(0.03);
  });

  it('exhibits carrier null at beta = 2.4048 (< 0.02 * Ac)', () => {
    const msg = makeSingleTone(1_000, 2.0);
    const ac = 1.5;
    const res = runAngleModulation(
      msg,
      makeFmParams({
        carrierAmp: ac,
        freqDeviationHz: 2.4048 * 1_000,
        singleToneFreqHz: 1_000,
      }),
    );
    const carrierLine = res.metrics.besselLines!.find((l) => l.n === 0)!;
    expect(carrierLine.measuredAmp).toBeLessThan(0.02 * ac);
  });

  it('achieves max instantaneous phase deviation ~ phaseDeviationRad for PM single tone', () => {
    const msg = makeSingleTone(1_000, 1.0);
    const kp = 1.75;
    const res = runAngleModulation(
      msg,
      makeFmParams({
        scheme: 'PM',
        phaseDeviationRad: kp,
      }),
    );

    const modSamples = res.modulatedSignal.samples;
    const hilb = hilbertTransform(modSamples);
    const omegaC = (2 * Math.PI * 12_000) / res.modulatedSignal.sampleRate;

    // Measure unwrapped phase deviation in interior (away from LPF/Hilbert edges)
    let maxDev = 0;
    let prevRaw = Math.atan2(hilb[0], modSamples[0]);
    let unwrapped = prevRaw;
    const trim = 512;
    const phiVals: number[] = [];
    for (let i = 1; i < modSamples.length; i++) {
      const raw = Math.atan2(hilb[i], modSamples[i]);
      let d = raw - prevRaw;
      if (d > Math.PI) d -= 2 * Math.PI;
      if (d < -Math.PI) d += 2 * Math.PI;
      unwrapped += d;
      prevRaw = raw;
      if (i >= trim && i < modSamples.length - trim) {
        phiVals.push(unwrapped - omegaC * i);
      }
    }
    const meanPhi = phiVals.reduce((a, b) => a + b, 0) / phiVals.length;
    for (const p of phiVals) {
      maxDev = Math.max(maxDev, Math.abs(p - meanPhi));
    }
    expect(maxDev).toBeCloseTo(kp, 2);
  });

  it('computes NBFM approximation NMSE < 0.01 for beta = 0.1 and > 0.1 for beta = 2', () => {
    const msg = makeSingleTone(1_000, 1.0);
    const narrow = runAngleModulation(
      msg,
      makeFmParams({ freqDeviationHz: 100, singleToneFreqHz: 1_000 }),
    );
    const wide = runAngleModulation(
      msg,
      makeFmParams({ freqDeviationHz: 2_000, singleToneFreqHz: 1_000 }),
    );

    expect(narrow.metrics.band).toBe('narrowband');
    expect(narrow.metrics.nbfmApproxNmse).toBeLessThan(0.01);
    expect(wide.metrics.band).toBe('wideband');
    expect(wide.metrics.nbfmApproxNmse).toBeGreaterThan(0.1);
  });
});

describe('FM/PM demodulation', () => {
  it('recovers FM (beta = 2) and PM messages with discriminator-ideal correlation > 0.99', () => {
    const msg = makeSingleTone(1_000, 1.0);

    const fmMod = runAngleModulation(
      msg,
      makeFmParams({ scheme: 'FM', freqDeviationHz: 2_000 }),
    );
    const fmDemod = runAngleDemodulation(fmMod, {
      scheme: 'FM',
      detector: 'discriminator-ideal',
      carrierFreqHz: 12_000,
      freqDeviationHz: 2_000,
      phaseDeviationRad: 2.0,
    });
    expect(fmDemod.correlation).toBeGreaterThan(0.99);

    const pmMod = runAngleModulation(
      msg,
      makeFmParams({ scheme: 'PM', phaseDeviationRad: 2.0 }),
    );
    const pmDemod = runAngleDemodulation(pmMod, {
      scheme: 'PM',
      detector: 'discriminator-ideal',
      carrierFreqHz: 12_000,
      freqDeviationHz: 2_000,
      phaseDeviationRad: 2.0,
    });
    expect(pmDemod.correlation).toBeGreaterThan(0.99);
  });

  it('recovers FM message with slope-envelope detector', () => {
    const msg = makeSingleTone(1_000, 1.0);
    const fmMod = runAngleModulation(
      msg,
      makeFmParams({ scheme: 'FM', freqDeviationHz: 2_000 }),
    );
    const fmDemod = runAngleDemodulation(fmMod, {
      scheme: 'FM',
      detector: 'slope-envelope',
      carrierFreqHz: 12_000,
      freqDeviationHz: 2_000,
      phaseDeviationRad: 2.0,
    });
    expect(fmDemod.correlation).toBeGreaterThan(0.99);
  });
});
