import { SIMULATION_CONFIG } from '../../config/simulationConfig';
import { computeAnalyticEnvelope, hilbertTransform } from '../hilbert';
import { computeAlignmentAndNmse } from '../metrics';
import type { AngleDemodParams, AngleDemodResult, AngleModResult } from '../types';

/**
 * Unwraps instantaneous phase theta_raw[n] = atan2(Im{z[n]}, Re{z[n]})
 * by removing 2*pi discontinuities relative to expected carrier step centerStepRad.
 */
function unwrapPhase(
  re: Float64Array,
  im: Float64Array,
  centerStepRad = 0,
): Float64Array {
  const n = re.length;
  const unwrapped = new Float64Array(n);
  if (n === 0) return unwrapped;

  let prevRaw = Math.atan2(im[0], re[0]);
  unwrapped[0] = prevRaw;

  for (let i = 1; i < n; i++) {
    const raw = Math.atan2(im[i], re[i]);
    let delta = raw - prevRaw - centerStepRad;
    if (delta > Math.PI) {
      delta -= 2 * Math.PI * Math.ceil((delta - Math.PI) / (2 * Math.PI));
    } else if (delta < -Math.PI) {
      delta += 2 * Math.PI * Math.ceil((-delta - Math.PI) / (2 * Math.PI));
    }
    unwrapped[i] = unwrapped[i - 1] + centerStepRad + delta;
    prevRaw = raw;
  }
  return unwrapped;
}

/**
 * Computes discrete time derivative d/dt x[n] using central differences in the interior
 * and forward/backward differences at the boundaries.
 */
function differentiate(samples: Float64Array, sampleRate: number): Float64Array {
  const n = samples.length;
  const deriv = new Float64Array(n);
  if (n <= 1) return deriv;

  deriv[0] = (samples[1] - samples[0]) * sampleRate;
  for (let i = 1; i < n - 1; i++) {
    deriv[i] = (samples[i + 1] - samples[i - 1]) * (0.5 * sampleRate);
  }
  deriv[n - 1] = (samples[n - 1] - samples[n - 2]) * sampleRate;
  return deriv;
}

/**
 * Demodulates FM or PM signals using either:
 * 1) 'discriminator-ideal':
 *    - Analytic signal z(t) = u(t) + j * H{u(t)}
 *    - Unwrapped phase theta(t) = unwrap(arg(z(t)))
 *    - FM:  fi(t) = (1 / 2pi) * d/dt theta(t),  x_rec(t) = (fi(t) - fc) / delta_f
 *    - PM:  phi_hat(t) = theta(t) - 2*pi*fc*t,  x_rec(t) = (phi_hat(t) - mean) / delta_phi
 * 2) 'slope-envelope' (FM-to-AM conversion):
 *    - Differentiate u(t): du/dt = -Ac * (wc + 2*pi*kf*xn(t)) * sin(wc*t + phi(t))
 *    - Envelope: |z_du(t)| = Ac * (wc + 2*pi*kf*xn(t))
 *    - Remove DC (Ac * wc) and scale by 1 / (2*pi*delta_f*Ac)
 */
export function demodulateAngle(
  modResult: AngleModResult,
  params: AngleDemodParams,
): AngleDemodResult {
  const { samples: modSamples, sampleRate, meta } = modResult.modulatedSignal;
  const n = modSamples.length;
  const recovered = new Float64Array(n);
  const eps = SIMULATION_CONFIG.METRICS.EPSILON;

  if (params.detector === 'discriminator-ideal') {
    const hilbert = hilbertTransform(modSamples);
    const omegaC = (2 * Math.PI * params.carrierFreqHz) / sampleRate;
    const theta = unwrapPhase(modSamples, hilbert, omegaC);

    if (params.scheme === 'FM') {
      // FM: x_rec(t) = ((1 / 2pi) * dtheta/dt - fc) / delta_f
      const dThetaDt = differentiate(theta, sampleRate);
      const invTwoPi = 1 / (2 * Math.PI);
      const denom = Math.abs(params.freqDeviationHz) > eps ? params.freqDeviationHz : 1;
      for (let i = 0; i < n; i++) {
        const fi = dThetaDt[i] * invTwoPi;
        recovered[i] = (fi - params.carrierFreqHz) / denom;
      }
    } else {
      // PM: x_rec(t) = (theta(t) - 2*pi*fc*t - DC) / delta_phi
      const omegaC = (2 * Math.PI * params.carrierFreqHz) / sampleRate;
      const denom = Math.abs(params.phaseDeviationRad) > eps ? params.phaseDeviationRad : 1;
      let mean = 0;
      for (let i = 0; i < n; i++) {
        const phiHat = theta[i] - omegaC * i;
        recovered[i] = phiHat;
        mean += phiHat;
      }
      mean /= Math.max(1, n);
      for (let i = 0; i < n; i++) {
        recovered[i] = (recovered[i] - mean) / denom;
      }
    }
  } else {
    // 'slope-envelope': FM-to-AM differentiation + ideal envelope detector
    if (params.scheme !== 'FM') {
      throw new Error('slope-envelope demodulator supports FM only');
    }
    const du = differentiate(modSamples, sampleRate);
    const { envelope } = computeAnalyticEnvelope(du);

    const trim = Math.min(
      SIMULATION_CONFIG.ANGLE.DEMOD_EDGE_TRIM_SAMPLES,
      Math.floor(n / 4),
    );
    const start = trim;
    const end = n - trim;
    let dcMean = 0;
    for (let i = start; i < end; i++) {
      dcMean += envelope[i];
    }
    dcMean /= Math.max(1, end - start);

    const carrierAmp = meta.carrierAmp ?? 1.0;
    const scaleDenom =
      Math.abs(params.freqDeviationHz) > eps
        ? 2 * Math.PI * params.freqDeviationHz * carrierAmp
        : 1;
    for (let i = 0; i < n; i++) {
      recovered[i] = (envelope[i] - dcMean) / scaleDenom;
    }
  }

  const trimSamples = Math.min(
    SIMULATION_CONFIG.ANGLE.DEMOD_EDGE_TRIM_SAMPLES,
    Math.floor(n / 4),
  );
  const { alignedRecovered, nmse, correlation } = computeAlignmentAndNmse(
    modResult.normalizedMessage,
    recovered,
    trimSamples,
  );

  return {
    recoveredSignal: {
      samples: recovered,
      sampleRate,
      meta: {
        scheme: params.scheme,
        carrierFreqHz: params.carrierFreqHz,
        label: `${params.scheme} (${params.detector})`,
      },
    },
    alignedRecovered,
    correlation,
    nmse,
  };
}
