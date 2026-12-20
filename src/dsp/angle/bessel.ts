import { SIMULATION_CONFIG } from '../../config/simulationConfig';

/**
 * Evaluates the Bessel function of the first kind J_n(x) for integer order n
 * using composite Simpson's rule over [0, pi].
 *
 * Equation (Bessel Integral Representation):
 *   J_n(x) = (1 / pi) * integral_0^pi cos(n * tau - x * sin(tau)) dtau
 *
 * Symmetry for negative integer orders:
 *   J_{-n}(x) = (-1)^n * J_n(x)
 */
export function besselJ(n: number, x: number): number {
  const order = Math.trunc(n);
  const intervals = SIMULATION_CONFIG.ANGLE.BESSEL_SIMPSON_INTERVALS;
  const h = Math.PI / intervals;

  // f(tau) = cos(order * tau - x * sin(tau))
  // Endpoints: f(0) = cos(0) = 1, f(pi) = cos(order * pi) = (-1)^order
  let sum = 1.0 + (order % 2 === 0 ? 1.0 : -1.0);

  for (let k = 1; k < intervals; k++) {
    const tau = k * h;
    const val = Math.cos(order * tau - x * Math.sin(tau));
    sum += (k % 2 === 1 ? 4.0 : 2.0) * val;
  }

  // (1 / pi) * (h / 3) * sum = sum / (3 * intervals)
  return sum / (3.0 * intervals);
}

/**
 * Finds the smallest non-negative integer K such that the sideband power
 * within +/- K * fm accounts for at least `fraction` of total normalized power:
 *
 * Equation (Bessel Power Containment):
 *   sum_{n=-K}^{K} J_n(beta)^2 = J_0(beta)^2 + 2 * sum_{n=1}^{K} J_n(beta)^2 >= fraction
 */
export function harmonicsForPower(
  beta: number,
  fraction: number = SIMULATION_CONFIG.ANGLE.HARMONICS_POWER_FRACTION,
): number {
  const absBeta = Math.abs(beta);
  const j0 = besselJ(0, absBeta);
  let cumulativePower = j0 * j0;
  if (cumulativePower >= fraction) {
    return 0;
  }

  const maxK = SIMULATION_CONFIG.ANGLE.MAX_HARMONICS_SEARCH;
  for (let k = 1; k <= maxK; k++) {
    const jk = besselJ(k, absBeta);
    cumulativePower += 2.0 * jk * jk;
    if (cumulativePower >= fraction) {
      return k;
    }
  }
  return maxK;
}
