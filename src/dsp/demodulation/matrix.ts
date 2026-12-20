import { SIMULATION_CONFIG } from '../../config/simulationConfig';
import { runModulation } from '../modulation';
import type {
  DemodulatorType,
  MatrixCellResult,
  Phase1ModulationScheme,
  Signal,
} from '../types';
import { demodulateCoherent } from './coherent';
import { demodulateEnvelopeDiodeRc, demodulateEnvelopeIdeal } from './envelope';
import { demodulateWithPilotCarrier } from './pilotCarrier';

interface MatrixSignalSpec {
  id: MatrixCellResult['signalId'];
  scheme: Phase1ModulationScheme;
  includePilot: boolean;
}

const MATRIX_SIGNALS: MatrixSignalSpec[] = [
  { id: 'AM', scheme: 'AM', includePilot: false },
  { id: 'DSB-SC', scheme: 'DSB-SC', includePilot: false },
  { id: 'DSB+PC', scheme: 'DSB-SC', includePilot: true },
  { id: 'USSB', scheme: 'SSB-USB', includePilot: false },
  { id: 'LSSB+PC', scheme: 'SSB-LSB', includePilot: true },
  { id: 'VSB', scheme: 'VSB', includePilot: false },
];

const MATRIX_DETECTORS: DemodulatorType[] = [
  'envelope-ideal',
  'envelope-diode-rc',
  'coherent',
  'pilot-coherent',
];

function downsampleSparkline(samples: Float64Array, points: number): number[] {
  const out: number[] = [];
  const step = Math.max(1, Math.floor(samples.length / points));
  for (let i = 0; i < samples.length && out.length < points; i += step) {
    out.push(Number(samples[i].toFixed(4)));
  }
  return out;
}

/**
 * Evaluates the 6-signal x 4-detector compatibility matrix on a representative
 * time slice of the current message so professors/students can compare every
 * modulation/detector pairing quantitatively (correlation rho & NMSE).
 */
export function evaluateCompatibilityMatrix(
  rawMessage: Signal,
  config: {
    carrierFreqHz: number;
    carrierAmp: number;
    bandwidthHz: number;
    modIndex: number;
    vestigeHz: number;
    pilotRatio: number;
    rcTimeConstantMs: number;
    phaseErrorDeg: number;
    freqErrorHz: number;
    pilotRecoveryMethod: 'bpf' | 'pll';
  },
): MatrixCellResult[] {
  // Use up to 0.20 s (19,200 samples -> 32k FFT) for fast interactive matrix updates
  const sliceLen = Math.min(rawMessage.samples.length, Math.floor(rawMessage.sampleRate * 0.2));
  const slicedMessage: Signal = {
    samples: rawMessage.samples.subarray(0, sliceLen),
    sampleRate: rawMessage.sampleRate,
    meta: rawMessage.meta,
  };

  const results: MatrixCellResult[] = [];
  const sparkPts = SIMULATION_CONFIG.UI.SPARKLINE_POINTS;
  // Take first ~15ms of slice for readable waveform sparklines
  const sparkWindow = Math.min(sliceLen, Math.floor(rawMessage.sampleRate * 0.015));

  for (const sigSpec of MATRIX_SIGNALS) {
    const modResult = runModulation(slicedMessage, {
      scheme: sigSpec.scheme,
      carrierFreqHz: config.carrierFreqHz,
      carrierAmp: config.carrierAmp,
      bandwidthHz: config.bandwidthHz,
      modIndex: Math.min(config.modIndex, 0.85), // keep AM reference clean unless user inspects AM directly
      vestigeHz: config.vestigeHz,
      pilotRatio: Math.max(config.pilotRatio, 0.12),
      includePilot: sigSpec.includePilot,
    });

    const origSpark = downsampleSparkline(
      modResult.normalizedMessage.subarray(0, sparkWindow),
      sparkPts,
    );

    for (const detector of MATRIX_DETECTORS) {
      let demod;
      if (detector === 'envelope-ideal') {
        demod = demodulateEnvelopeIdeal(
          modResult.modulatedSignal,
          modResult.normalizedMessage,
        );
      } else if (detector === 'envelope-diode-rc') {
        demod = demodulateEnvelopeDiodeRc(
          modResult.modulatedSignal,
          modResult.normalizedMessage,
          config.rcTimeConstantMs,
        );
      } else if (detector === 'coherent') {
        demod = demodulateCoherent(
          modResult.modulatedSignal,
          modResult.normalizedMessage,
          {
            phaseErrorDeg: config.phaseErrorDeg,
            freqErrorHz: config.freqErrorHz,
          },
        );
      } else {
        demod = demodulateWithPilotCarrier(
          modResult.modulatedSignal,
          modResult.normalizedMessage,
          config.pilotRecoveryMethod,
          0,
        );
      }

      const rho = demod.correlation;
      const nmse = demod.nmse;
      let status: MatrixCellResult['status'] = 'fail';
      let note = 'Incompatible / severe distortion';

      if (rho >= 0.94 && nmse <= 0.15) {
        status = 'pass';
        note = 'Clean recovery';
      } else if (rho >= 0.72 && nmse <= 0.65) {
        status = 'degraded';
        note = 'Partial / phase or RC distortion';
      } else if (detector.startsWith('envelope') && sigSpec.scheme !== 'AM') {
        note = sigSpec.includePilot
          ? 'Pilot too small for envelope linearity'
          : 'Suppressed carrier: envelope rectifies |x|';
      } else if (detector === 'pilot-coherent' && !sigSpec.includePilot && sigSpec.scheme !== 'AM') {
        note = 'No carrier/pilot present to lock onto';
      }

      results.push({
        signalId: sigSpec.id,
        detector,
        correlation: rho,
        nmse,
        status,
        note,
        sparklineOriginal: origSpark,
        sparklineRecovered: downsampleSparkline(
          demod.alignedRecovered.subarray(0, sparkWindow),
          sparkPts,
        ),
      });
    }
  }

  return results;
}
