import type { DemodulationParams, DemodulationResult, Signal } from '../types';
import { demodulateCoherent } from './coherent';
import { demodulateEnvelopeDiodeRc, demodulateEnvelopeIdeal } from './envelope';
import { demodulateWithPilotCarrier } from './pilotCarrier';

export function runDemodulation(
  modulatedSignal: Signal,
  originalMessage: Float64Array,
  params: DemodulationParams,
  options?: { computePhaseSweep?: boolean },
): DemodulationResult {
  switch (params.detector) {
    case 'envelope-ideal':
      return demodulateEnvelopeIdeal(modulatedSignal, originalMessage);
    case 'envelope-diode-rc':
      return demodulateEnvelopeDiodeRc(
        modulatedSignal,
        originalMessage,
        params.rcTimeConstantMs,
        params.diodeDropV,
      );
    case 'coherent':
      return demodulateCoherent(modulatedSignal, originalMessage, {
        phaseErrorDeg: params.phaseErrorDeg,
        freqErrorHz: params.freqErrorHz,
        computePhaseSweep: options?.computePhaseSweep,
      });
    case 'pilot-coherent':
      return demodulateWithPilotCarrier(
        modulatedSignal,
        originalMessage,
        params.pilotRecoveryMethod,
        0,
      );
  }
}
