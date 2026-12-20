/**
 * Core pure-TypeScript DSP data contracts for AnalogComm Studio.
 * Designed so future Phase 2 modules (FM/PM, AWGN Channel, Superheterodyne Receiver)
 * plug directly into the same Signal & Spectrum pipeline without refactoring.
 */

export type Phase1ModulationScheme = 'AM' | 'DSB-SC' | 'SSB-USB' | 'SSB-LSB' | 'VSB';
export type ModulationScheme = Phase1ModulationScheme | 'FM' | 'PM';

export type DemodulatorType =
  | 'envelope-ideal'
  | 'envelope-diode-rc'
  | 'coherent'
  | 'pilot-coherent';

export type PilotRecoveryMethod = 'bpf' | 'pll';

export type WindowType = 'rectangular' | 'hann' | 'blackman';

export type TestMessageId = 'single-tone' | 'two-tone' | 'speech-chirp' | 'custom';

export interface SignalMetadata {
  carrierFreqHz?: number;
  bandwidthHz?: number;
  carrierAmp?: number;
  modIndex?: number;
  scheme?: ModulationScheme;
  pilotRatio?: number;
  vestigeHz?: number;
  snrDb?: number;
  label?: string;
}

export interface Signal {
  samples: Float64Array;
  sampleRate: number;
  meta: SignalMetadata;
}

export interface SpectrumData {
  /** Frequency axis in Hz (two-sided [-fs/2, fs/2) or one-sided [0, fs/2]) */
  frequenciesHz: Float64Array;
  /** Linear magnitude normalized by coherent window sum (two-sided: Ac/2, one-sided: Ac) */
  magnitude: Float64Array;
  /** Magnitude in dB (20 * log10(mag), floored at SPECTRUM_DB_FLOOR) */
  magnitudeDb: Float64Array;
  /** Single-bin power spectrum |X[k]|^2 / (N * sum(w^2)) for power/BW integration */
  power: Float64Array;
  twoSided: boolean;
}

export interface SpectralLineMarker {
  label: string;
  freqHz: number;
  measuredAmp: number;
  theoreticalAmp: number;
}

export interface ModulationMetrics {
  /** Message power Px (or normalized message power Pxn for AM) */
  messagePower: number;
  /** Measured carrier power Pc */
  carrierPower: number;
  /** Measured sideband power Psb */
  sidebandPower: number;
  /** Measured total modulated signal power Pt */
  totalPower: number;
  /** Measured power efficiency eta = Psb / Pt (0..1) */
  measuredEfficiency: number;
  /** Theoretical power efficiency eta_th (for AM: m^2 * Pxn / (1 + m^2 * Pxn)) */
  theoreticalEfficiency: number;
  /** Measured occupied bandwidth (99% power containment, Hz) */
  measuredBandwidthHz: number;
  /** Theoretical transmission bandwidth BT (Hz): 2W for AM/DSB-SC, W for SSB, W+fa for VSB */
  theoreticalBandwidthHz: number;
  /** True when AM modulation index m > 1 */
  isOvermodulated: boolean;
  /** VSB vestigial symmetry deviation max |H(f-fc)+H(f+fc) - 1| over |f| <= W */
  vsbMaxDistortion?: number;
  /** Single-tone theoretical vs measured spectral line amplitudes */
  singleToneMarkers?: SpectralLineMarker[];
}

export interface VsbFilterAnalysis {
  frequenciesBasebandHz: Float64Array;
  hUpperShifted: Float64Array;
  hLowerShifted: Float64Array;
  sumResponse: Float64Array;
  maxDeviation: number;
  satisfiesNoDistortion: boolean;
}

export interface ModulationParams {
  scheme: Phase1ModulationScheme;
  carrierFreqHz: number;
  carrierAmp: number;
  bandwidthHz: number;
  modIndex: number;
  vestigeHz: number;
  pilotRatio: number;
  includePilot: boolean;
  isSingleTone?: boolean;
  singleToneFreqHz?: number;
}

export interface ModulationResult {
  messageSignal: Signal;
  normalizedMessage: Float64Array;
  modulatedSignal: Signal;
  /** Theoretical signed envelope Ac*[1 + m*xn(t)] for AM, or Ac*|x(t)| reference */
  envelope: Float64Array;
  /** Rectified positive envelope |z(t)| for AM visualization */
  rectifiedEnvelope: Float64Array;
  hilbertMessage?: Float64Array;
  vsbAnalysis?: VsbFilterAnalysis;
  metrics: ModulationMetrics;
}

export interface DemodulationParams {
  detector: DemodulatorType;
  phaseErrorDeg: number;
  freqErrorHz: number;
  rcTimeConstantMs: number;
  diodeDropV: number;
  pilotRecoveryMethod: PilotRecoveryMethod;
}

export interface PhaseCurvePoint {
  phiDeg: number;
  measuredAmp: number;
  theoreticalAmp: number;
}

export interface DemodulationResult {
  recoveredSignal: Signal;
  /** Scaled/DC-removed recovered message aligned to original message for comparison */
  alignedRecovered: Float64Array;
  /** Desired coherent component (1/2)*Ac*x(t)*cos(phi) for SSB/DSB analysis */
  desiredComponent?: Float64Array;
  /** Quadrature interference +/-(1/2)*Ac*x_hat(t)*sin(phi) for SSB */
  interferenceComponent?: Float64Array;
  /** Recovered carrier waveform when pilot recovery is active */
  recoveredCarrier?: Float64Array;
  /** Diode RC distortion flags */
  diagonalClippingDetected?: boolean;
  excessiveRippleDetected?: boolean;
  /** Pearson correlation coefficient rho in [-1, 1] */
  correlation: number;
  /** Normalized Mean Squared Error (dimensionless, 0 = exact match) */
  nmse: number;
  /** Measured vs theoretical cos(phi) curve for DSB-SC / Coherent study */
  phaseCurve?: PhaseCurvePoint[];
}

export interface MatrixCellResult {
  signalId: 'AM' | 'DSB-SC' | 'DSB+PC' | 'USSB' | 'LSSB+PC' | 'VSB';
  detector: DemodulatorType;
  correlation: number;
  nmse: number;
  status: 'pass' | 'degraded' | 'fail';
  note: string;
  sparklineOriginal: number[];
  sparklineRecovered: number[];
}

export type AngleScheme = 'FM' | 'PM';
export type AngleDemodType = 'discriminator-ideal' | 'slope-envelope';

export interface AngleModParams {
  scheme: AngleScheme;
  carrierFreqHz: number;
  carrierAmp: number;
  bandwidthHz: number;        // message bandwidth W
  freqDeviationHz: number;    // FM peak deviation: delta_f = kf * max|xn|
  phaseDeviationRad: number;  // PM peak deviation: delta_phi = kp * max|xn|
  isSingleTone: boolean;
  singleToneFreqHz: number;
}

export interface BesselLine {
  n: number;
  freqHz: number;
  theoreticalAmp: number;
  measuredAmp: number;
}

export interface AngleModMetrics {
  beta: number;                 // single tone: FM = delta_f / fm, PM = delta_phi
  deviationRatio: number;       // FM: D = delta_f / W, PM: 0
  band: 'narrowband' | 'wideband';   // beta < 0.5 is narrowband
  carsonBandwidthHz: number;    // FM single tone: 2(beta+1)fm; FM general: 2(delta_f+W); PM general: 2(delta_phi+1)W
  measuredBandwidthHz: number;  // 98% power containment
  normalizedBandwidth: number;  // Bn = carsonBandwidthHz / W
  harmonicsFor99: number;       // smallest K with sum_{n=-K..K} Jn(beta)^2 >= 0.99
  totalPower: number;           // measured
  theoreticalPower: number;     // Ac^2 / 2 (constant envelope)
  spectrumFitsBelowZero: boolean; // false if fc - carson/2 < 0
  besselLines?: BesselLine[];   // single tone only, n = -6..6
  nbfmApproxNmse: number;       // NMSE between exact signal and Ac*cos(wc t) - Ac*phi(t)*sin(wc t)
}

export interface AngleModResult {
  messageSignal: Signal;
  normalizedMessage: Float64Array;
  modulatedSignal: Signal;
  instantaneousFreqHz: Float64Array;  // fi(t) for plotting
  metrics: AngleModMetrics;
}

export interface AngleDemodParams {
  scheme: AngleScheme;
  detector: AngleDemodType;
  carrierFreqHz: number;
  freqDeviationHz: number;
  phaseDeviationRad: number;
}

export interface AngleDemodResult {
  recoveredSignal: Signal;
  alignedRecovered: Float64Array;
  correlation: number;
  nmse: number;
}

export type NoiseScheme = 'AM-env' | 'AM-coh' | 'DSB-SC' | 'SSB' | 'FM';

export interface NoiseChainParams {
  scheme: NoiseScheme;
  carrierFreqHz: number;
  carrierAmp: number;
  bandwidthHz: number;
  modIndex: number;
  fmBeta: number;
  snrInDb: number;
  seed: number;
  isSingleTone: boolean;
  singleToneFreqHz: number;
}

export interface NoiseChainResult {
  noisyReceived: Signal;
  recovered: Signal;
  cleanRecovered: Signal;
  alignedRecovered: Float64Array;
  snrInMeasuredDb: number;
  snrOutDb: number;
  figureOfMeritDb: number;
  theoreticalFigureOfMeritDb: number;
  correlation: number;
  nmse: number;
  transmissionBandwidthHz: number;
  normalizedBandwidth: number;
  warning?: string;
}

export interface SnrSweepPoint {
  snrInDb: number;
  snrOutDb: number;
  theoreticalSnrOutDb: number;
}

export interface SnrSweepResult {
  scheme: NoiseScheme;
  label: string;
  points: SnrSweepPoint[];
  thresholdSnrInDb: number | null;
}

export interface EnvelopeStats {
  histogramX: Float64Array;
  histogramPdf: Float64Array;
  rayleighPdf: Float64Array;
  ricianPdf?: Float64Array;
  sigma: number;
  ksStatistic: number;
}

export interface NarrowbandNoiseResult {
  noise: Signal;
  nI: Float64Array;
  nQ: Float64Array;
  envelope: Float64Array;
  varianceN: number;
  varianceI: number;
  varianceQ: number;
  correlationIQ: number;
  stats: EnvelopeStats;
}

export type SuperhetConversion = 'up-side' | 'down-side';

export interface SuperhetParams {
  stationFreqHz: number;
  ifFreqHz: number;
  conversion: SuperhetConversion;
  rfBandwidthHz: number;
  rfOrder: number;
  ifBandwidthHz: number;
  ifOrder: number;
  bandwidthHz: number;
  carrierAmp: number;
  modIndex: number;
  imageStation: { enabled: boolean; amplitudeRatio: number };
  adjacentStation: { enabled: boolean; offsetHz: number; amplitudeRatio: number };
  agcEnabled: boolean;
  inputLevel: number;
}

export interface LoTuningRange {
  lowHz: number;
  highHz: number;
  ratio: number;
}

export interface SuperhetResult {
  loFreqHz: number;
  imageFreqHz: number;
  rfBandwidthBelow2If: boolean;
  imageInsideRfBand: boolean;
  warning?: string;
  antennaSignal: Signal;
  afterRf: Signal;
  afterMixer: Signal;
  afterIf: Signal;
  recovered: Signal;
  alignedRecovered: Float64Array;
  correlation: number;
  nmse: number;
  imageRejectionMeasuredDb: number;
  imageRejectionTheoryDb: number;
  adjacentRejectionMeasuredDb: number;
  adjacentRejectionTheoryDb: number;
  agcGainDb: number;
}

export type FdmSideband = 'USB' | 'LSB';

export interface FdmParams {
  numChannels: number;
  baseCarrierHz: number;
  channelBandwidthHz: number;
  guardBandHz: number;
  sideband: FdmSideband;
  carrierAmp: number;
  phaseErrorDeg?: number;
  freqErrorHz?: number;
}

export interface FdmChannelResult {
  channelIndex: number;
  carrierFreqHz: number;
  inputSignal: Signal;
  ssbSignal: Signal;
  recoveredSignal: Signal;
  alignedRecovered: Float64Array;
  correlation: number;
  nmse: number;
}

export interface FdmResult {
  compositeSignal: Signal;
  channels: FdmChannelResult[];
  channelSpacingHz: number;
  measuredBandwidthHz: number;
  theoreticalBandwidthHz: number;
  totalPower: number;
  nyquistWarning: boolean;
}

export interface StereoMpxParams {
  pilotFreqHz: number;
  audioBandwidthHz: number;
  pilotAmp: number;
  phaseErrorDeg?: number;
}

export interface StereoMpxEncodeResult {
  leftFiltered: Signal;
  rightFiltered: Signal;
  sumSignal: Signal;
  diffSignal: Signal;
  pilotSignal: Signal;
  dsbDiffSignal: Signal;
  mpxSignal: Signal;
  subcarrierFreqHz: number;
  nyquistWarning: boolean;
}

export interface StereoMpxDecodeResult {
  recoveredSum: Signal;
  recoveredDiff: Signal;
  recoveredPilot: Signal;
  recoveredSubcarrier: Signal;
  recoveredLeft: Signal;
  recoveredRight: Signal;
  alignedLeft: Float64Array;
  alignedRight: Float64Array;
  leftCorrelation: number;
  rightCorrelation: number;
  leftNmse: number;
  rightNmse: number;
}

export interface StereoMpxResult {
  encoded: StereoMpxEncodeResult;
  decoded: StereoMpxDecodeResult;
  totalPower: number;
  pilotPower: number;
  sumPower: number;
  diffPower: number;
  measuredBandwidthHz: number;
}

export interface QamParams {
  carrierFreqHz: number;
  carrierAmp: number;
  bandwidthHz: number;
  phaseErrorRad: number;
}

export interface QamResult {
  composite: Signal;
  recovered1: Float64Array;
  recovered2: Float64Array;
  corr11: number;
  corr12: number;
  corr21: number;
  corr22: number;
  measuredBandwidthHz: number;
}

export type FdmConvention = 'lsb-64-108' | 'usb-60-104';

export interface FdmChannelSlot {
  channel: number;
  carrierHz: number;
  sideband: 'LSB' | 'USB';
  bandLowHz: number;
  bandHighHz: number;
}

export interface FdmGroupResult {
  plan: FdmChannelSlot[];
  compositeSpectrumMag: Float64Array;
  compositeSignal: Float64Array;
  recoveredVoices: Float64Array[];
  correlations: number[];
  crosstalkDb: number[];
  occupiedLowHz: number;
  occupiedHighHz: number;
}

export interface FdmSupergroupResult {
  groupPlan: { group: number; carrierHz: number; bandLowHz: number; bandHighHz: number }[];
  compositeSpectrumMag: Float64Array;
  occupiedLowHz: number;
  occupiedHighHz: number;
  sampleRecovered: { channel: number; correlation: number }[];
}

export interface StereoParams {
  pilotAmp: number;
  pilotPhaseErrorRad: number;
  receiverMode: 'stereo' | 'mono';
}

export interface StereoResult {
  composite: Float64Array;
  compositeFsHz: number;
  stereoIndicator: boolean;
  sumRecovered: Float64Array;
  diffRecovered: Float64Array;
  left: Float64Array;
  right: Float64Array;
  mono: Float64Array;
  correlationL: number;
  correlationR: number;
  separationDb: number;
  theorySeparationDb: number;
}
