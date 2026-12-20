import { describe, expect, it } from 'vitest';
import { SIMULATION_CONFIG } from '../../config/simulationConfig';
import { applyLinearPhaseFIR, designLowpassFIR } from '../filters';
import { meanSquarePower } from '../metrics';
import { generateGaussianNoise } from '../noise';
import {
  analyzeNarrowbandNoise,
  deemphasisImprovement,
  runNoiseChain,
  runSnrSweep,
} from '../noiseLab';
import type { NoiseChainParams, Signal } from '../types';

const FS = SIMULATION_CONFIG.SAMPLE_RATE_HZ;
const DURATION_SEC = SIMULATION_CONFIG.DEFAULT_DURATION_SEC; // 2-second clips
const FM_TONE_HZ = SIMULATION_CONFIG.TEST_SIGNALS.SINGLE_TONE_HZ; // 1 kHz
const SEED = SIMULATION_CONFIG.NOISE_LAB.DEFAULT_SEED;

function makeSingleToneMessage(seconds = DURATION_SEC, freqHz = FM_TONE_HZ): Signal {
  const n = Math.round(seconds * FS);
  const samples = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    samples[i] = Math.cos((2 * Math.PI * freqHz * i) / FS);
  }
  return {
    samples,
    sampleRate: FS,
    meta: { label: 'Single Tone 1 kHz' },
  };
}

function makeBaseParams(overrides: Partial<NoiseChainParams> = {}): NoiseChainParams {
  return {
    scheme: 'DSB-SC',
    carrierFreqHz: SIMULATION_CONFIG.NOISE_LAB.CARRIER_FREQ_HZ,
    carrierAmp: SIMULATION_CONFIG.NOISE_LAB.CARRIER_AMP_V,
    bandwidthHz: SIMULATION_CONFIG.NOISE_LAB.BANDWIDTH_HZ,
    modIndex: SIMULATION_CONFIG.NOISE_LAB.AM_MOD_INDEX,
    fmBeta: SIMULATION_CONFIG.NOISE_LAB.FM_BETA,
    snrInDb: SIMULATION_CONFIG.NOISE_LAB.SNR_IN_DB,
    seed: SEED,
    isSingleTone: true,
    singleToneFreqHz: FM_TONE_HZ,
    ...overrides,
  };
}

describe('Noise & SNR Lab DSP engine', () => {
  it('noise generator has zero mean and in-band power within 3% of N0*W', () => {
    const n = Math.round(DURATION_SEC * FS);
    const stdDev = 1.5;
    const w = generateGaussianNoise(n, stdDev, SEED);

    let mean = 0;
    for (let i = 0; i < n; i++) mean += w[i];
    mean /= n;
    expect(Math.abs(mean)).toBeLessThan(0.02);

    const wHz = SIMULATION_CONFIG.NOISE_LAB.BANDWIDTH_HZ;
    const lpf = designLowpassFIR(wHz, FS, SIMULATION_CONFIG.NOISE_LAB.LPF_TAPS);
    const inBand = applyLinearPhaseFIR(w, lpf);
    const trim = SIMULATION_CONFIG.NOISE_LAB.EDGE_TRIM_SAMPLES;
    const inBandPower = meanSquarePower(inBand.subarray(trim, n - trim));

    // N0 = 2 * sigma^2 / fs; expected in-band power = N0 * W
    const expectedInBandPower = ((2 * stdDev * stdDev) / FS) * wHz;
    const relErr = Math.abs(inBandPower - expectedInBandPower) / expectedInBandPower;
    expect(relErr).toBeLessThan(0.03);
  });

  it('measured (SNR)_I is within 0.3 dB of requested snrInDb', () => {
    const msg = makeSingleToneMessage();
    const res = runNoiseChain(msg, makeBaseParams({ scheme: 'DSB-SC', snrInDb: 20 }));
    expect(Math.abs(res.snrInMeasuredDb - 20)).toBeLessThan(0.3);
  });

  it('DSB-SC and SSB at snrIn = 20 dB achieve figure of merit within 0.7 dB of 0 dB', () => {
    const msg = makeSingleToneMessage();
    const dsb = runNoiseChain(msg, makeBaseParams({ scheme: 'DSB-SC', snrInDb: 20 }));
    const ssb = runNoiseChain(msg, makeBaseParams({ scheme: 'SSB', snrInDb: 20 }));

    expect(Math.abs(dsb.figureOfMeritDb - 0)).toBeLessThan(0.7);
    expect(Math.abs(ssb.figureOfMeritDb - 0)).toBeLessThan(0.7);
  });

  it('AM coherent and AM envelope (mu=1, snrIn=25 dB) achieve FoM within 0.8 dB of -4.77 dB', () => {
    const msg = makeSingleToneMessage();
    const expectedDb = 10 * Math.log10(1 / 3); // -4.7712 dB

    const amCoh = runNoiseChain(
      msg,
      makeBaseParams({ scheme: 'AM-coh', modIndex: 1.0, snrInDb: 25 }),
    );
    const amEnv = runNoiseChain(
      msg,
      makeBaseParams({ scheme: 'AM-env', modIndex: 1.0, snrInDb: 25 }),
    );

    expect(Math.abs(amCoh.figureOfMeritDb - expectedDb)).toBeLessThan(0.8);
    expect(Math.abs(amEnv.figureOfMeritDb - expectedDb)).toBeLessThan(0.8);
  });

  it('FM beta=2 and beta=5 at snrIn=25 dB match theoretical FoM within 1.2 dB', () => {
    const msg = makeSingleToneMessage();
    const fm2 = runNoiseChain(
      msg,
      makeBaseParams({ scheme: 'FM', fmBeta: 2, snrInDb: 25 }),
    );
    const fm5 = runNoiseChain(
      msg,
      makeBaseParams({ scheme: 'FM', fmBeta: 5, snrInDb: 25 }),
    );

    expect(Math.abs(fm2.figureOfMeritDb - 10 * Math.log10(6))).toBeLessThan(1.2);
    expect(Math.abs(fm5.figureOfMeritDb - 10 * Math.log10(37.5))).toBeLessThan(1.2);
  });

  it('threshold effect: at snrIn = 5 dB, FM (beta=5) drops >= 3 dB below theory and AM-env degrades', () => {
    const msg = makeSingleToneMessage();
    const amEnvLow = runNoiseChain(
      msg,
      makeBaseParams({ scheme: 'AM-env', modIndex: 1.0, snrInDb: 5 }),
    );
    const fm5Low = runNoiseChain(
      msg,
      makeBaseParams({ scheme: 'FM', fmBeta: 5, snrInDb: 5 }),
    );

    const fmTheoryOut = fm5Low.snrInMeasuredDb + fm5Low.theoreticalFigureOfMeritDb;

    // By triangle inequality | |z_s+z_n| - |z_s| | <= |z_n|, P(clean)/P(noisy-clean) for AM-env
    // stays bounded near theory at 5 dB, while distortion (NMSE / correlation) degrades sharply.
    expect(amEnvLow.correlation).toBeLessThan(0.8);
    expect(fm5Low.snrOutDb).toBeLessThan(fmTheoryOut - 3);
  });

  it('FM beats AM above threshold at snrIn = 25 dB by > 15 dB', () => {
    const msg = makeSingleToneMessage();
    const am = runNoiseChain(
      msg,
      makeBaseParams({ scheme: 'AM-env', modIndex: 1.0, snrInDb: 25 }),
    );
    const fm = runNoiseChain(
      msg,
      makeBaseParams({ scheme: 'FM', fmBeta: 5, snrInDb: 25 }),
    );

    expect(fm.snrOutDb).toBeGreaterThan(am.snrOutDb + 15);
  });

  it('narrowband noise quadrature variances, correlation, Rayleigh and Rician KS statistics', () => {
    const rayleighRes = analyzeNarrowbandNoise({
      sampleRate: FS,
      carrierFreqHz: SIMULATION_CONFIG.NOISE_LAB.CARRIER_FREQ_HZ,
      bandwidthHz: SIMULATION_CONFIG.NOISE_LAB.BANDWIDTH_HZ,
      seconds: DURATION_SEC,
      seed: SEED,
    });

    expect(
      Math.abs(rayleighRes.varianceI - rayleighRes.varianceN) / rayleighRes.varianceN,
    ).toBeLessThan(0.05);
    expect(
      Math.abs(rayleighRes.varianceQ - rayleighRes.varianceN) / rayleighRes.varianceN,
    ).toBeLessThan(0.05);
    expect(Math.abs(rayleighRes.correlationIQ)).toBeLessThan(0.05);
    expect(rayleighRes.stats.ksStatistic).toBeLessThan(0.05);

    const ricianRes = analyzeNarrowbandNoise({
      sampleRate: FS,
      carrierFreqHz: SIMULATION_CONFIG.NOISE_LAB.CARRIER_FREQ_HZ,
      bandwidthHz: SIMULATION_CONFIG.NOISE_LAB.BANDWIDTH_HZ,
      seconds: DURATION_SEC,
      seed: SEED,
      sineAmplitude: 3 * rayleighRes.stats.sigma,
    });
    expect(ricianRes.stats.ksStatistic).toBeLessThan(0.05);
  });

  it('deemphasisImprovement(15000, 2100) returns factor in [21, 22] and dB in [13.2, 13.5]', () => {
    const res = deemphasisImprovement(15000, 2100);
    expect(res.factor).toBeGreaterThanOrEqual(21);
    expect(res.factor).toBeLessThanOrEqual(22);
    expect(res.db).toBeGreaterThanOrEqual(13.2);
    expect(res.db).toBeLessThanOrEqual(13.5);
  });

  it('produces identical output for the same seed and detects sweep threshold', () => {
    const msg = makeSingleToneMessage();
    const params = makeBaseParams({ scheme: 'FM', fmBeta: 5, snrInDb: 20 });
    const run1 = runNoiseChain(msg, params);
    const run2 = runNoiseChain(msg, params);

    expect(run1.snrOutDb).toBe(run2.snrOutDb);
    expect(run1.noisyReceived.samples).toEqual(run2.noisyReceived.samples);

    const sweep = runSnrSweep(msg, params, [5, 15, 25]);
    expect(sweep.points).toHaveLength(3);
    expect(sweep.thresholdSnrInDb).toBe(25);
  });
});
