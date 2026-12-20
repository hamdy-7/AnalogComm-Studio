import { SIMULATION_CONFIG } from '../../config/simulationConfig';
import { computeSpectrum } from '../fft';
import { applyLinearPhaseFIR, designLowpassFIR } from '../filters';
import { measureOccupiedBandwidthHz, pearsonCorrelation } from '../metrics';
import type { QamParams, QamResult, Signal } from '../types';

/**
 * Quadrature Amplitude Modulation (QAM / QCM) Transmitter & Coherent Receiver.
 *
 * Transmitter:
 *   x_c(t) = A_c * [ x1(t) * cos(2*pi*f_c*t) + x2(t) * sin(2*pi*f_c*t) ]
 *
 * Receiver (local oscillators with phase error phi):
 *   I-branch: v1(t) = 2 * x_c(t) * cos(2*pi*f_c*t + phi)
 *     = A_c * [ 2*x1*cos(w_c*t)*cos(w_c*t + phi) + 2*x2*sin(w_c*t)*cos(w_c*t + phi) ]
 *     = A_c * [ x1*(cos(-phi) + cos(2*w_c*t + phi)) + x2*(sin(-phi) + sin(2*w_c*t + phi)) ]
 *     --[LPF W, / A_c]--> y1(t) = x1(t)*cos(phi) - x2(t)*sin(phi)
 *
 *   Q-branch: v2(t) = 2 * x_c(t) * sin(2*pi*f_c*t + phi)
 *     = A_c * [ 2*x1*cos(w_c*t)*sin(w_c*t + phi) + 2*x2*sin(w_c*t)*sin(w_c*t + phi) ]
 *     = A_c * [ x1*(sin(phi) + sin(2*w_c*t + phi)) + x2*(cos(phi) - cos(2*w_c*t + phi)) ]
 *     --[LPF W, / A_c]--> y2(t) = x1(t)*sin(phi) + x2(t)*cos(phi)
 */
export function runQam(
  x1: Float64Array,
  x2: Float64Array,
  params: QamParams,
  sampleRate: number = SIMULATION_CONFIG.SAMPLE_RATE_HZ,
): QamResult {
  const n = Math.min(x1.length, x2.length);
  const { carrierFreqHz, carrierAmp, bandwidthHz, phaseErrorRad } = params;
  const omegaC = (2 * Math.PI * carrierFreqHz) / sampleRate;

  const compSamples = new Float64Array(n);
  const mixed1 = new Float64Array(n);
  const mixed2 = new Float64Array(n);

  for (let i = 0; i < n; i++) {
    const theta = omegaC * i;
    const xc = carrierAmp * (x1[i] * Math.cos(theta) + x2[i] * Math.sin(theta));
    compSamples[i] = xc;

    const loAngle = theta + phaseErrorRad;
    mixed1[i] = 2.0 * xc * Math.cos(loAngle);
    mixed2[i] = 2.0 * xc * Math.sin(loAngle);
  }

  const lpfKernel = designLowpassFIR(
    bandwidthHz,
    sampleRate,
    SIMULATION_CONFIG.QAM_LAB.LPF_TAPS,
  );
  const lpf1 = applyLinearPhaseFIR(mixed1, lpfKernel);
  const lpf2 = applyLinearPhaseFIR(mixed2, lpfKernel);

  const invAc = carrierAmp > 0 ? 1.0 / carrierAmp : 0;
  const recovered1 = new Float64Array(n);
  const recovered2 = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    recovered1[i] = lpf1[i] * invAc;
    recovered2[i] = lpf2[i] * invAc;
  }

  const trim = Math.min(
    SIMULATION_CONFIG.QAM_LAB.EDGE_TRIM_SAMPLES,
    Math.floor(n * 0.05),
  );
  const start = trim;
  const end = n - trim;

  const corr11 = pearsonCorrelation(x1.subarray(start, end), recovered1.subarray(start, end));
  const corr12 = pearsonCorrelation(x2.subarray(start, end), recovered1.subarray(start, end));
  const corr21 = pearsonCorrelation(x1.subarray(start, end), recovered2.subarray(start, end));
  const corr22 = pearsonCorrelation(x2.subarray(start, end), recovered2.subarray(start, end));

  const composite: Signal = {
    samples: compSamples,
    sampleRate,
    meta: {
      carrierFreqHz,
      carrierAmp,
      bandwidthHz,
      label: 'QAM Composite',
    },
  };

  const oneSided = computeSpectrum(compSamples, sampleRate, {
    twoSided: false,
    windowType: 'hann',
  });
  const measuredBandwidthHz = measureOccupiedBandwidthHz(oneSided);

  return {
    composite,
    recovered1,
    recovered2,
    corr11,
    corr12,
    corr21,
    corr22,
    measuredBandwidthHz,
  };
}
