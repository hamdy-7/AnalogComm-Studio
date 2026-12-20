import { SIMULATION_CONFIG } from '../../config/simulationConfig';
import { pearsonCorrelation } from '../metrics';
import type { FdmConvention, FdmSupergroupResult } from '../types';
import { measureActiveBandHz } from './group';
import { buildBasicGroupPlan, buildSupergroupPlan } from './plan';
import {
  type ComplexSpectrum,
  createComplexSpectrum,
  extractBand,
  hermitianIfft,
  oneSidedMagnitude,
  translateBand,
} from './translate';

/**
 * Runs the 5-group (60-channel) FDM Supergroup multiplexer & sample demultiplexer
 * on one-sided complex spectra (bin spacing 1 Hz, M = 2^21 = 2,097,152, fs = 2.097152 MHz).
 *
 * Each basic group spectrum (bins 60-108 kHz) is LSB-translated onto its subcarrier
 * (420, 468, 516, 564, 612 kHz) to occupy 312-552 kHz. No time-domain inverse is needed
 * for the full supergroup; 3 sample channels are demultiplexed back to 8,192 Hz.
 */
export function runFdmSupergroup(
  groupComposites: ComplexSpectrum[],
  convention: FdmConvention = 'lsb-64-108',
  sampleReferences?: { channel: number; voice: Float64Array }[],
): FdmSupergroupResult {
  const {
    NUM_SUPERGROUP_GROUPS,
    NUM_GROUP_CHANNELS,
    SUPERGROUP_FFT_SIZE,
    GROUP_FFT_SIZE,
    GROUP_LOW_HZ,
    GROUP_HIGH_HZ,
    SLOT_WIDTH_HZ,
    VOICE_FFT_SIZE,
  } = SIMULATION_CONFIG.FDM_LAB;

  if (groupComposites.length !== NUM_SUPERGROUP_GROUPS) {
    throw new Error(
      `FDM supergroup requires ${NUM_SUPERGROUP_GROUPS} group spectra, got ${groupComposites.length}`,
    );
  }

  const groupPlan = buildSupergroupPlan();
  const basicPlan = buildBasicGroupPlan(convention);
  const supergroupSpec = createComplexSpectrum(SUPERGROUP_FFT_SIZE);

  for (let g = 0; g < NUM_SUPERGROUP_GROUPS; g++) {
    const sgSlot = groupPlan[g];
    translateBand(
      groupComposites[g],
      GROUP_LOW_HZ,
      GROUP_HIGH_HZ,
      supergroupSpec,
      sgSlot.carrierHz,
      'LSB',
    );
  }

  const compositeSpectrumMag = oneSidedMagnitude(supergroupSpec);
  const { occupiedLowHz, occupiedHighHz } = measureActiveBandHz(compositeSpectrumMag);

  const sampleRecovered: { channel: number; correlation: number }[] = [];
  if (sampleReferences && sampleReferences.length > 0) {
    for (const ref of sampleReferences) {
      const chZeroIdx = ref.channel - 1;
      const gIdx = Math.floor(chZeroIdx / NUM_GROUP_CHANNELS);
      const chInGroup = chZeroIdx % NUM_GROUP_CHANNELS;
      const sgSlot = groupPlan[gIdx];
      const chSlot = basicPlan[chInGroup];

      const groupRecSpec = createComplexSpectrum(GROUP_FFT_SIZE);
      extractBand(
        supergroupSpec,
        GROUP_LOW_HZ,
        GROUP_HIGH_HZ,
        groupRecSpec,
        sgSlot.carrierHz,
        'LSB',
      );

      const voiceSpec = createComplexSpectrum(VOICE_FFT_SIZE);
      extractBand(
        groupRecSpec,
        0,
        SLOT_WIDTH_HZ,
        voiceSpec,
        chSlot.carrierHz,
        chSlot.sideband,
      );

      const recVoice = hermitianIfft(voiceSpec);
      sampleRecovered.push({
        channel: ref.channel,
        correlation: pearsonCorrelation(ref.voice, recVoice),
      });
    }
  }

  return {
    groupPlan,
    compositeSpectrumMag,
    occupiedLowHz,
    occupiedHighHz,
    sampleRecovered,
  };
}
