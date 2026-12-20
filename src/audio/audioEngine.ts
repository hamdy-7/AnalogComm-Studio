import { SIMULATION_CONFIG } from '../config/simulationConfig';
import type { Signal } from '../dsp/types';

export type PlaybackTrack = 'original' | 'modulated' | 'recovered';

/**
 * Client-side Web Audio API engine running internally at fs = 96 kHz.
 * Handles 96 kHz AudioBuffer creation, click-free playback, WAV/audio file upload
 * with resampling, and live microphone recording.
 */
class AudioEngine {
  private ctx: AudioContext | null = null;
  private activeSource: AudioBufferSourceNode | null = null;
  private onEndedCallback: (() => void) | null = null;

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      try {
        this.ctx = new AudioCtx({ sampleRate: SIMULATION_CONFIG.SAMPLE_RATE_HZ });
      } catch {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public stop(): void {
    if (this.activeSource) {
      try {
        this.activeSource.onended = null;
        this.activeSource.stop();
        this.activeSource.disconnect();
      } catch {
        // Ignore already-stopped source
      }
      this.activeSource = null;
    }
    this.onEndedCallback?.();
    this.onEndedCallback = null;
  }

  public playSamples(
    samples: Float32Array,
    sampleRate: number = SIMULATION_CONFIG.SAMPLE_RATE_HZ,
    onEnded?: () => void,
  ): void {
    this.stop();
    const ctx = this.ensureContext();
    const buffer = ctx.createBuffer(1, samples.length, sampleRate);
    const channel = buffer.getChannelData(0);
    channel.set(samples);

    // Apply short 8 ms fade-in / fade-out to avoid speaker clicks
    const fadeSamples = Math.min(Math.floor(sampleRate * 0.008), Math.floor(samples.length / 4));
    for (let i = 0; i < fadeSamples; i++) {
      const ramp = i / fadeSamples;
      channel[i] *= ramp;
      channel[samples.length - 1 - i] *= ramp;
    }

    const gainNode = ctx.createGain();
    gainNode.gain.value = SIMULATION_CONFIG.UI.AUDIO_PLAYBACK_GAIN;

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(gainNode);
    gainNode.connect(ctx.destination);

    this.onEndedCallback = onEnded ?? null;
    source.onended = () => {
      if (this.activeSource === source) {
        this.activeSource = null;
        this.onEndedCallback?.();
        this.onEndedCallback = null;
      }
    };

    this.activeSource = source;
    source.start();
  }

  /**
   * Decodes an uploaded audio file (WAV, MP3, OGG, FLAC, etc.) and resamples
   * to a 2.0 s mono Signal at fs = 96 kHz.
   */
  public async loadAudioFile(file: File): Promise<Signal> {
    const ctx = this.ensureContext();
    const arrayBuffer = await file.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arrayBuffer);

    // Mix down to mono
    const mono = new Float64Array(decoded.length);
    for (let c = 0; c < decoded.numberOfChannels; c++) {
      const chData = decoded.getChannelData(c);
      for (let i = 0; i < decoded.length; i++) {
        mono[i] += chData[i] / decoded.numberOfChannels;
      }
    }

    return resampleAndFitDuration(
      mono,
      decoded.sampleRate,
      SIMULATION_CONFIG.DEFAULT_DURATION_SEC,
      SIMULATION_CONFIG.SAMPLE_RATE_HZ,
      `File: ${file.name}`,
    );
  }

  /**
   * Records microphone audio for `durationSec` seconds and resamples to 96 kHz.
   */
  public async recordMicrophone(
    durationSec: number = SIMULATION_CONFIG.DEFAULT_DURATION_SEC,
  ): Promise<Signal> {
    const ctx = this.ensureContext();
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const source = ctx.createMediaStreamSource(stream);
    const bufferSize = 4096;
    const processor = ctx.createScriptProcessor(bufferSize, 1, 1);
    const chunks: Float32Array[] = [];
    const targetInputSamples = Math.ceil(durationSec * ctx.sampleRate);
    let captured = 0;

    return new Promise<Signal>((resolve, reject) => {
      const cleanup = () => {
        processor.disconnect();
        source.disconnect();
        stream.getTracks().forEach((t) => t.stop());
      };

      processor.onaudioprocess = (e) => {
        const input = e.inputBuffer.getChannelData(0);
        chunks.push(new Float32Array(input));
        captured += input.length;
        if (captured >= targetInputSamples) {
          cleanup();
          const merged = new Float64Array(captured);
          let offset = 0;
          for (const chunk of chunks) {
            merged.set(chunk, offset);
            offset += chunk.length;
          }
          resolve(
            resampleAndFitDuration(
              merged.subarray(0, targetInputSamples),
              ctx.sampleRate,
              durationSec,
              SIMULATION_CONFIG.SAMPLE_RATE_HZ,
              'Microphone Recording (2.0 s)',
            ),
          );
        }
      };

      try {
        source.connect(processor);
        processor.connect(ctx.destination);
      } catch (err) {
        cleanup();
        reject(err);
      }
    });
  }
}

function resampleAndFitDuration(
  input: Float64Array,
  inputRate: number,
  targetDurationSec: number,
  targetRate: number,
  label: string,
): Signal {
  const targetLen = Math.floor(targetDurationSec * targetRate);
  const resampled = new Float64Array(targetLen);
  const ratio = inputRate / targetRate;
  const maxAvailable = Math.min(targetLen, Math.floor(input.length / ratio));

  let peak = 0;
  for (let i = 0; i < maxAvailable; i++) {
    const srcPos = i * ratio;
    const i0 = Math.floor(srcPos);
    const i1 = Math.min(input.length - 1, i0 + 1);
    const frac = srcPos - i0;
    const val = input[i0] * (1 - frac) + input[i1] * frac;
    resampled[i] = val;
    if (Math.abs(val) > peak) peak = Math.abs(val);
  }

  if (peak > 1e-6) {
    for (let i = 0; i < maxAvailable; i++) {
      resampled[i] /= peak;
    }
  }

  return {
    samples: resampled,
    sampleRate: targetRate,
    meta: { label },
  };
}

export const audioEngine = new AudioEngine();
