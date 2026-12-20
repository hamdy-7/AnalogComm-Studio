import type { LoTuningRange, SuperhetConversion } from '../types';

/**
 * Computes the local oscillator (f_LO) and image (f_image) frequencies for a
 * superheterodyne receiver.
 *
 * Equations:
 *   - Up-side conversion:   f_LO = f_c + f_IF,  f_image = f_LO + f_IF = f_c + 2 * f_IF
 *   - Down-side conversion: f_LO = f_c - f_IF,  f_image = f_LO - f_IF = f_c - 2 * f_IF
 */
export function computeSuperhetFrequencies(
  fcHz: number,
  fIfHz: number,
  conversion: SuperhetConversion,
): { loHz: number; imageHz: number } {
  if (conversion === 'up-side') {
    const loHz = fcHz + fIfHz;
    const imageHz = loHz + fIfHz;
    return { loHz, imageHz };
  }
  const loHz = fcHz - fIfHz;
  const imageHz = loHz - fIfHz;
  return { loHz, imageHz };
}

/**
 * Computes the LO tuning range and max-to-min frequency ratio for a receiver band [f_lo, f_hi].
 *
 * Equations:
 *   - Up-side:   [f_lo + f_IF, f_hi + f_IF], ratio = (f_hi + f_IF) / (f_lo + f_IF)
 *   - Down-side: [f_lo - f_IF, f_hi - f_IF], ratio = (f_hi - f_IF) / (f_lo - f_IF)
 */
export function loTuningRange(
  bandLowHz: number,
  bandHighHz: number,
  fIfHz: number,
): { up: LoTuningRange; down: LoTuningRange } {
  const upLow = bandLowHz + fIfHz;
  const upHigh = bandHighHz + fIfHz;
  const downLow = bandLowHz - fIfHz;
  const downHigh = bandHighHz - fIfHz;

  return {
    up: {
      lowHz: upLow,
      highHz: upHigh,
      ratio: upLow !== 0 ? upHigh / upLow : Infinity,
    },
    down: {
      lowHz: downLow,
      highHz: downHigh,
      ratio: downLow !== 0 ? downHigh / downLow : Infinity,
    },
  };
}
