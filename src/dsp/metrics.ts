import { SIMULATION_CONFIG } from '../config/simulationConfig';
import { computeSpectrum } from './fft';
import { evaluateVsbTransfer } from './modulation/vsb';
import type {
  ModulationMetrics,
  Phase1ModulationScheme,
  SpectralLineMarker,
  SpectrumData,
} from './types';

/**
 * Mean-square average power of a real discrete-time signal:
 *   Px = (1 / N) * sum_{n=0}^{N-1} x[n]^2
 */
export function meanSquarePower(samples: Float64Array): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    sum += samples[i] * samples[i];
  }
  return sum / samples.length;
}

/**
 * Peak absolute amplitude max_n |x[n]|.
 */
export function peakAmplitude(samples: Float64Array): number {
  let maxVal = 0;
  for (let i = 0; i < samples.length; i++) {
    const abs = Math.abs(samples[i]);
    if (abs > maxVal) maxVal = abs;
  }
  return maxVal;
}

/**
 * Pearson correlation coefficient between original x and recovered y:
 *   rho = sum((x - mu_x)(y - mu_y)) / sqrt(sum((x - mu_x)^2) * sum((y - mu_y)^2))
 */
export function pearsonCorrelation(x: Float64Array, y: Float64Array): number {
  const n = Math.min(x.length, y.length);
  if (n === 0) return 0;

  let meanX = 0;
  let meanY = 0;
  for (let i = 0; i < n; i++) {
    meanX += x[i];
    meanY += y[i];
  }
  meanX /= n;
  meanY /= n;

  let num = 0;
  let denX = 0;
  let denY = 0;
  for (let i = 0; i < n; i++) {
    const dx = x[i] - meanX;
    const dy = y[i] - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }

  const denom = Math.sqrt(denX * denY);
  if (denom <= SIMULATION_CONFIG.METRICS.EPSILON) return 0;
  return Math.max(-1, Math.min(1, num / denom));
}

/**
 * Gain-and-DC-normalized alignment of recovered signal to original message,
 * plus Normalized Mean Squared Error:
 *   NMSE = sum((x[n] - y_aligned[n])^2) / sum(x[n]^2)
 *
 * Uses optimal least-squares linear fit y_aligned = a * y + b when non-zero
 * or direct amplitude comparison after DC removal & RMS matching so phase/polarity
 * inversions (e.g. phi = 180 deg) still reflect true distortion!
 * Specifically: we remove DC from both, scale by optimal positive gain (when rho >= 0)
 * or keep raw gain-matched sign so inverted/quadrature signals show high NMSE.
 */
export function computeAlignmentAndNmse(
  original: Float64Array,
  recovered: Float64Array,
  trimEdgeSamples = 0,
): { alignedRecovered: Float64Array; nmse: number; correlation: number } {
  const n = Math.min(original.length, recovered.length);
  if (n <= 2 * trimEdgeSamples) {
    return { alignedRecovered: new Float64Array(recovered), nmse: 1, correlation: 0 };
  }

  const start = trimEdgeSamples;
  const end = n - trimEdgeSamples;
  const count = end - start;

  let meanOrig = 0;
  let meanRec = 0;
  for (let i = start; i < end; i++) {
    meanOrig += original[i];
    meanRec += recovered[i];
  }
  meanOrig /= count;
  meanRec /= count;

  let powerOrig = 0;
  let powerRec = 0;
  for (let i = start; i < end; i++) {
    const xo = original[i] - meanOrig;
    const xr = recovered[i] - meanRec;
    powerOrig += xo * xo;
    powerRec += xr * xr;
  }

  const rmsOrig = Math.sqrt(powerOrig / count);
  const rmsRec = Math.sqrt(powerRec / count);
  // Prevent magnifying boundary transients when the steady-state signal vanishes (e.g., DSB-SC at phi = 90 deg)
  const scale =
    rmsRec > Math.max(SIMULATION_CONFIG.METRICS.EPSILON, rmsOrig * 0.005)
      ? Math.min(8.0, rmsOrig / rmsRec)
      : 1.0;

  const alignedRecovered = new Float64Array(n);
  let mseNum = 0;
  for (let i = 0; i < n; i++) {
    const val = (recovered[i] - meanRec) * scale + meanOrig;
    alignedRecovered[i] = val;
    if (i >= start && i < end) {
      const err = original[i] - val;
      mseNum += err * err;
    }
  }

  const corr = pearsonCorrelation(
    original.subarray(start, end),
    alignedRecovered.subarray(start, end),
  );
  const nmse =
    powerOrig > SIMULATION_CONFIG.METRICS.EPSILON ? mseNum / powerOrig : 1;

  return { alignedRecovered, nmse, correlation: corr };
}

/**
 * Measures occupied bandwidth (Hz) containing `fraction` (e.g., 99%) of modulated signal power
 * around the carrier fc, using the one-sided power spectrum.
 *
 * For AM / DSB-SC: spans [fc - W, fc + W] -> occupied BW ~ 2W.
 * For SSB-USB: spans [fc, fc + W] -> occupied BW ~ W.
 * For SSB-LSB: spans [fc - W, fc] -> occupied BW ~ W.
 */
export function measureOccupiedBandwidthHz(
  oneSidedSpectrum: SpectrumData,
  powerFraction: number = SIMULATION_CONFIG.METRICS.OCCUPIED_BW_POWER_FRACTION,
): number {
  const { frequenciesHz, power } = oneSidedSpectrum;
  let totalPower = 0;
  for (let i = 0; i < power.length; i++) {
    totalPower += power[i];
  }
  if (totalPower <= SIMULATION_CONFIG.METRICS.EPSILON) return 0;

  const edgeTail = (1.0 - powerFraction) * 0.5 * totalPower;
  let cum = 0;
  let fLow = frequenciesHz[0];
  let fHigh = frequenciesHz[frequenciesHz.length - 1];

  for (let i = 0; i < power.length; i++) {
    cum += power[i];
    if (cum >= edgeTail) {
      fLow = frequenciesHz[i];
      break;
    }
  }

  cum = 0;
  for (let i = power.length - 1; i >= 0; i--) {
    cum += power[i];
    if (cum >= edgeTail) {
      fHigh = frequenciesHz[i];
      break;
    }
  }

  return Math.max(0, fHigh - fLow);
}

/**
 * Integrates power within +/- halfWindowHz around a target frequency in a one-sided spectrum.
 */
function integrateSpectralPowerAround(
  oneSided: SpectrumData,
  targetFreqHz: number,
  halfWindowHz: number,
): number {
  const { frequenciesHz, power } = oneSided;
  let p = 0;
  for (let i = 0; i < frequenciesHz.length; i++) {
    if (Math.abs(frequenciesHz[i] - targetFreqHz) <= halfWindowHz) {
      p += power[i];
    }
  }
  return p;
}

/**
 * Measures the amplitude of a spectral line near a target frequency in a two-sided spectrum
 * by integrating main-lobe power around the local peak (Parseval's theorem),
 * avoiding Hann-window parabolic interpolation bias on long signals.
 *
 * Equation:
 *   A_line = sqrt( sum_{|f - f_peak| <= halfLobeHz} P(f) )
 */
function peakMagnitudeNear(
  twoSided: SpectrumData,
  targetFreqHz: number,
  searchHalfWindowHz: number,
  signalLength: number,
  sampleRate: number,
): number {
  const { frequenciesHz, magnitude, power } = twoSided;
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
  if (bestIdx < 0) return 0;

  // Integrate across the Hann main lobe (~2.5 * fs / N Hz half-width)
  const halfLobeHz = Math.min(searchHalfWindowHz * 0.5, (2.5 * sampleRate) / Math.max(1, signalLength));
  const peakFreq = frequenciesHz[bestIdx];
  let pSum = 0;
  for (let i = 0; i < frequenciesHz.length; i++) {
    if (Math.abs(frequenciesHz[i] - peakFreq) <= halfLobeHz) {
      pSum += power[i];
    }
  }
  return Math.sqrt(Math.max(0, pSum));
}

/**
 * Finds the frequency (Hz) of the spectral peak near a target frequency,
 * using 3-point parabolic interpolation to eliminate bin-scalloping error.
 */
function peakFrequencyNear(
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
  if (bestIdx < 0) return targetFreqHz;
  if (bestIdx > 0 && bestIdx < magnitude.length - 1) {
    const yL = magnitude[bestIdx - 1];
    const yC = magnitude[bestIdx];
    const yR = magnitude[bestIdx + 1];
    const denom = yL - 2 * yC + yR;
    if (denom < -1e-12) {
      const delta = (0.5 * (yL - yR)) / denom;
      const df = frequenciesHz[bestIdx + 1] - frequenciesHz[bestIdx];
      return frequenciesHz[bestIdx] + delta * df;
    }
  }
  return frequenciesHz[bestIdx];
}

/**
 * Computes comprehensive modulation metrics comparing measured spectra & power
 * against textbook equations.
 */
export function computeModulationMetrics(params: {
  scheme: Phase1ModulationScheme;
  normalizedMessage: Float64Array;
  modulatedSamples: Float64Array;
  sampleRate: number;
  carrierFreqHz: number;
  carrierAmp: number;
  bandwidthHz: number;
  modIndex: number;
  vestigeHz: number;
  includePilot: boolean;
  pilotRatio: number;
  vsbMaxDistortion?: number;
  isSingleTone?: boolean;
  singleToneFreqHz?: number;
}): ModulationMetrics {
  const {
    scheme,
    normalizedMessage,
    modulatedSamples,
    sampleRate,
    carrierFreqHz,
    carrierAmp,
    bandwidthHz,
    modIndex,
    vestigeHz,
    includePilot,
    pilotRatio,
    vsbMaxDistortion,
    isSingleTone,
    singleToneFreqHz,
  } = params;

  const messagePower = meanSquarePower(normalizedMessage);
  const totalPower = meanSquarePower(modulatedSamples);

  const oneSided = computeSpectrum(modulatedSamples, sampleRate, {
    windowType: 'hann',
    twoSided: false,
  });
  const carrierWinHz = SIMULATION_CONFIG.METRICS.CARRIER_BIN_INTEGRATION_HZ;
  const measuredCarrierPower =
    scheme === 'AM' || includePilot
      ? integrateSpectralPowerAround(oneSided, carrierFreqHz, carrierWinHz)
      : 0;
  const carrierPower = Math.min(totalPower, measuredCarrierPower);
  const sidebandPower = Math.max(0, totalPower - carrierPower);

  const measuredEfficiency =
    totalPower > SIMULATION_CONFIG.METRICS.EPSILON
      ? sidebandPower / totalPower
      : 0;

  let theoreticalEfficiency = 1.0;
  if (scheme === 'AM') {
    // Equation (AM Power Efficiency): eta = (m^2 * Pxn) / (1 + m^2 * Pxn)
    const m2px = modIndex * modIndex * messagePower;
    theoreticalEfficiency = m2px / (1.0 + m2px);
  } else if (includePilot && pilotRatio > 0) {
    // Pilot carrier power Ap^2 / 2 vs total
    const pilotP = 0.5 * (pilotRatio * carrierAmp) ** 2;
    theoreticalEfficiency = Math.max(0, (totalPower - pilotP) / Math.max(totalPower, 1e-12));
  }

  const hasSingleTone = Boolean(isSingleTone && singleToneFreqHz && singleToneFreqHz > 0);
  const effectiveBwHz = hasSingleTone ? singleToneFreqHz! : bandwidthHz;

  // Equation (Occupied Bandwidth):
  //   AM / DSB-SC: 2*fm (single-tone) or 2*W
  //   SSB:         fm   (single-tone) or W
  //   VSB:         fm + (fm < fa ? fa : 0) (single-tone) or W + fa
  let theoreticalBandwidthHz = 2 * effectiveBwHz;
  if (scheme === 'SSB-USB' || scheme === 'SSB-LSB') {
    theoreticalBandwidthHz = effectiveBwHz;
  } else if (scheme === 'VSB') {
    theoreticalBandwidthHz = hasSingleTone
      ? singleToneFreqHz! + (singleToneFreqHz! < vestigeHz ? vestigeHz : 0)
      : bandwidthHz + Math.min(vestigeHz, bandwidthHz);
  }

  let measuredBandwidthHz = measureOccupiedBandwidthHz(oneSided);
  if (hasSingleTone && (scheme === 'SSB-USB' || scheme === 'SSB-LSB')) {
    // For single-tone SSB, measure the span |f_line - fc| from carrier to the sideband line
    const targetFreq =
      scheme === 'SSB-USB'
        ? carrierFreqHz + singleToneFreqHz!
        : carrierFreqHz - singleToneFreqHz!;
    const peakFreq = peakFrequencyNear(
      oneSided,
      targetFreq,
      Math.min(60, singleToneFreqHz! * 0.5),
    );
    measuredBandwidthHz = Math.abs(peakFreq - carrierFreqHz);
  } else if (hasSingleTone && scheme === 'VSB') {
    // For single-tone VSB, measure span between extreme spectral lines above -40 dB re peak
    const searchWin = Math.min(60, singleToneFreqHz! * 0.45);
    const candidates = [
      carrierFreqHz - singleToneFreqHz!,
      carrierFreqHz,
      carrierFreqHz + singleToneFreqHz!,
    ];
    const linePeaks = candidates.map((fTarget) => {
      const fPeak = peakFrequencyNear(oneSided, fTarget, searchWin);
      let amp = 0;
      for (let i = 0; i < oneSided.frequenciesHz.length; i++) {
        if (Math.abs(oneSided.frequenciesHz[i] - fTarget) <= searchWin) {
          if (oneSided.magnitude[i] > amp) amp = oneSided.magnitude[i];
        }
      }
      return { freqHz: fPeak, amp };
    });
    const maxLineAmp = Math.max(...linePeaks.map((p) => p.amp));
    const thresholdAmp = maxLineAmp * 0.01; // -40 dB re peak
    const activeLines = linePeaks.filter((p) => p.amp >= thresholdAmp);
    if (activeLines.length >= 2) {
      measuredBandwidthHz =
        activeLines[activeLines.length - 1].freqHz - activeLines[0].freqHz;
    } else if (activeLines.length === 1) {
      measuredBandwidthHz = Math.abs(activeLines[0].freqHz - carrierFreqHz);
    }
  }

  let singleToneMarkers: SpectralLineMarker[] | undefined;
  if (isSingleTone && singleToneFreqHz && singleToneFreqHz > 0) {
    const twoSided = computeSpectrum(modulatedSamples, sampleRate, {
      windowType: 'hann',
      fftSize: SIMULATION_CONFIG.SPECTRUM_FFT_SIZE,
      twoSided: true,
    });
    const searchWin = 60;
    const fcAmp = peakMagnitudeNear(twoSided, carrierFreqHz, searchWin, modulatedSamples.length, sampleRate);
    const usbAmp = peakMagnitudeNear(twoSided, carrierFreqHz + singleToneFreqHz, searchWin, modulatedSamples.length, sampleRate);
    const lsbAmp = peakMagnitudeNear(twoSided, carrierFreqHz - singleToneFreqHz, searchWin, modulatedSamples.length, sampleRate);

    if (scheme === 'AM') {
      // Textbook AM two-sided spectral line amplitudes:
      //   Carrier at +/-fc:         Ac / 2
      //   Sidebands at +/-(fc+/-fm): Ac * m / 4
      singleToneMarkers = [
        {
          label: 'Carrier (+fc)',
          freqHz: carrierFreqHz,
          measuredAmp: fcAmp,
          theoreticalAmp: carrierAmp / 2,
        },
        {
          label: 'USB (fc + fm)',
          freqHz: carrierFreqHz + singleToneFreqHz,
          measuredAmp: usbAmp,
          theoreticalAmp: (carrierAmp * modIndex) / 4,
        },
        {
          label: 'LSB (fc - fm)',
          freqHz: carrierFreqHz - singleToneFreqHz,
          measuredAmp: lsbAmp,
          theoreticalAmp: (carrierAmp * modIndex) / 4,
        },
      ];
    } else {
      // Textbook two-sided spectral line amplitudes:
      //   DSB-SC: (Ac/4) at fc +/- fm
      //   SSB:    (Ac/2) at fc + fm (USB) or fc - fm (LSB)
      //   VSB:    (Ac/4) * |H_VSB(fc +/- fm)| (DSB-SC passed through H_VSB(f))
      const usbTheoretical =
        scheme === 'SSB-LSB'
          ? 0
          : scheme === 'SSB-USB'
            ? carrierAmp / 2
            : scheme === 'VSB'
              ? (carrierAmp / 4) *
                Math.abs(
                  evaluateVsbTransfer(
                    carrierFreqHz + singleToneFreqHz,
                    carrierFreqHz,
                    bandwidthHz,
                    vestigeHz,
                  ),
                )
              : carrierAmp / 4;
      const lsbTheoretical =
        scheme === 'SSB-USB'
          ? 0
          : scheme === 'SSB-LSB'
            ? carrierAmp / 2
            : scheme === 'VSB'
              ? (carrierAmp / 4) *
                Math.abs(
                  evaluateVsbTransfer(
                    carrierFreqHz - singleToneFreqHz,
                    carrierFreqHz,
                    bandwidthHz,
                    vestigeHz,
                  ),
                )
              : carrierAmp / 4;
      const carrierTheoretical = includePilot ? (carrierAmp * pilotRatio) / 2 : 0;
      singleToneMarkers = [
        {
          label: 'Carrier (+fc)',
          freqHz: carrierFreqHz,
          measuredAmp: fcAmp,
          theoreticalAmp: carrierTheoretical,
        },
        {
          label: 'USB (fc + fm)',
          freqHz: carrierFreqHz + singleToneFreqHz,
          measuredAmp: usbAmp,
          theoreticalAmp: usbTheoretical,
        },
        {
          label: 'LSB (fc - fm)',
          freqHz: carrierFreqHz - singleToneFreqHz,
          measuredAmp: lsbAmp,
          theoreticalAmp: lsbTheoretical,
        },
      ];
    }
  }

  return {
    messagePower,
    carrierPower,
    sidebandPower,
    totalPower,
    measuredEfficiency,
    theoreticalEfficiency,
    measuredBandwidthHz,
    theoreticalBandwidthHz,
    isOvermodulated: scheme === 'AM' && modIndex > SIMULATION_CONFIG.MOD_INDEX.OVERMOD_THRESHOLD,
    vsbMaxDistortion,
    singleToneMarkers,
  };
}
