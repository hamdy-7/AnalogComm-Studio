import { SIMULATION_CONFIG } from '../../config/simulationConfig';
import type {
  NoiseChainParams,
  NoiseScheme,
  Signal,
  SnrSweepPoint,
  SnrSweepResult,
} from '../types';
import { runNoiseChain } from './chain';

function formatSchemeLabel(scheme: NoiseScheme, fmBeta: number): string {
  switch (scheme) {
    case 'AM-env':
      return 'AM (Envelope)';
    case 'AM-coh':
      return 'AM (Coherent)';
    case 'DSB-SC':
      return 'DSB-SC';
    case 'SSB':
      return 'SSB';
    case 'FM':
      return `FM (β=${fmBeta})`;
  }
}

/**
 * Sweeps input (SNR)_I over snrInDbList using a 1-second clip and detects the
 * threshold SNR: the lowest snrInDb where measured (SNR)_O stays within 1 dB of
 * the theoretical linear line when scanning from high SNR down to low SNR.
 */
export function runSnrSweep(
  rawMessage: Signal,
  baseParams: NoiseChainParams,
  snrInDbList: number[],
): SnrSweepResult {
  const clipLength = Math.min(
    rawMessage.samples.length,
    Math.round(rawMessage.sampleRate * SIMULATION_CONFIG.NOISE_LAB.SWEEP_CLIP_SECONDS),
  );
  const clippedMessage: Signal = {
    samples: rawMessage.samples.subarray(0, clipLength),
    sampleRate: rawMessage.sampleRate,
    meta: rawMessage.meta,
  };

  const points: SnrSweepPoint[] = snrInDbList.map((snrInDb) => {
    const res = runNoiseChain(clippedMessage, { ...baseParams, snrInDb });
    return {
      snrInDb,
      snrOutDb: res.snrOutDb,
      theoreticalSnrOutDb: res.snrInMeasuredDb + res.theoreticalFigureOfMeritDb,
    };
  });

  // Scan from high to low SNR to find the lowest point within 1 dB of theory
  const descending = [...points].sort((a, b) => b.snrInDb - a.snrInDb);
  let thresholdSnrInDb: number | null = null;
  for (const pt of descending) {
    if (
      Math.abs(pt.snrOutDb - pt.theoreticalSnrOutDb) <=
      SIMULATION_CONFIG.NOISE_LAB.SWEEP_THRESHOLD_TOLERANCE_DB
    ) {
      thresholdSnrInDb = pt.snrInDb;
    } else {
      break;
    }
  }

  return {
    scheme: baseParams.scheme,
    label: formatSchemeLabel(baseParams.scheme, baseParams.fmBeta),
    points,
    thresholdSnrInDb,
  };
}
