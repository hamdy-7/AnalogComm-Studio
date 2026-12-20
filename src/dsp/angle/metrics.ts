import { SIMULATION_CONFIG } from '../../config/simulationConfig';
import { computeSpectrum } from '../fft';
import { meanSquarePower, measureOccupiedBandwidthHz } from '../metrics';
import type { AngleModMetrics, AngleModParams, BesselLine, SpectrumData } from '../types';
import { besselJ, harmonicsForPower } from './bessel';

/**
 * Finds peak magnitude near a target frequency in a spectrum using
 * 3-point parabolic interpolation to reduce bin-scalloping error.
 */
function peakMagnitudeNear(
  spectrum: SpectrumData,
  targetFreqHz: number,
  searchHalfWindowHz: number,
): number {
  const { frequenciesHz, magnitude } = spectrum;
  let bestIdx = -1;
  let best = 0;
  for (let i = 0; i < frequenciesHz.length; i++) {
    if (Math.abs(frequenciesHz[i] - targetFreqHz) <= searchHalfWindowHz) {
      if (magnitude[i] > best) {
        best = magnitude[i];
        bestIdx = i;
      }
    }
  }
  if (bestIdx > 0 && bestIdx < magnitude.length - 1) {
    const yL = magnitude[bestIdx - 1];
    const yC = magnitude[bestIdx];
    const yR = magnitude[bestIdx + 1];
    const denom = yL - 2 * yC + yR;
    if (denom < -1e-12) {
      const delta = (0.5 * (yL - yR)) / denom;
      return yC - 0.25 * (yL - yR) * delta;
    }
  }
  return best;
}

/**
 * Computes angle modulation metrics (Carson's rule, Bessel spectral lines,
 * 98% occupied bandwidth, constant-envelope power, and NBFM approximation NMSE).
 */
export function computeAngleModMetrics(args: {
  params: AngleModParams;
  modulatedSamples: Float64Array;
  phaseDeviationRad: Float64Array;
  sampleRate: number;
}): AngleModMetrics {
  const { params, modulatedSamples, phaseDeviationRad, sampleRate } = args;
  const {
    scheme,
    carrierFreqHz,
    carrierAmp,
    bandwidthHz,
    freqDeviationHz,
    phaseDeviationRad: pmPeakRad,
    isSingleTone,
    singleToneFreqHz,
  } = params;

  const isFM = scheme === 'FM';

  // Modulation index / deviation ratio:
  //   FM single tone: beta = delta_f / fm;  FM general: D = delta_f / W
  //   PM:             beta = delta_phi
  const deviationRatio = isFM ? freqDeviationHz / bandwidthHz : 0;
  const beta = isFM
    ? isSingleTone && singleToneFreqHz > 0
      ? freqDeviationHz / singleToneFreqHz
      : deviationRatio
    : pmPeakRad;

  const band: 'narrowband' | 'wideband' =
    beta < SIMULATION_CONFIG.ANGLE.NBFM_BETA_THRESHOLD ? 'narrowband' : 'wideband';

  // Carson's Bandwidth Rule:
  //   FM single tone: B_T = 2 * (beta + 1) * fm
  //   FM general:     B_T = 2 * (delta_f + W)
  //   PM single tone: B_T = 2 * (beta + 1) * fm  (beta = delta_phi)
  //   PM general:     B_T = 2 * (delta_phi + 1) * W
  const carsonBandwidthHz =
    isSingleTone && singleToneFreqHz > 0
      ? 2 * (beta + 1) * singleToneFreqHz
      : isFM
        ? 2 * (freqDeviationHz + bandwidthHz)
        : 2 * (pmPeakRad + 1) * bandwidthHz;

  const normalizedBandwidth = carsonBandwidthHz / bandwidthHz;
  const harmonicsFor99 = harmonicsForPower(
    beta,
    SIMULATION_CONFIG.ANGLE.HARMONICS_POWER_FRACTION,
  );

  // Constant envelope theoretical power: P_t = Ac^2 / 2
  const totalPower = meanSquarePower(modulatedSamples);
  const theoreticalPower = 0.5 * carrierAmp * carrierAmp;
  const spectrumFitsBelowZero = carrierFreqHz - 0.5 * carsonBandwidthHz >= 0;

  // Measured 98% occupied bandwidth via one-sided Hann-windowed power spectrum
  const oneSided = computeSpectrum(modulatedSamples, sampleRate, {
    windowType: 'hann',
    fftSize: SIMULATION_CONFIG.SPECTRUM_FFT_SIZE,
    twoSided: false,
  });
  const measuredBandwidthHz = measureOccupiedBandwidthHz(
    oneSided,
    SIMULATION_CONFIG.ANGLE.OCCUPIED_BW_POWER_FRACTION,
  );

  // Single-tone Bessel spectral lines for n = -6..6:
  //   Theoretical one-sided line amplitude at fc + n*fm: Ac * |J_n(beta)|
  let besselLines: BesselLine[] | undefined;
  if (isSingleTone && singleToneFreqHz > 0) {
    const maxN = SIMULATION_CONFIG.ANGLE.BESSEL_LINE_MAX_N;
    const searchWin = SIMULATION_CONFIG.ANGLE.SPECTRUM_PEAK_SEARCH_HZ;
    besselLines = [];
    for (let n = -maxN; n <= maxN; n++) {
      const freqHz = carrierFreqHz + n * singleToneFreqHz;
      const theoreticalAmp = carrierAmp * Math.abs(besselJ(n, beta));
      const measuredAmp =
        freqHz >= 0 ? peakMagnitudeNear(oneSided, freqHz, searchWin) : 0;
      besselLines.push({ n, freqHz, theoreticalAmp, measuredAmp });
    }
  }

  // Narrowband approximation NMSE:
  //   u_NBFM(t) = Ac * cos(wc*t) - Ac * phi(t) * sin(wc*t)
  //   u_PM_part(t) = u(t) - Ac * cos(wc*t)
  //   NMSE = sum((u(t) - u_NBFM(t))^2) / sum(u_PM_part(t)^2)
  const omegaC = (2 * Math.PI * carrierFreqHz) / sampleRate;
  let errSum = 0;
  let pmPartPowerSum = 0;
  for (let i = 0; i < modulatedSamples.length; i++) {
    const wcT = omegaC * i;
    const carrier = carrierAmp * Math.cos(wcT);
    const uNbfm = carrier - carrierAmp * phaseDeviationRad[i] * Math.sin(wcT);
    const diff = modulatedSamples[i] - uNbfm;
    const pmPart = modulatedSamples[i] - carrier;
    errSum += diff * diff;
    pmPartPowerSum += pmPart * pmPart;
  }
  const nbfmApproxNmse =
    pmPartPowerSum > SIMULATION_CONFIG.METRICS.EPSILON
      ? errSum / pmPartPowerSum
      : 0;

  return {
    beta,
    deviationRatio,
    band,
    carsonBandwidthHz,
    measuredBandwidthHz,
    normalizedBandwidth,
    harmonicsFor99,
    totalPower,
    theoreticalPower,
    spectrumFitsBelowZero,
    besselLines,
    nbfmApproxNmse,
  };
}
