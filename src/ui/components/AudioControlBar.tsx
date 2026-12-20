import React, { useRef, useState } from 'react';
import { Mic, Play, Square, Upload, Volume2 } from 'lucide-react';
import { audioEngine, type PlaybackTrack } from '../../audio/audioEngine';
import { SIMULATION_CONFIG } from '../../config/simulationConfig';
import type { Signal, TestMessageId } from '../../dsp/types';
import { ParamSlider } from './ParamSlider';

interface AudioControlBarProps {
  sourceId: TestMessageId;
  onSelectSource: (id: Exclude<TestMessageId, 'custom'>) => void;
  singleToneFreqHz: number;
  onSingleToneFreqChange: (hz: number) => void;
  customLabel?: string;
  onCustomSignalLoaded: (sig: Signal) => void;
  audioBuffers?: {
    original: Float32Array;
    modulated: Float32Array;
    recovered?: Float32Array;
  };
  showRecoveredButton?: boolean;
}

export const AudioControlBar: React.FC<AudioControlBarProps> = ({
  sourceId,
  onSelectSource,
  singleToneFreqHz,
  onSingleToneFreqChange,
  customLabel,
  onCustomSignalLoaded,
  audioBuffers,
  showRecoveredButton = false,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [playingTrack, setPlayingTrack] = useState<PlaybackTrack | null>(null);
  const [recording, setRecording] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);

  const handlePlay = (track: PlaybackTrack) => {
    if (!audioBuffers) return;
    const buf =
      track === 'original'
        ? audioBuffers.original
        : track === 'modulated'
          ? audioBuffers.modulated
          : audioBuffers.recovered;
    if (!buf) return;

    if (playingTrack === track) {
      audioEngine.stop();
      setPlayingTrack(null);
      return;
    }

    setPlayingTrack(track);
    audioEngine.playSamples(buf, SIMULATION_CONFIG.SAMPLE_RATE_HZ, () => {
      setPlayingTrack(null);
    });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAudioError(null);
    try {
      const sig = await audioEngine.loadAudioFile(file);
      onCustomSignalLoaded(sig);
    } catch {
      setAudioError('Could not decode audio file.');
    }
    e.target.value = '';
  };

  const handleRecordMic = async () => {
    if (recording) return;
    setAudioError(null);
    setRecording(true);
    try {
      const sig = await audioEngine.recordMicrophone(
        SIMULATION_CONFIG.DEFAULT_DURATION_SEC,
      );
      onCustomSignalLoaded(sig);
    } catch {
      setAudioError('Microphone access denied or unavailable.');
    } finally {
      setRecording(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
          Message Source x(t)
        </span>
        <span className="text-[10px] font-mono text-slate-500">2.0 s @ 96 kHz</span>
      </div>

      <div className="grid grid-cols-3 gap-1.5">
        {(
          [
            { id: 'single-tone', label: 'Single Tone' },
            { id: 'two-tone', label: 'Two-Tone' },
            { id: 'speech-chirp', label: 'Speech Chirp' },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelectSource(item.id)}
            className={`px-2 py-1.5 rounded-lg text-[11px] font-medium border transition ${
              sourceId === item.id
                ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/45 shadow-sm'
                : 'bg-canvas text-slate-300 border-borderline hover:border-slate-500'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {sourceId === 'single-tone' && (
        <ParamSlider
          label="Tone Frequency fm"
          value={singleToneFreqHz}
          min={SIMULATION_CONFIG.TEST_SIGNALS.SINGLE_TONE_MIN_HZ}
          max={SIMULATION_CONFIG.TEST_SIGNALS.SINGLE_TONE_MAX_HZ}
          step={SIMULATION_CONFIG.TEST_SIGNALS.SINGLE_TONE_STEP_HZ}
          unit="Hz"
          precision={0}
          accent="cyan"
          onChange={onSingleToneFreqChange}
        />
      )}

      <div className="flex gap-1.5">
        <input
          ref={fileInputRef}
          type="file"
          accept="audio/*"
          className="hidden"
          onChange={handleFileChange}
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-canvas border border-borderline hover:border-cyan-500/50 text-[11px] font-medium text-slate-200 transition"
        >
          <Upload className="w-3.5 h-3.5 text-cyan-400" />
          Upload Audio
        </button>
        <button
          type="button"
          onClick={handleRecordMic}
          disabled={recording}
          className={`flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-medium transition ${
            recording
              ? 'bg-rose-500/20 border-rose-500 text-rose-300 animate-pulse'
              : 'bg-canvas border-borderline hover:border-rose-500/50 text-slate-200'
          }`}
        >
          <Mic className="w-3.5 h-3.5 text-rose-400" />
          {recording ? 'Recording 2s…' : 'Record Mic'}
        </button>
      </div>

      {sourceId === 'custom' && customLabel && (
        <div className="px-2.5 py-1 rounded bg-cyan-500/10 border border-cyan-500/25 text-[11px] font-mono text-cyan-300 truncate">
          Active: {customLabel}
        </div>
      )}

      {audioError && (
        <div className="px-2.5 py-1 rounded bg-rose-500/10 border border-rose-500/30 text-[11px] text-rose-300">
          {audioError}
        </div>
      )}

      {/* Playback controls */}
      <div className="pt-2 border-t border-borderline space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
            <Volume2 className="w-3.5 h-3.5 text-emerald-400" /> Audio Listen
          </span>
          {playingTrack && (
            <button
              type="button"
              onClick={() => {
                audioEngine.stop();
                setPlayingTrack(null);
              }}
              className="text-[10px] font-mono text-rose-300 hover:text-rose-200 flex items-center gap-1"
            >
              <Square className="w-2.5 h-2.5 fill-current" /> Stop
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            disabled={!audioBuffers}
            onClick={() => handlePlay('original')}
            className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium border transition ${
              playingTrack === 'original'
                ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                : 'bg-elevated/70 border-borderline text-slate-200 hover:border-cyan-500/50'
            }`}
          >
            <Play className="w-3 h-3 fill-current text-cyan-400" />
            Play Original
          </button>

          {showRecoveredButton ? (
            <button
              type="button"
              disabled={!audioBuffers?.recovered}
              onClick={() => handlePlay('recovered')}
              className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium border transition ${
                playingTrack === 'recovered'
                  ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                  : 'bg-elevated/70 border-borderline text-slate-200 hover:border-emerald-500/50'
              }`}
            >
              <Play className="w-3 h-3 fill-current text-emerald-400" />
              Play Recovered
            </button>
          ) : (
            <button
              type="button"
              disabled={!audioBuffers}
              onClick={() => handlePlay('modulated')}
              className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium border transition ${
                playingTrack === 'modulated'
                  ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                  : 'bg-elevated/70 border-borderline text-slate-200 hover:border-amber-500/50'
              }`}
            >
              <Play className="w-3 h-3 fill-current text-amber-400" />
              Play Modulated
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
