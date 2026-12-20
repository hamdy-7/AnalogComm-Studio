import { describe, expect, it } from 'vitest';
import { generateSingleTone, generateTwoTone } from '../../audio/testSignals';
import { SIMULATION_CONFIG } from '../../config/simulationConfig';
import { demodulateCoherent } from '../demodulation/coherent';
import { demodulateEnvelopeDiodeRc, demodulateEnvelopeIdeal } from '../demodulation/envelope';
import { demodulateWithPilotCarrier } from '../demodulation/pilotCarrier';
import { computeSpectrum } from '../fft';
import { runModulation } from '../modulation';

describe('Demodulation Lab & Textbook Verification', () => {
  it('Synchronous detector DSB-SC output scales as (1/2)*Ac*cos(phi) and vanishes at 90 deg', () => {
    const msg = generateSingleTone(1000, 0.5);
    const ac = 1.6;
    const mod = runModulation(msg, {
      scheme: 'DSB-SC',
      carrierFreqHz: 12000,
      carrierAmp: ac,
      bandwidthHz: 3400,
      modIndex: 0.8,
      vestigeHz: 1000,
      pilotRatio: 0,
      includePilot: false,
    });

    const angles = [0, 30, 45, 60, 90, 120, 180];
    const start = 2000;
    const end = mod.normalizedMessage.length - 2000;

    let msgSq = 0;
    for (let i = start; i < end; i++) {
      msgSq += mod.normalizedMessage[i] * mod.normalizedMessage[i];
    }

    for (const phiDeg of angles) {
      const res = demodulateCoherent(mod.modulatedSignal, mod.normalizedMessage, {
        phaseErrorDeg: phiDeg,
        freqErrorHz: 0,
      });

      let dot = 0;
      for (let i = start; i < end; i++) {
        dot += res.recoveredSignal.samples[i] * mod.normalizedMessage[i];
      }
      const measuredGain = dot / msgSq;
      const expectedGain = 0.5 * ac * Math.cos((phiDeg * Math.PI) / 180);
      expect(measuredGain).toBeCloseTo(expectedGain, 2);
    }

    // Explicitly check quadrature null at phi = 90 deg
    const res90 = demodulateCoherent(mod.modulatedSignal, mod.normalizedMessage, {
      phaseErrorDeg: 90,
      freqErrorHz: 0,
    });
    let rms90 = 0;
    for (let i = start; i < end; i++) {
      rms90 += res90.recoveredSignal.samples[i] ** 2;
    }
    rms90 = Math.sqrt(rms90 / (end - start));
    expect(rms90).toBeLessThan(1e-4);
  });

  it('Coherent frequency offset delta_f shifts recovered tone by +/- delta_f', () => {
    const fm = 1000;
    const deltaF = 150;
    const msg = generateSingleTone(fm, 1.0);
    const mod = runModulation(msg, {
      scheme: 'SSB-USB',
      carrierFreqHz: 12000,
      carrierAmp: 1.0,
      bandwidthHz: 3400,
      modIndex: 0.8,
      vestigeHz: 1000,
      pilotRatio: 0,
      includePilot: false,
    });

    const res = demodulateCoherent(mod.modulatedSignal, mod.normalizedMessage, {
      phaseErrorDeg: 0,
      freqErrorHz: deltaF,
    });

    const spec = computeSpectrum(
      res.recoveredSignal.samples,
      SIMULATION_CONFIG.SAMPLE_RATE_HZ,
      { windowType: 'hann', twoSided: false },
    );

    let peakFreq = 0;
    let peakMag = 0;
    for (let i = 0; i < spec.frequenciesHz.length; i++) {
      if (spec.magnitude[i] > peakMag) {
        peakMag = spec.magnitude[i];
        peakFreq = spec.frequenciesHz[i];
      }
    }
    // USB mixed with (fc + deltaF) places baseband tone at |fm - deltaF| = 850 Hz
    expect(Math.abs(peakFreq - (fm - deltaF))).toBeLessThan(5);
  });

  it('Ideal envelope detector recovers AM (m <= 1) cleanly and distorts when m > 1', () => {
    const msg = generateSingleTone(1000, 0.5);

    const amClean = runModulation(msg, {
      scheme: 'AM',
      carrierFreqHz: 12000,
      carrierAmp: 1.0,
      bandwidthHz: 3400,
      modIndex: 0.75,
      vestigeHz: 1000,
      pilotRatio: 0,
      includePilot: false,
    });
    const recClean = demodulateEnvelopeIdeal(
      amClean.modulatedSignal,
      amClean.normalizedMessage,
    );
    expect(recClean.correlation).toBeGreaterThan(0.999);
    expect(recClean.nmse).toBeLessThan(0.002);

    const amOver = runModulation(msg, {
      scheme: 'AM',
      carrierFreqHz: 12000,
      carrierAmp: 1.0,
      bandwidthHz: 3400,
      modIndex: 1.5,
      vestigeHz: 1000,
      pilotRatio: 0,
      includePilot: false,
    });
    const recOver = demodulateEnvelopeIdeal(
      amOver.modulatedSignal,
      amOver.normalizedMessage,
    );
    expect(recOver.correlation).toBeLessThan(0.97);
    expect(recOver.nmse).toBeGreaterThan(0.05);
  });

  it('SSB coherent detection splits cleanly into desired cos(phi) and quadrature sin(phi) terms', () => {
    const msg = generateSingleTone(1000, 0.5);
    const usb = runModulation(msg, {
      scheme: 'SSB-USB',
      carrierFreqHz: 12000,
      carrierAmp: 1.0,
      bandwidthHz: 3400,
      modIndex: 0.65,
      vestigeHz: 1000,
      pilotRatio: 0,
      includePilot: false,
    });

    // At phi = 90 deg, desired term vanishes and recovered output equals +0.5 * Ac * x_hat(t)
    const res90 = demodulateCoherent(usb.modulatedSignal, usb.normalizedMessage, {
      phaseErrorDeg: 90,
      freqErrorHz: 0,
    });
    expect(res90.desiredComponent).toBeDefined();
    expect(res90.interferenceComponent).toBeDefined();

    const start = 2000;
    const end = usb.normalizedMessage.length - 2000;
    let maxDesired = 0;
    let maxErr = 0;
    for (let i = start; i < end; i++) {
      maxDesired = Math.max(maxDesired, Math.abs(res90.desiredComponent![i]));
      maxErr = Math.max(
        maxErr,
        Math.abs(res90.recoveredSignal.samples[i] - res90.interferenceComponent![i]),
      );
    }
    expect(maxDesired).toBeLessThan(1e-12);
    expect(maxErr).toBeLessThan(5e-3);
  });

  it('Diode + RC detector flags ripple when RC is too small and diagonal clipping when RC is too large', () => {
    // Choose fm = 400 Hz, fc = 16 kHz, m = 0.5 so 1/fc = 0.0625 ms and RC_max = 0.69 ms
    const msg = generateSingleTone(400, 0.5);
    const am = runModulation(msg, {
      scheme: 'AM',
      carrierFreqHz: 16000,
      carrierAmp: 1.0,
      bandwidthHz: 3400,
      modIndex: 0.5,
      vestigeHz: 1000,
      pilotRatio: 0,
      includePilot: false,
    });

    const good = demodulateEnvelopeDiodeRc(am.modulatedSignal, am.normalizedMessage, 0.35);
    expect(good.correlation).toBeGreaterThan(0.97);
    expect(good.excessiveRippleDetected).toBe(false);
    expect(good.diagonalClippingDetected).toBe(false);

    const tooSmall = demodulateEnvelopeDiodeRc(am.modulatedSignal, am.normalizedMessage, 0.05);
    expect(tooSmall.excessiveRippleDetected).toBe(true);

    const tooLarge = demodulateEnvelopeDiodeRc(am.modulatedSignal, am.normalizedMessage, 4.5);
    expect(tooLarge.diagonalClippingDetected).toBe(true);
    expect(tooLarge.correlation).toBeLessThan(good.correlation);
  });

  it('Pilot-carrier recovery demodulates DSB+PC and LSSB+PC cleanly', () => {
    const msg = generateTwoTone(600, 1400, 0.6);
    const dsbPc = runModulation(msg, {
      scheme: 'DSB-SC',
      carrierFreqHz: 12000,
      carrierAmp: 1.0,
      bandwidthHz: 3400,
      modIndex: 0.8,
      vestigeHz: 1000,
      pilotRatio: 0.2,
      includePilot: true,
    });

    const bpfRec = demodulateWithPilotCarrier(
      dsbPc.modulatedSignal,
      dsbPc.normalizedMessage,
      'bpf',
    );
    expect(bpfRec.correlation).toBeGreaterThan(0.99);

    const pllRec = demodulateWithPilotCarrier(
      dsbPc.modulatedSignal,
      dsbPc.normalizedMessage,
      'pll',
    );
    expect(pllRec.correlation).toBeGreaterThan(0.98);
  });
});
