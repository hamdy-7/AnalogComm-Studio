import { SIMULATION_CONFIG } from '../../config/simulationConfig';
import type { FdmChannelSlot, FdmConvention } from '../types';

export interface FdmHierarchyLevel {
  name: string;
  bandLabel: string;
  bandwidthLabel: string;
  channels: number;
  note?: string;
}

/**
 * Analog FDM hierarchy table from the lecture slides ("Analog Hierarchy").
 * Numbers are kept verbatim as printed on the slide.
 */
export const FDM_HIERARCHY: readonly FdmHierarchyLevel[] = [
  {
    name: 'Group',
    bandLabel: '60-108 kHz',
    bandwidthLabel: '48 kHz',
    channels: 12,
  },
  {
    name: 'SuperGroup',
    bandLabel: '312-552 kHz',
    bandwidthLabel: '240 kHz',
    channels: 60,
  },
  {
    name: 'MasterGroup',
    bandLabel: '564-3084 kHz',
    bandwidthLabel: '2.52 MHz',
    channels: 600,
  },
  {
    name: 'JumboGroup',
    bandLabel: '0.5-15.5 MHz',
    bandwidthLabel: '17 MHz',
    channels: 3600,
    note: 'Lecture slide numbers are inconsistent: 0.5-15.5 MHz spans 15.0 MHz, table states 17 MHz, and the accompanying figure states 16.984 MHz.',
  },
] as const;

/**
 * Builds the 12-channel Basic Group frequency plan (60-108 kHz, 4 kHz per slot).
 *
 * - 'lsb-64-108': channel k (1..12) uses carrier fc = 108 - 4*(k-1) kHz, LSB [fc - 4k, fc].
 *   ch1 = 104-108 kHz, ch12 = 60-64 kHz.
 * - 'usb-60-104': channel k (1..12) uses carrier fc = 104 - 4*(k-1) kHz, USB [fc, fc + 4k].
 *   ch1 = 104-108 kHz, ch12 = 60-64 kHz (same slots, mirrored spectrum).
 */
export function buildBasicGroupPlan(convention: FdmConvention): FdmChannelSlot[] {
  const {
    NUM_GROUP_CHANNELS,
    SLOT_WIDTH_HZ,
    LSB_CARRIER_TOP_HZ,
    USB_CARRIER_TOP_HZ,
  } = SIMULATION_CONFIG.FDM_LAB;

  const slots: FdmChannelSlot[] = [];
  for (let k = 1; k <= NUM_GROUP_CHANNELS; k++) {
    if (convention === 'lsb-64-108') {
      const carrierHz = LSB_CARRIER_TOP_HZ - SLOT_WIDTH_HZ * (k - 1);
      slots.push({
        channel: k,
        carrierHz,
        sideband: 'LSB',
        bandLowHz: carrierHz - SLOT_WIDTH_HZ,
        bandHighHz: carrierHz,
      });
    } else {
      const carrierHz = USB_CARRIER_TOP_HZ - SLOT_WIDTH_HZ * (k - 1);
      slots.push({
        channel: k,
        carrierHz,
        sideband: 'USB',
        bandLowHz: carrierHz,
        bandHighHz: carrierHz + SLOT_WIDTH_HZ,
      });
    }
  }
  return slots;
}

/**
 * Builds the 5-group Supergroup frequency plan (312-552 kHz, 48 kHz per group).
 * Subcarriers 420, 468, 516, 564, 612 kHz (LSB); group g occupies [carrier - 108k, carrier - 60k].
 */
export function buildSupergroupPlan(): {
  group: number;
  carrierHz: number;
  bandLowHz: number;
  bandHighHz: number;
}[] {
  const {
    NUM_SUPERGROUP_GROUPS,
    SUPERGROUP_BASE_CARRIER_HZ,
    SUPERGROUP_CARRIER_STEP_HZ,
    GROUP_LOW_HZ,
    GROUP_HIGH_HZ,
  } = SIMULATION_CONFIG.FDM_LAB;

  const plan: {
    group: number;
    carrierHz: number;
    bandLowHz: number;
    bandHighHz: number;
  }[] = [];

  for (let g = 1; g <= NUM_SUPERGROUP_GROUPS; g++) {
    const carrierHz =
      SUPERGROUP_BASE_CARRIER_HZ + SUPERGROUP_CARRIER_STEP_HZ * (g - 1);
    plan.push({
      group: g,
      carrierHz,
      bandLowHz: carrierHz - GROUP_HIGH_HZ,
      bandHighHz: carrierHz - GROUP_LOW_HZ,
    });
  }
  return plan;
}
