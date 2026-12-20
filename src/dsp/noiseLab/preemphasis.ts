/**
 * Pre-emphasis / De-emphasis Noise Improvement Calculation (FM).
 *
 * Equation (Lecture "Noise in CW modulation systems"):
 *   In FM, post-detection noise PSD is S_no(f) = N0 * f^2 / Ac^2.
 *   With a first-order RC de-emphasis filter H_de(f) = 1 / (1 + j * f / f0)
 *   (3-dB cutoff f0 = 1 / (2 * pi * R * C)) and complementary pre-emphasis at TX:
 *     I = P_no(without de-emphasis) / P_no(with de-emphasis)
 *       = (W / f0)^3 / (3 * ((W / f0) - atan(W / f0)))
 *     I_dB = 10 * log10(I)
 */
export function deemphasisImprovement(
  wHz: number,
  f0Hz: number,
): { factor: number; db: number } {
  if (wHz <= 0 || f0Hz <= 0) {
    return { factor: 1, db: 0 };
  }
  const ratio = wHz / f0Hz;
  const denom = 3 * (ratio - Math.atan(ratio));
  if (denom <= 0) {
    return { factor: 1, db: 0 };
  }
  const factor = (ratio * ratio * ratio) / denom;
  const db = 10 * Math.log10(factor);
  return { factor, db };
}
