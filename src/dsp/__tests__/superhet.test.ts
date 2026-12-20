import { describe, expect, it } from 'vitest';
import { SIMULATION_CONFIG } from '../../config/simulationConfig';
import { computeSpectrum } from '../fft';
import { meanSquarePower } from '../metrics';
import { computeSuperhetFrequencies, loTuningRange, runSuperhet } from '../superhet';
import type { SuperhetParams } from '../types';

const FS = SIMULATION_CONFIG.SAMPLE_RATE_HZ;
const DURATION_SEC = SIMULATION_CONFIG.DEFAULT_DURATION_SEC;
const NUM_SAMPLES = Math.round(FS * DURATION_SEC);
const CFG = SIMULATION_CONFIG.SUPERHET_LAB;

function makeTone(freqHz: number, numSamples = NUM_SAMPLES, sampleRate = FS): Float64Array {
  const out = new Float64Array(numSamples);
  const omega = (2 * Math.PI * freqHz) / sampleRate;
  for (let i = 0; i < numSamples; i++) {
    out[i] = Math.cos(omega * i);
  }
  return out;
}

function defaultParams(overrides: Partial<SuperhetParams> = {}): SuperhetParams {
  return {
    stationFreqHz: CFG.stationFreqHz,
    ifFreqHz: CFG.ifFreqHz,
    conversion: CFG.conversion,
    rfBandwidthHz: CFG.rfBandwidthHz,
    rfOrder: CFG.rfOrder,
    ifBandwidthHz: CFG.ifBandwidthHz,
    ifOrder: CFG.ifOrder,
    bandwidthHz: CFG.bandwidthHz,
    carrierAmp: SIMULATION_CONFIG.CARRIER_AMP.DEFAULT_V,
    modIndex: CFG.modIndex,
    imageStation: { enabled: false, amplitudeRatio: CFG.imageAmpRatio },
    adjacentStation: {
      enabled: false,
      offsetHz: CFG.adjacentOffsetHz,
      amplitudeRatio: CFG.adjacentAmpRatio,
    },
    agcEnabled: false,
    inputLevel: 1.0,
    ...overrides,
  };
}

describe('Superheterodyne Receiver Engine', () => {
  const desiredTone = makeTone(CFG.desiredToneHz);
  const interfererTone = makeTone(CFG.interfererToneHz);

  it('computes lecture example up-side and down-side LO and image frequencies', () => {
    const up = computeSuperhetFrequencies(
      CFG.LECTURE_EXAMPLE.fc,
      CFG.LECTURE_EXAMPLE.ifHz,
      'up-side',
    );
    expect(up.loHz).toBe(1_305_000);
    expect(up.imageHz).toBe(1_760_000);

    const down = computeSuperhetFrequencies(1_500_000, CFG.LECTURE_EXAMPLE.ifHz, 'down-side');
    expect(down.loHz).toBe(1_045_000);
    expect(down.imageHz).toBe(590_000);
  });

  it('computes AM broadcast band LO tuning range and ratio', () => {
    const ranges = loTuningRange(CFG.AM_BAND.low, CFG.AM_BAND.high, CFG.AM_IF);
    expect(ranges.up.lowHz).toBe(1_005_000);
    expect(ranges.up.highHz).toBe(2_055_000);
    expect(ranges.up.ratio).toBeCloseTo(2.0448, 2);

    expect(ranges.down.lowHz).toBe(95_000);
    expect(ranges.down.highHz).toBe(1_145_000);
    expect(ranges.down.ratio).toBeCloseTo(12.0526, 2);
  });

  it('places the strongest mixer output component at f_IF (+/- 1 bin)', () => {
    const res = runSuperhet(desiredTone, interfererTone, defaultParams());
    const spec = computeSpectrum(res.afterMixer.samples, FS, {
      windowType: 'hann',
      twoSided: false,
    });

    // Find peak bin in the IF neighborhood [0, f_LO] (excluding DC & sum terms)
    let peakIdx = 0;
    let peakMag = -1;
    const maxSearchHz = res.loFreqHz;
    for (let k = 1; k < spec.frequenciesHz.length; k++) {
      if (spec.frequenciesHz[k] >= maxSearchHz) break;
      if (spec.magnitude[k] > peakMag) {
        peakMag = spec.magnitude[k];
        peakIdx = k;
      }
    }
    const binHz = spec.frequenciesHz[1] - spec.frequenciesHz[0];
    expect(Math.abs(spec.frequenciesHz[peakIdx] - CFG.ifFreqHz)).toBeLessThanOrEqual(binHz);
  });

  it('achieves correlation > 0.99 with no interferers for both up-side and down-side', () => {
    const upRes = runSuperhet(desiredTone, interfererTone, defaultParams({ conversion: 'up-side' }));
    expect(upRes.correlation).toBeGreaterThan(0.99);

    const downRes = runSuperhet(
      desiredTone,
      interfererTone,
      defaultParams({
        stationFreqHz: 20_000,
        ifFreqHz: 6_000,
        conversion: 'down-side',
      }),
    );
    expect(downRes.correlation).toBeGreaterThan(0.99);
  });

  it('shows image-only IF power within 1 dB of desired-only IF power when RF filter is bypassed', () => {
    const res = runSuperhet(
      desiredTone,
      interfererTone,
      defaultParams({ rfBandwidthHz: 40_000 }),
    );
    expect(Math.abs(res.imageRejectionMeasuredDb)).toBeLessThan(1.0);
  });

  it('matches theoretical image rejection within 1 dB and improves by >= 5 dB when narrowing RF BW', () => {
    const defRes = runSuperhet(desiredTone, interfererTone, defaultParams());
    expect(Math.abs(defRes.imageRejectionMeasuredDb - defRes.imageRejectionTheoryDb)).toBeLessThan(
      1.0,
    );

    const wideRf = runSuperhet(
      desiredTone,
      interfererTone,
      defaultParams({ rfBandwidthHz: 8_000 }),
    );
    const narrowRf = runSuperhet(
      desiredTone,
      interfererTone,
      defaultParams({ rfBandwidthHz: 4_000 }),
    );
    expect(narrowRf.imageRejectionMeasuredDb - wideRf.imageRejectionMeasuredDb).toBeGreaterThanOrEqual(
      5.0,
    );
  });

  it('flags rfBandwidthBelow2If accurately against 2 * f_IF', () => {
    const below = runSuperhet(
      desiredTone,
      interfererTone,
      defaultParams({ rfBandwidthHz: 6_000, ifFreqHz: 6_000 }),
    );
    expect(below.rfBandwidthBelow2If).toBe(true);

    const above = runSuperhet(
      desiredTone,
      interfererTone,
      defaultParams({ rfBandwidthHz: 14_000, ifFreqHz: 6_000 }),
    );
    expect(above.rfBandwidthBelow2If).toBe(false);
  });

  it('rejects adjacent channel by >= 10 dB more with ifOrder 6 than ifOrder 1', () => {
    const order1 = runSuperhet(
      desiredTone,
      interfererTone,
      defaultParams({ ifOrder: 1, ifBandwidthHz: 4_000 }),
    );
    const order6 = runSuperhet(
      desiredTone,
      interfererTone,
      defaultParams({ ifOrder: 6, ifBandwidthHz: 4_000 }),
    );
    expect(
      order6.adjacentRejectionMeasuredDb - order1.adjacentRejectionMeasuredDb,
    ).toBeGreaterThanOrEqual(10.0);
  });

  it('stabilizes recovered RMS within 1 dB with AGC on vs > 15 dB change with AGC off', () => {
    const trim = Math.round(CFG.AGC_TRIM_TAUS * CFG.agcTauSec * FS);

    const agcOnHigh = runSuperhet(
      desiredTone,
      interfererTone,
      defaultParams({ agcEnabled: true, inputLevel: 1.0 }),
    );
    const agcOnLow = runSuperhet(
      desiredTone,
      interfererTone,
      defaultParams({ agcEnabled: true, inputLevel: 0.1 }),
    );
    const rmsOnHigh = Math.sqrt(meanSquarePower(agcOnHigh.recovered.samples.subarray(trim)));
    const rmsOnLow = Math.sqrt(meanSquarePower(agcOnLow.recovered.samples.subarray(trim)));
    const diffOnDb = Math.abs(20 * Math.log10(rmsOnHigh / rmsOnLow));
    expect(diffOnDb).toBeLessThan(1.0);

    const agcOffHigh = runSuperhet(
      desiredTone,
      interfererTone,
      defaultParams({ agcEnabled: false, inputLevel: 1.0 }),
    );
    const agcOffLow = runSuperhet(
      desiredTone,
      interfererTone,
      defaultParams({ agcEnabled: false, inputLevel: 0.1 }),
    );
    const rmsOffHigh = Math.sqrt(meanSquarePower(agcOffHigh.recovered.samples.subarray(trim)));
    const rmsOffLow = Math.sqrt(meanSquarePower(agcOffLow.recovered.samples.subarray(trim)));
    const diffOffDb = Math.abs(20 * Math.log10(rmsOffHigh / rmsOffLow));
    expect(diffOffDb).toBeGreaterThan(15.0);
  });

  it('is completely reproducible across repeated runs', () => {
    const params = defaultParams({
      agcEnabled: true,
      imageStation: { enabled: true, amplitudeRatio: 1 },
      adjacentStation: { enabled: true, offsetHz: 8_000, amplitudeRatio: 1 },
    });
    const run1 = runSuperhet(desiredTone, interfererTone, params);
    const run2 = runSuperhet(desiredTone, interfererTone, params);

    expect(run1.correlation).toBe(run2.correlation);
    expect(run1.imageRejectionMeasuredDb).toBe(run2.imageRejectionMeasuredDb);
    expect(run1.recovered.samples).toEqual(run2.recovered.samples);
  });
});
