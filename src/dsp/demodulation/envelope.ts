import { SIMULATION_CONFIG } from '../../config/simulationConfig';
import { computeSpectrum } from '../fft';
import { computeAnalyticEnvelope } from '../hilbert';
import { computeAlignmentAndNmse } from '../metrics';
import type { DemodulationResult, Signal } from '../types';

/**
 * (a) Ideal Envelope Detector using the magnitude of the analytic signal.
 *
 * Equation (Ideal Analytic Envelope Detector):
 *   y(t) = |u(t) + j * u_hat(t)| = sqrt(u(t)^2 + u_hat(t)^2)
 *   y_ac(t) = y(t) - E[y(t)]
 *
 * For AM with m <= 1: y(t) = Ac * [1 + m * xn(t)] -> exact recovery after DC removal.
 * For AM with m > 1:  y(t) = Ac * |1 + m * xn(t)| -> envelope-inversion distortion.
 * For DSB-SC:         y(t) = Ac * |x(t)|          -> full-wave rectification distortion.
 */
export function demodulateEnvelopeIdeal(
  modulated: Signal,
  originalMessage: Float64Array,
): DemodulationResult {
  const { samples, sampleRate } = modulated;
  const { envelope } = computeAnalyticEnvelope(samples);

  // Subtract DC carrier offset (Ac)
  let mean = 0;
  for (let i = 0; i < envelope.length; i++) mean += envelope[i];
  mean /= Math.max(1, envelope.length);

  const acSamples = new Float64Array(envelope.length);
  for (let i = 0; i < envelope.length; i++) {
    acSamples[i] = envelope[i] - mean;
  }

  const trim = Math.min(256, Math.floor(samples.length * 0.01));
  const { alignedRecovered, nmse, correlation } = computeAlignmentAndNmse(
    originalMessage,
    acSamples,
    trim,
  );

  return {
    recoveredSignal: {
      samples: acSamples,
      sampleRate,
      meta: {
        bandwidthHz: modulated.meta.bandwidthHz,
        label: 'Ideal Envelope |z(t)|',
      },
    },
    alignedRecovered,
    correlation,
    nmse,
  };
}

/**
 * (b) Realistic Diode + RC Peak Envelope Detector.
 *
 * Equation (Discrete-Time Diode + RC Discharge Model, Ts = 1 / fs):
 *   If u[n] > vc[n-1] + Vd:   vc[n] = u[n] - Vd        (diode forward-biased, C charges)
 *   Else:                     vc[n] = vc[n-1] * exp(-Ts / (R*C))   (diode reverse-biased, RC decay)
 *
 * Design trade-off (Textbook RC Rule):
 *   1 / fc  <<  R*C  <<  1 / W
 *   - RC too small (close to 1/fc): excessive high-frequency carrier ripple
 *   - RC too large (close to or > 1/W): diagonal clipping when RC cannot follow steepest envelope fall
 */
export function demodulateEnvelopeDiodeRc(
  modulated: Signal,
  originalMessage: Float64Array,
  rcTimeConstantMs: number,
  diodeDropV: number = SIMULATION_CONFIG.DIODE_RC.DEFAULT_DIODE_DROP_V,
): DemodulationResult {
  const { samples, sampleRate, meta } = modulated;
  const n = samples.length;
  const vc = new Float64Array(n);
  const rcSec = Math.max(1e-6, rcTimeConstantMs * 1e-3);
  const ts = 1.0 / sampleRate;
  const decay = Math.exp(-ts / rcSec);

  let capV = Math.max(0, samples[0] - diodeDropV);
  vc[0] = capV;
  let chargingSamples = 0;

  for (let i = 1; i < n; i++) {
    const u = samples[i];
    if (u > capV + diodeDropV) {
      capV = u - diodeDropV;
      chargingSamples++;
    } else {
      capV *= decay;
    }
    vc[i] = capV;
  }

  // Remove DC bias (carrier steady-state level) without an LPF so carrier ripple remains observable
  const settleSkip = Math.min(Math.floor(0.05 * sampleRate), Math.floor(n * 0.1));
  let mean = 0;
  const count = Math.max(1, n - settleSkip);
  for (let i = settleSkip; i < n; i++) mean += vc[i];
  mean /= count;

  const acSamples = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    acSamples[i] = vc[i] - mean;
  }

  // Measure high-frequency carrier ripple above message bandwidth W
  const wHz = meta.bandwidthHz ?? SIMULATION_CONFIG.MESSAGE_BW.DEFAULT_HZ;
  const spec = computeSpectrum(acSamples, sampleRate, {
    windowType: 'hann',
    twoSided: false,
  });
  let inBandPower = 0;
  let outBandPower = 0;
  for (let k = 0; k < spec.frequenciesHz.length; k++) {
    const f = spec.frequenciesHz[k];
    if (f > 10 && f <= wHz * 1.1) {
      inBandPower += spec.power[k];
    } else if (f > wHz * 1.5) {
      outBandPower += spec.power[k];
    }
  }
  const rippleRatio = outBandPower / Math.max(inBandPower + outBandPower, 1e-12);
  const excessiveRippleDetected = rippleRatio > 0.08;

  // Detect diagonal clipping:
  // In clean peak tracking, the diode conducts briefly near every carrier crest.
  // When RC is too large, vc cannot decay as fast as the envelope falls, so the diode
  // skips carrier crests (low chargeDuty) and vc lags far above the negative slope.
  const fc = meta.carrierFreqHz ?? SIMULATION_CONFIG.CARRIER_FREQ.DEFAULT_HZ;
  const chargeDuty = chargingSamples / Math.max(1, n);
  const diagonalClippingDetected =
    rcSec > 2.5 / fc && chargeDuty < 0.055;

  const trim = Math.max(settleSkip, Math.min(256, Math.floor(n * 0.01)));
  const { alignedRecovered, nmse, correlation } = computeAlignmentAndNmse(
    originalMessage,
    acSamples,
    trim,
  );

  return {
    recoveredSignal: {
      samples: acSamples,
      sampleRate,
      meta: {
        bandwidthHz: wHz,
        label: `Diode + RC (RC=${rcTimeConstantMs.toFixed(2)} ms)`,
      },
    },
    alignedRecovered,
    diagonalClippingDetected,
    excessiveRippleDetected,
    correlation,
    nmse,
  };
}
