import { describe, expect, it } from 'vitest';
import { SIMULATION_CONFIG } from '../../config/simulationConfig';
import { oneSidedMagnitude, realToComplexSpectrum } from '../fdm/translate';
import { meanSquarePower, pearsonCorrelation } from '../metrics';
import { runStereo } from '../stereo';

const N = SIMULATION_CONFIG.STEREO_LAB.AUDIO_FFT_SIZE;

function makeTone(freqHz: number, amp = 1.0): Float64Array {
  const out = new Float64Array(N);
  const w = (2 * Math.PI * freqHz) / N;
  for (let n = 0; n < N; n++) {
    out[n] = amp * Math.cos(w * n);
  }
  return out;
}

describe('FM Stereo MPX Engine', () => {
  it('recovers left-only 1 kHz tone at phi=0 with correlationL > 0.999 and separationDb < -40', () => {
    const left = makeTone(1000, 1.0);
    const right = new Float64Array(N);
    const res = runStereo(left, right, {
      pilotAmp: 0.1,
      pilotPhaseErrorRad: 0,
      receiverMode: 'stereo',
    });

    expect(res.stereoIndicator).toBe(true);
    expect(res.correlationL).toBeGreaterThan(0.999);
    expect(res.separationDb).toBeLessThan(-40);
  });

  it('recovers independent L (1 kHz) and R (2.5 kHz) channels with correlations > 0.999', () => {
    const left = makeTone(1000, 1.0);
    const right = makeTone(2500, 1.0);
    const res = runStereo(left, right, {
      pilotAmp: 0.1,
      pilotPhaseErrorRad: 0,
      receiverMode: 'stereo',
    });

    expect(res.correlationL).toBeGreaterThan(0.999);
    expect(res.correlationR).toBeGreaterThan(0.999);
  });

  it('places pilot at 19 kHz with amp = pilotAmp (within 1%) and (L-R) 1 kHz tone at 37 & 39 kHz with amp a/2 (within 2%)', () => {
    const left = makeTone(1000, 1.0);
    const right = makeTone(1000, -1.0);
    const pilotAmp = 0.1;
    const res = runStereo(left, right, {
      pilotAmp,
      pilotPhaseErrorRad: 0,
      receiverMode: 'stereo',
    });

    const mag = oneSidedMagnitude(realToComplexSpectrum(res.composite));
    expect(Math.abs(mag[19_000] - pilotAmp) / pilotAmp).toBeLessThan(0.01);

    // Normalized xL = +0.45, xR = -0.45 -> (xL - xR) has amplitude a = 0.9 -> sidebands a/2 = 0.45
    const expectedSideband = SIMULATION_CONFIG.STEREO_LAB.PEAK_NORM_LEVEL;
    expect(Math.abs(mag[37_000] - expectedSideband) / expectedSideband).toBeLessThan(0.02);
    expect(Math.abs(mag[39_000] - expectedSideband) / expectedSideband).toBeLessThan(0.02);
  });

  it('matches theoretical separation at phi=60 deg (within 0.7 dB) and collapses to mono at phi=90 deg', () => {
    const left = makeTone(1000, 1.0);
    const right = new Float64Array(N);

    const res60 = runStereo(left, right, {
      pilotAmp: 0.1,
      pilotPhaseErrorRad: Math.PI / 3,
      receiverMode: 'stereo',
    });
    expect(res60.theorySeparationDb).toBeCloseTo(-9.5424, 2);
    expect(Math.abs(res60.separationDb - res60.theorySeparationDb)).toBeLessThan(0.7);

    const res90 = runStereo(left, right, {
      pilotAmp: 0.1,
      pilotPhaseErrorRad: Math.PI / 2,
      receiverMode: 'stereo',
    });
    const pL = meanSquarePower(res90.left);
    const pR = meanSquarePower(res90.right);
    expect(Math.abs(pL - pR) / Math.max(pL, pR)).toBeLessThan(0.01);
  });

  it('supports mono receiver mode with > 0.999 correlation to (L+R) and 19 kHz rejection < -40 dB', () => {
    const left = makeTone(1000, 1.0);
    const right = makeTone(2500, 0.5);
    const sumRef = new Float64Array(N);
    for (let i = 0; i < N; i++) sumRef[i] = left[i] + right[i];

    const pilotAmp = 0.1;
    const res = runStereo(left, right, {
      pilotAmp,
      pilotPhaseErrorRad: 0,
      receiverMode: 'mono',
    });

    expect(pearsonCorrelation(sumRef, res.mono)).toBeGreaterThan(0.999);
    const monoMag = oneSidedMagnitude(realToComplexSpectrum(res.mono));
    // 19 kHz at fs = 32768 Hz aliases to 32768 - 19000 = 13768 Hz if not filtered before decimation
    const aliased19kHzBin = N - SIMULATION_CONFIG.STEREO_LAB.PILOT_FREQ_HZ;
    const pilotLeakDb = 20 * Math.log10(Math.max(monoMag[aliased19kHzBin], 1e-12) / pilotAmp);
    expect(pilotLeakDb).toBeLessThan(-40);
  });

  it('sets stereoIndicator false when pilotAmp = 0', () => {
    const left = makeTone(1000, 1.0);
    const right = makeTone(2500, 1.0);
    const res = runStereo(left, right, {
      pilotAmp: 0,
      pilotPhaseErrorRad: 0,
      receiverMode: 'stereo',
    });
    expect(res.stereoIndicator).toBe(false);
  });
});
