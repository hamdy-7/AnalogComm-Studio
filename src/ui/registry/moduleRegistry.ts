export type LabModuleId = 'modulation' | 'demodulation' | 'fm' | 'noise' | 'superhet';

export interface LabModuleDescriptor {
  id: LabModuleId;
  numberLabel: string;
  title: string;
  shortTitle: string;
  description: string;
  phase: 1 | 2;
  available: boolean;
}

/**
 * Extensible module registry: Phase 1 enables Modulation Lab and Demodulation Lab.
 * Phase 2 slots (FM/PM, AWGN Channel, Superheterodyne) are pre-registered so future
 * modules plug in cleanly without refactoring DSP or shell navigation.
 */
export const MODULE_REGISTRY: LabModuleDescriptor[] = [
  {
    id: 'modulation',
    numberLabel: '01',
    title: 'Modulation Lab',
    shortTitle: 'Modulation',
    description: 'AM, DSB-SC, SSB (USB/LSB), VSB spectra, envelopes & power efficiency',
    phase: 1,
    available: true,
  },
  {
    id: 'demodulation',
    numberLabel: '02',
    title: 'Demodulation Lab',
    shortTitle: 'Demodulation',
    description: 'Envelope (Ideal & Diode+RC), Coherent, Pilot BPF/PLL & Compatibility Matrix',
    phase: 1,
    available: true,
  },
  {
    id: 'fm',
    numberLabel: '03',
    title: 'FM / PM Lab',
    shortTitle: 'FM / PM',
    description: 'Carson rule, Bessel spectral lines & frequency discrimination',
    phase: 2,
    available: true,
  },
  {
    id: 'noise',
    numberLabel: '04',
    title: 'Noise & SNR Lab',
    shortTitle: 'Noise & SNR',
    description: 'AWGN channel, pre-detection SNR & figure of merit comparison',
    phase: 2,
    available: true,
  },
  {
    id: 'superhet',
    numberLabel: '05',
    title: 'Superheterodyne & FDM',
    shortTitle: 'Superhet & FDM',
    description: 'Superheterodyne receiver, FDM telephony, FM Stereo MPX & QAM',
    phase: 2,
    available: true,
  },
];
