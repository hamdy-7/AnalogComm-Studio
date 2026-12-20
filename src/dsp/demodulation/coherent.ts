import { SIMULATION_CONFIG } from '../../config/simulationConfig';
import { applyLinearPhaseFIR, designLowpassFIR } from '../filters';
import { hilbertTransform } from '../hilbert';
import { computeAlignmentAndNmse } from '../metrics';
import type { DemodulationResult, PhaseCurvePoint, Signal } from '../types';

/**
 * Synchronous (Coherent) Product Detector.
 *
 * Equations (Coherent Product Detection + LPF of bandwidth W):
 *   LO:  c_LO(t) = cos(2*pi*(fc + delta_f)*t + phi)
 *   Mix: v(t)    = u(t) * c_LO(t)
 *   LPF: y(t)    = LPF_W{ v(t) }
 *
 *   - DSB-SC: y(t) = (1/2) * Ac * x(t) * cos(phi)       (for delta_f = 0)
 *   - SSB-USB: y(t) = (1/2)*Ac*x(t)*cos(phi) + (1/2)*Ac*x_hat(t)*sin(phi)
 *   - SSB-LSB: y(t) = (1/2)*Ac*x(t)*cos(phi) - (1/2)*Ac*x_hat(t)*sin(phi)
 *   - Frequency error delta_f > 0 shifts phase dynamically: phi(t) = phi + 2*pi*delta_f*t,
 *     producing audible beating and shifting output tones by +/- delta_f.
 */
export function demodulateCoherent(
  modulated: Signal,
  originalMessage: Float64Array,
  options: {
    phaseErrorDeg: number;
    freqErrorHz: number;
    customLoSignal?: Float64Array;
    computePhaseSweep?: boolean;
  },
): DemodulationResult {
  const { samples, sampleRate, meta } = modulated;
  const n = samples.length;
  const fc = meta.carrierFreqHz ?? SIMULATION_CONFIG.CARRIER_FREQ.DEFAULT_HZ;
  const ac = meta.carrierAmp ?? SIMULATION_CONFIG.CARRIER_AMP.DEFAULT_V;
  const wHz = meta.bandwidthHz ?? SIMULATION_CONFIG.MESSAGE_BW.DEFAULT_HZ;
  const phiRad = (options.phaseErrorDeg * Math.PI) / 180.0;
  const deltaF = options.freqErrorHz;

  const mixed = new Float64Array(n);
  if (options.customLoSignal) {
    const lo = options.customLoSignal;
    for (let i = 0; i < n; i++) {
      mixed[i] = samples[i] * lo[i];
    }
  } else {
    const omegaLo = (2 * Math.PI * (fc + deltaF)) / sampleRate;
    for (let i = 0; i < n; i++) {
      mixed[i] = samples[i] * Math.cos(omegaLo * i + phiRad);
    }
  }

  const lpfKernel = designLowpassFIR(
    wHz,
    sampleRate,
    SIMULATION_CONFIG.FILTERS.DEMOD_LPF_TAPS,
  );
  const lpfOut = applyLinearPhaseFIR(mixed, lpfKernel);

  // Remove residual DC carrier term (present in AM or +PC signals: (1/2)*Ac*cos(phi))
  const scheme = meta.scheme;
  const hasDcCarrier = scheme === 'AM' || (meta.pilotRatio ?? 0) > 0;
  const recovered = new Float64Array(n);
  if (hasDcCarrier) {
    let mean = 0;
    for (let i = 0; i < n; i++) mean += lpfOut[i];
    mean /= Math.max(1, n);
    for (let i = 0; i < n; i++) recovered[i] = lpfOut[i] - mean;
  } else {
    recovered.set(lpfOut);
  }

  // Analytical decomposition of desired vs quadrature interference components
  let desiredComponent: Float64Array | undefined;
  let interferenceComponent: Float64Array | undefined;

  if (!options.customLoSignal) {
    const xHat =
      scheme === 'SSB-USB' || scheme === 'SSB-LSB'
        ? hilbertTransform(originalMessage)
        : undefined;
    const scaleFactor =
      scheme === 'AM'
        ? 0.5 * ac * (meta.modIndex ?? SIMULATION_CONFIG.MOD_INDEX.DEFAULT)
        : 0.5 * ac;
    const quadSign = scheme === 'SSB-LSB' ? -1.0 : 1.0;
    const omegaDelta = (2 * Math.PI * deltaF) / sampleRate;

    desiredComponent = new Float64Array(n);
    if (xHat) interferenceComponent = new Float64Array(n);

    for (let i = 0; i < n; i++) {
      const instPhi = phiRad + omegaDelta * i;
      desiredComponent[i] = scaleFactor * originalMessage[i] * Math.cos(instPhi);
      if (xHat && interferenceComponent) {
        interferenceComponent[i] =
          quadSign * scaleFactor * xHat[i] * Math.sin(instPhi);
      }
    }
  }

  // Correlation & NMSE: preserve sign polarity so 180 deg phase inversion shows negative correlation / high NMSE
  const trim = Math.min(256, Math.floor(n * 0.01));
  const { alignedRecovered, nmse, correlation } = computeAlignmentAndNmse(
    originalMessage,
    recovered,
    trim,
  );

  // Compute true theoretical vs measured cos(phi) amplitude sweep (for DSB-SC / Coherent study)
  let phaseCurve: PhaseCurvePoint[] | undefined;
  if (options.computePhaseSweep) {
    phaseCurve = computeCoherentPhaseCurve(
      samples,
      originalMessage,
      sampleRate,
      fc,
      ac,
      lpfKernel,
      scheme === 'AM' ? (meta.modIndex ?? 1) : 1,
    );
  }

  return {
    recoveredSignal: {
      samples: recovered,
      sampleRate,
      meta: {
        bandwidthHz: wHz,
        label: options.customLoSignal ? 'Pilot-Recovered Coherent' : 'Coherent Detector',
      },
    },
    alignedRecovered,
    desiredComponent,
    interferenceComponent,
    correlation,
    nmse,
    phaseCurve,
  };
}

/**
 * Evaluates measured coherent detector output amplitude across phi in [0, 180] deg
 * against the theoretical textbook (1/2) * Ac * cos(phi) curve.
 *
 * Uses signed projection onto unit-power originalMessage so 0..90 deg is positive,
 * 90 deg is zero, and 90..180 deg inverts cleanly.
 */
function computeCoherentPhaseCurve(
  modulated: Float64Array,
  originalMessage: Float64Array,
  sampleRate: number,
  fc: number,
  ac: number,
  lpfKernel: Float64Array,
  gainMultiplier: number,
): PhaseCurvePoint[] {
  // Use a fast 16384-sample interior slice for rapid (<10ms) sweep evaluation
  const sliceLen = Math.min(modulated.length, 16_384);
  const offset = Math.floor((modulated.length - sliceLen) / 2);
  const modSlice = modulated.subarray(offset, offset + sliceLen);
  const msgSlice = originalMessage.subarray(offset, offset + sliceLen);

  let msgPower = 0;
  for (let i = 0; i < sliceLen; i++) msgPower += msgSlice[i] * msgSlice[i];
  msgPower /= Math.max(1, sliceLen);

  const omegaC = (2 * Math.PI * fc) / sampleRate;
  const nPts = SIMULATION_CONFIG.PHASE_ERROR.SWEEP_POINTS;
  const points: PhaseCurvePoint[] = [];

  for (let p = 0; p < nPts; p++) {
    const phiDeg = (180 * p) / (nPts - 1);
    const phiRad = (phiDeg * Math.PI) / 180;
    const mixed = new Float64Array(sliceLen);
    for (let i = 0; i < sliceLen; i++) {
      mixed[i] = modSlice[i] * Math.cos(omegaC * (offset + i) + phiRad);
    }
    const y = applyLinearPhaseFIR(mixed, lpfKernel);

    // Project onto msgSlice (ignoring small edge transients)
    const edge = 256;
    let dot = 0;
    let normMsg = 0;
    for (let i = edge; i < sliceLen - edge; i++) {
      dot += y[i] * msgSlice[i];
      normMsg += msgSlice[i] * msgSlice[i];
    }
    const measuredSignedRatio = normMsg > 1e-12 ? dot / normMsg : 0;
    const theoreticalAmp = 0.5 * ac * gainMultiplier * Math.cos(phiRad);

    points.push({
      phiDeg,
      measuredAmp: measuredSignedRatio,
      theoreticalAmp,
    });
  }

  return points;
}
