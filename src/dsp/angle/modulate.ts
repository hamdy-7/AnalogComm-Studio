import type { Signal } from '../types';

export interface AngleModInternalOutput {
  modulated: Signal;
  instantaneousFreqHz: Float64Array;
  phaseDeviationRad: Float64Array;
}

/**
 * Generates Frequency Modulation (FM) from a normalized message xn(t) with max|xn| <= 1.
 *
 * Equations (Frequency Modulation):
 *   u(t)  = Ac * cos(2*pi*fc*t + phi(t))
 *   phi(t) = 2*pi * kf * integral_0^t xn(tau) dtau,  where kf = delta_f (since max|xn| = 1)
 *   fi(t) = fc + delta_f * xn(t)
 */
export function modulateFM(
  normalizedMessage: Float64Array,
  sampleRate: number,
  carrierFreqHz: number,
  carrierAmp: number,
  freqDeviationHz: number,
): AngleModInternalOutput {
  const n = normalizedMessage.length;
  const out = new Float64Array(n);
  const instantaneousFreqHz = new Float64Array(n);
  const phaseDeviationRad = new Float64Array(n);

  const omegaC = (2 * Math.PI * carrierFreqHz) / sampleRate;
  const phaseStepScale = (2 * Math.PI * freqDeviationHz) / sampleRate;

  let integralPhase = 0;
  for (let i = 0; i < n; i++) {
    const xn = normalizedMessage[i];
    // Discrete cumulative integral: integral xn(tau) dtau ~= sum(xn) / fs
    integralPhase += phaseStepScale * xn;
    phaseDeviationRad[i] = integralPhase;
    instantaneousFreqHz[i] = carrierFreqHz + freqDeviationHz * xn;
    out[i] = carrierAmp * Math.cos(omegaC * i + integralPhase);
  }

  return {
    modulated: {
      samples: out,
      sampleRate,
      meta: {
        scheme: 'FM',
        carrierFreqHz,
        carrierAmp,
        label: 'FM',
      },
    },
    instantaneousFreqHz,
    phaseDeviationRad,
  };
}

/**
 * Generates Phase Modulation (PM) from a normalized message xn(t) with max|xn| <= 1.
 *
 * Equations (Phase Modulation):
 *   u(t)   = Ac * cos(2*pi*fc*t + phi(t))
 *   phi(t) = delta_phi * xn(t),  where delta_phi = kp * max|xn|
 *   fi(t)  = fc + (1 / (2*pi)) * d/dt phi(t)
 */
export function modulatePM(
  normalizedMessage: Float64Array,
  sampleRate: number,
  carrierFreqHz: number,
  carrierAmp: number,
  phaseDeviationRad: number,
): AngleModInternalOutput {
  const n = normalizedMessage.length;
  const out = new Float64Array(n);
  const instantaneousFreqHz = new Float64Array(n);
  const phaseDev = new Float64Array(n);

  const omegaC = (2 * Math.PI * carrierFreqHz) / sampleRate;

  for (let i = 0; i < n; i++) {
    const phi = phaseDeviationRad * normalizedMessage[i];
    phaseDev[i] = phi;
    out[i] = carrierAmp * Math.cos(omegaC * i + phi);
  }

  // Instantaneous frequency: fi(t) = fc + (1 / 2pi) * d/dt phi(t)
  const invTwoPi = 1 / (2 * Math.PI);
  for (let i = 0; i < n; i++) {
    let dPhiDt = 0;
    if (n > 1) {
      if (i === 0) {
        dPhiDt = (phaseDev[1] - phaseDev[0]) * sampleRate;
      } else if (i === n - 1) {
        dPhiDt = (phaseDev[n - 1] - phaseDev[n - 2]) * sampleRate;
      } else {
        dPhiDt = (phaseDev[i + 1] - phaseDev[i - 1]) * (0.5 * sampleRate);
      }
    }
    instantaneousFreqHz[i] = carrierFreqHz + invTwoPi * dPhiDt;
  }

  return {
    modulated: {
      samples: out,
      sampleRate,
      meta: {
        scheme: 'PM',
        carrierFreqHz,
        carrierAmp,
        label: 'PM',
      },
    },
    instantaneousFreqHz,
    phaseDeviationRad: phaseDev,
  };
}
