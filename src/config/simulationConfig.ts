/**
 * Centralized simulation & UI configuration for AnalogComm Studio.
 * All defaults, physical bounds, filter orders, and display thresholds reside here
 * to eliminate magic numbers across DSP and UI layers.
 */

export const SIMULATION_CONFIG = {
  /** Internal DSP & AudioBuffer sample rate (Hz) */
  SAMPLE_RATE_HZ: 96_000,
  /** Nyquist frequency fs / 2 (Hz) */
  NYQUIST_HZ: 48_000,
  /** Warn when 2*fc + W or fc + W exceeds this fraction of Nyquist */
  NYQUIST_WARNING_RATIO: 0.9,
  /** Default clip duration for synthetic & processed buffers (seconds) */
  DEFAULT_DURATION_SEC: 2.0,
  /** FFT size used for high-resolution spectrum & overlap-add convolution (next pow2 >= 192k) */
  SPECTRUM_FFT_SIZE: 262_144,

  /** Message bandwidth W (Hz) */
  MESSAGE_BW: {
    DEFAULT_HZ: 3_400,
    MIN_HZ: 1_000,
    MAX_HZ: 5_000,
    STEP_HZ: 100,
  },

  /** Carrier frequency fc (Hz) — scaled-down RF representation */
  CARRIER_FREQ: {
    DEFAULT_HZ: 12_000,
    MIN_HZ: 8_000,
    MAX_HZ: 20_000,
    STEP_HZ: 250,
  },

  /** Carrier amplitude Ac (V) */
  CARRIER_AMP: {
    DEFAULT_V: 1.0,
    MIN_V: 0.2,
    MAX_V: 2.0,
    STEP_V: 0.1,
  },

  /** AM modulation index m */
  MOD_INDEX: {
    DEFAULT: 0.65,
    MIN: 0.0,
    MAX: 1.5,
    STEP: 0.05,
    OVERMOD_THRESHOLD: 1.0,
  },

  /** VSB vestige width fa (Hz) */
  VSB_VESTIGE: {
    DEFAULT_HZ: 1_000,
    MIN_HZ: 250,
    MAX_HZ: 3_400,
    STEP_HZ: 50,
    SYMMETRY_TOLERANCE: 0.03,
  },

  /** Pilot carrier ratio alpha = Ap / Ac */
  PILOT_RATIO: {
    DEFAULT: 0.15,
    MIN: 0.0,
    MAX: 0.5,
    STEP: 0.01,
  },

  /** Coherent detector phase error phi (degrees) */
  PHASE_ERROR: {
    DEFAULT_DEG: 0,
    MIN_DEG: 0,
    MAX_DEG: 180,
    STEP_DEG: 1,
    SWEEP_POINTS: 37,
  },

  /** Coherent detector frequency offset delta_f (Hz) */
  FREQ_ERROR: {
    DEFAULT_HZ: 0,
    MIN_HZ: 0,
    MAX_HZ: 500,
    STEP_HZ: 1,
  },

  /**
   * Diode + RC envelope detector time constant (milliseconds).
   * Safe band: MIN_CARRIER_PERIOD_FACTOR / fc <= RC <= sqrt(1 - m^2) / (2 * pi * fm * m).
   */
  DIODE_RC: {
    DEFAULT_MS: 0.15,
    MIN_MS: 0.05,
    MAX_MS: 5.0,
    STEP_MS: 0.05,
    MIN_CARRIER_PERIOD_FACTOR: 3,
    DEFAULT_DIODE_DROP_V: 0.0,
  },

  /** Built-in test message defaults */
  TEST_SIGNALS: {
    SINGLE_TONE_HZ: 1_000,
    SINGLE_TONE_MIN_HZ: 200,
    SINGLE_TONE_MAX_HZ: 4_500,
    SINGLE_TONE_STEP_HZ: 50,
    TWO_TONE_F1_HZ: 800,
    TWO_TONE_F2_HZ: 1_900,
    CHIRP_START_HZ: 300,
    CHIRP_END_HZ: 3_200,
    CHIRP_MOD_HZ: 2.5,
  },

  /** FIR windowed-sinc filter configuration */
  FILTERS: {
    MESSAGE_LPF_TAPS: 255,
    DEMOD_LPF_TAPS: 255,
    PILOT_BPF_TAPS: 511,
    PILOT_BPF_HALF_BW_HZ: 180,
    DC_BLOCK_ALPHA: 0.9992,
    VSB_RESPONSE_POINTS: 512,
  },

  /** Second-order digital PLL defaults for pilot recovery */
  PLL: {
    LOOP_BW_HZ: 120,
    DAMPING_FACTOR: 0.707,
  },

  /** Spectral estimation & bandwidth measurement */
  METRICS: {
    OCCUPIED_BW_POWER_FRACTION: 0.99,
    CARRIER_BIN_INTEGRATION_HZ: 35,
    SPECTRUM_DB_FLOOR: -100,
    EPSILON: 1e-12,
  },

  /** Angle modulation (FM/PM) & Bessel analysis constants */
  ANGLE: {
    BESSEL_SIMPSON_INTERVALS: 2000,
    NBFM_BETA_THRESHOLD: 0.5,
    OCCUPIED_BW_POWER_FRACTION: 0.98,
    HARMONICS_POWER_FRACTION: 0.99,
    BESSEL_LINE_MAX_N: 6,
    MAX_HARMONICS_SEARCH: 500,
    SPECTRUM_PEAK_SEARCH_HZ: 60,
    DEMOD_EDGE_TRIM_SAMPLES: 512,
  },

  /** Noise & SNR Lab defaults */
  NOISE_LAB: {
    CARRIER_FREQ_HZ: 26_000,
    BANDWIDTH_HZ: 3_400,
    CARRIER_AMP_V: 1.0,
    AM_MOD_INDEX: 1.0,
    FM_BETA: 5.0,
    SNR_IN_DB: 20,
    DEFAULT_SEED: 1337,
    BPF_TAPS: 511,
    LPF_TAPS: 1023,
    EDGE_TRIM_SAMPLES: 1024,
    HISTOGRAM_BINS: 60,
    CDF_GRID_POINTS: 1000,
    SWEEP_CLIP_SECONDS: 1.0,
    SWEEP_THRESHOLD_TOLERANCE_DB: 1.0,
    BESSEL_I0_ASYMPTOTIC_THRESHOLD: 50,
    BESSEL_I0_MAX_TERMS: 120,
  },

  /** Superheterodyne Receiver Lab defaults & lecture constants */
  SUPERHET_LAB: {
    stationFreqHz: 12_000,
    ifFreqHz: 6_000,
    conversion: 'up-side' as const,
    rfBandwidthHz: 6_000,
    rfOrder: 2,
    ifBandwidthHz: 7_000,
    ifOrder: 6,
    bandwidthHz: 3_400,
    modIndex: 0.7,
    desiredToneHz: 1_000,
    interfererToneHz: 1_700,
    imageAmpRatio: 1,
    adjacentOffsetHz: 8_000,
    adjacentAmpRatio: 1,
    agcTauSec: 0.1,
    agcRefLevel: 1,
    AM_BAND: { low: 550e3, high: 1600e3 },
    AM_IF: 455e3,
    LECTURE_EXAMPLE: { fc: 850e3, ifHz: 455e3 },
    MIXER_GAIN: 2.0,
    AGC_TRIM_TAUS: 4,
    MIN_ENVELOPE_EPS: 1e-9,
    MIN_POWER_EPS: 1e-30,
    MIN_TRANSFER_EPS: 1e-15,
  },

  /** FDM Telephony defaults & lecture hierarchy parameters */
  FDM_LAB: {
    VOICE_RATE_HZ: 8_192,
    VOICE_FFT_SIZE: 8_192,
    GROUP_FS_HZ: 262_144,
    GROUP_FFT_SIZE: 262_144,
    SUPERGROUP_FS_HZ: 2_097_152,
    SUPERGROUP_FFT_SIZE: 2_097_152,
    CLIP_DURATION_SEC: 1.0,
    SLOT_WIDTH_HZ: 4_000,
    VOICE_LOW_HZ: 300,
    VOICE_HIGH_HZ: 3_400,
    NUM_GROUP_CHANNELS: 12,
    NUM_SUPERGROUP_GROUPS: 5,
    GROUP_LOW_HZ: 60_000,
    GROUP_HIGH_HZ: 108_000,
    LSB_CARRIER_TOP_HZ: 108_000,
    USB_CARRIER_TOP_HZ: 104_000,
    SUPERGROUP_BASE_CARRIER_HZ: 420_000,
    SUPERGROUP_CARRIER_STEP_HZ: 48_000,
    SUPERGROUP_LOW_HZ: 312_000,
    SUPERGROUP_HIGH_HZ: 552_000,
    SAMPLE_CHANNEL_INDICES: [0, 24, 59] as readonly number[],
    POWER_EPS: 1e-30,
    CHANNEL_BPF_TAPS: 511,
    DEMOD_LPF_TAPS: 511,
    EDGE_TRIM_SAMPLES: 512,
  },

  /** FM Stereo MPX defaults */
  STEREO_LAB: {
    AUDIO_RATE_HZ: 32_768,
    AUDIO_FFT_SIZE: 32_768,
    COMPOSITE_RATE_HZ: 262_144,
    COMPOSITE_FFT_SIZE: 262_144,
    AUDIO_BW_HZ: 15_000,
    PILOT_FREQ_HZ: 19_000,
    PILOT_BPF_HALF_BW_HZ: 100,
    SUBCARRIER_FREQ_HZ: 38_000,
    SUBCARRIER_BPF_HALF_BW_HZ: 1_000,
    DIFF_BAND_LOW_HZ: 23_000,
    DIFF_BAND_HIGH_HZ: 53_000,
    DEFAULT_PILOT_AMP: 0.1,
    PILOT_DETECT_THRESHOLD: 0.02,
    PEAK_NORM_LEVEL: 0.45,
    EDGE_TRIM_SAMPLES: 2048,
    POWER_EPS: 1e-30,
  },

  /** Quadrature Amplitude Modulation (QAM / QCM) defaults */
  QAM_LAB: {
    CARRIER_FREQ_HZ: 12_000,
    CARRIER_AMP_V: 1.0,
    BANDWIDTH_HZ: 3_400,
    PHASE_ERROR_RAD: 0,
    LPF_TAPS: 511,
    EDGE_TRIM_SAMPLES: 512,
  },

  /** UI & Audio defaults */
  UI: {
    TIME_WINDOW_DEFAULT_MS: 10,
    TIME_WINDOW_MIN_MS: 2,
    TIME_WINDOW_MAX_MS: 50,
    DEBOUNCE_MS: 24,
    MAX_TIME_PLOT_POINTS: 4_000,
    MAX_SPECTRUM_PLOT_POINTS: 3_200,
    AUDIO_PLAYBACK_GAIN: 0.35,
    SPARKLINE_POINTS: 160,
  },
} as const;
