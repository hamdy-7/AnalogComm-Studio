import { SIMULATION_CONFIG } from '../config/simulationConfig';
import type { Signal, TestMessageId } from '../dsp/types';

/**
 * Generates a pure single-tone cosine message:
 *   x(t) = cos(2 * pi * fm * t)
 */
export function generateSingleTone(
  freqHz: number = SIMULATION_CONFIG.TEST_SIGNALS.SINGLE_TONE_HZ,
  durationSec: number = SIMULATION_CONFIG.DEFAULT_DURATION_SEC,
  sampleRate: number = SIMULATION_CONFIG.SAMPLE_RATE_HZ,
): Signal {
  const n = Math.floor(durationSec * sampleRate);
  const samples = new Float64Array(n);
  const omega = (2 * Math.PI * freqHz) / sampleRate;
  for (let i = 0; i < n; i++) {
    samples[i] = Math.cos(omega * i);
  }
  return {
    samples,
    sampleRate,
    meta: {
      label: `Single Tone (${freqHz} Hz)`,
      bandwidthHz: freqHz,
    },
  };
}

/**
 * Generates a normalized two-tone test message:
 *   x(t) = 0.5 * cos(2*pi*f1*t) + 0.5 * cos(2*pi*f2*t)
 */
export function generateTwoTone(
  f1Hz: number = SIMULATION_CONFIG.TEST_SIGNALS.TWO_TONE_F1_HZ,
  f2Hz: number = SIMULATION_CONFIG.TEST_SIGNALS.TWO_TONE_F2_HZ,
  durationSec: number = SIMULATION_CONFIG.DEFAULT_DURATION_SEC,
  sampleRate: number = SIMULATION_CONFIG.SAMPLE_RATE_HZ,
): Signal {
  const n = Math.floor(durationSec * sampleRate);
  const samples = new Float64Array(n);
  const w1 = (2 * Math.PI * f1Hz) / sampleRate;
  const w2 = (2 * Math.PI * f2Hz) / sampleRate;
  for (let i = 0; i < n; i++) {
    samples[i] = 0.5 * Math.cos(w1 * i) + 0.5 * Math.cos(w2 * i);
  }
  return {
    samples,
    sampleRate,
    meta: {
      label: `Two-Tone (${f1Hz} + ${f2Hz} Hz)`,
      bandwidthHz: Math.max(f1Hz, f2Hz),
    },
  };
}

/**
 * Generates a speech-like formant chirp sweep with syllabic amplitude envelope:
 *   - Linear/oscillating fundamental pitch sweep (300 -> 3200 Hz) + 2nd harmonic formant
 *   - Syllabic AM envelope at 2.5 Hz so time-domain & diode-RC tracking dynamics are clear
 */
export function generateSpeechChirp(
  durationSec: number = SIMULATION_CONFIG.DEFAULT_DURATION_SEC,
  sampleRate: number = SIMULATION_CONFIG.SAMPLE_RATE_HZ,
): Signal {
  const n = Math.floor(durationSec * sampleRate);
  const samples = new Float64Array(n);
  const { CHIRP_START_HZ, CHIRP_END_HZ, CHIRP_MOD_HZ } = SIMULATION_CONFIG.TEST_SIGNALS;
  const fSpan = CHIRP_END_HZ - CHIRP_START_HZ;

  let phase = 0;
  let maxVal = 0;

  for (let i = 0; i < n; i++) {
    const t = i / sampleRate;
    const sweepRatio = 0.5 * (1 - Math.cos((2 * Math.PI * t) / durationSec));
    const instFreq = CHIRP_START_HZ + fSpan * sweepRatio;
    phase += (2 * Math.PI * instFreq) / sampleRate;

    // Syllabic speech-like amplitude contour (0.35 .. 1.0)
    const syllabic = 0.65 + 0.35 * Math.sin(2 * Math.PI * CHIRP_MOD_HZ * t);
    const val = syllabic * (0.72 * Math.sin(phase) + 0.28 * Math.sin(0.5 * phase + 0.6));
    samples[i] = val;
    if (Math.abs(val) > maxVal) maxVal = Math.abs(val);
  }

  if (maxVal > 1e-12) {
    for (let i = 0; i < n; i++) samples[i] /= maxVal;
  }

  return {
    samples,
    sampleRate,
    meta: {
      label: 'Speech-Like Chirp Sweep',
      bandwidthHz: CHIRP_END_HZ,
    },
  };
}

export function createBuiltInMessage(
  id: Exclude<TestMessageId, 'custom'>,
  singleToneFreqHz: number = SIMULATION_CONFIG.TEST_SIGNALS.SINGLE_TONE_HZ,
): Signal {
  switch (id) {
    case 'single-tone':
      return generateSingleTone(singleToneFreqHz);
    case 'two-tone':
      return generateTwoTone();
    case 'speech-chirp':
      return generateSpeechChirp();
  }
}
