import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { AppWindowProps } from '@/core/contracts';
import { useDesktopStore } from '@/core/services/desktopStore';
import { useWmStore } from '@/core/wm/store';
import { CAELESTIA_PLAYLIST } from '@/shell/drawers/Dashboard';
import './music.css';

// Authentic 8-stop Cava gradient from ~/.config/cava/config
const CAVA_GRADIENT_STOPS = [
  '#94f2d1',
  '#a1eedc',
  '#95eadd',
  '#72d8cf',
  '#56cecd',
  '#84dbdd',
  '#5bd0df',
  '#c6c177',
] as const;

// Track-specific ambient/lo-fi Rhodes chord voicings (MIDI notes)
const TRACK_PROGRESSIONS: number[][][] = [
  // 0: Hoenn Waterfall (Lofi Maj7 / Min9)
  [
    [53, 60, 64, 67, 71],
    [52, 59, 62, 66, 71],
    [50, 57, 60, 64, 67],
    [48, 55, 59, 62, 67],
  ],
  // 1: Iron Crown Protocol (Synthwave Minor)
  [
    [45, 52, 57, 60, 64],
    [41, 48, 53, 57, 60],
    [43, 50, 55, 59, 62],
    [40, 47, 52, 55, 59],
  ],
  // 2: Emerald Canopy Nocturne (Dorian Pads)
  [
    [50, 57, 62, 65, 69],
    [48, 55, 60, 64, 67],
    [46, 53, 58, 62, 65],
    [45, 52, 57, 60, 64],
  ],
  // 3: Solar Flare Overclock (Upbeat Pentatonic)
  [
    [48, 55, 60, 64, 67],
    [55, 62, 67, 71, 74],
    [57, 64, 69, 72, 76],
    [53, 60, 65, 69, 72],
  ],
];

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function formatDuration(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

type RepeatMode = 'off' | 'all' | 'one';
type CavaMode = 'bars' | 'mirrored';

interface AudioEngine {
  ctx: AudioContext;
  masterGain: GainNode;
  filter: BiquadFilterNode;
  analyser: AnalyserNode;
  freqData: Uint8Array<ArrayBuffer>;
}

export const MusicApp: React.FC<AppWindowProps> = ({ windowId }) => {
  const setWindowTitle = useWmStore((s) => s.setWindowTitle);

  const musicPlaying = useDesktopStore((s) => s.musicPlaying);
  const musicTrackIndex = useDesktopStore((s) => s.musicTrackIndex);
  const musicProgressSec = useDesktopStore((s) => s.musicProgressSec);
  const volume = useDesktopStore((s) => s.volume);
  const muted = useDesktopStore((s) => s.muted);
  const reducedMotion = useDesktopStore((s) => s.shell.reducedMotion);
  const lowPerformanceMode = useDesktopStore((s) => s.shell.lowPerformanceMode);
  const visualiserBars = useDesktopStore((s) => s.shell.visualiserBars);

  const setMusicPlaying = useDesktopStore((s) => s.setMusicPlaying);
  const setMusicTrack = useDesktopStore((s) => s.setMusicTrack);
  const setMusicProgress = useDesktopStore((s) => s.setMusicProgress);
  const setVolume = useDesktopStore((s) => s.setVolume);
  const toggleMute = useDesktopStore((s) => s.toggleMute);

  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<RepeatMode>('all');
  const [cavaMode, setCavaMode] = useState<CavaMode>('bars');
  const [audioStatus, setAudioStatus] = useState<'idle' | 'synth' | 'fallback'>('idle');

  const trackCount = CAELESTIA_PLAYLIST.length;
  const safeIdx = ((musicTrackIndex % trackCount) + trackCount) % trackCount;
  const currentTrack = CAELESTIA_PLAYLIST[safeIdx];
  const barCount = Math.min(64, Math.max(24, visualiserBars || 60));

  const engineRef = useRef<AudioEngine | null>(null);
  const schedulerRef = useRef<number | null>(null);
  const stepCountRef = useRef(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const barsRef = useRef<Float32Array>(new Float32Array(64));
  const peaksRef = useRef<Float32Array>(new Float32Array(64));

  useEffect(() => {
    setWindowTitle(windowId, `${currentTrack.title} — Music & Cava`);
  }, [currentTrack.title, setWindowTitle, windowId]);

  const ensureAudioEngine = useCallback((): AudioEngine | null => {
    if (engineRef.current) return engineRef.current;
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) {
      setAudioStatus('fallback');
      return null;
    }
    try {
      const ctx = new AudioCtx();
      const masterGain = ctx.createGain();
      const filter = ctx.createBiquadFilter();
      const analyser = ctx.createAnalyser();

      filter.type = 'lowpass';
      filter.frequency.value = 1850;
      filter.Q.value = 0.7;

      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.8;

      const state = useDesktopStore.getState();
      masterGain.gain.value = state.muted ? 0 : state.volume * 0.32;

      filter.connect(masterGain);
      masterGain.connect(analyser);
      analyser.connect(ctx.destination);

      const freqData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      engineRef.current = { ctx, masterGain, filter, analyser, freqData };
      return engineRef.current;
    } catch {
      setAudioStatus('fallback');
      return null;
    }
  }, []);

  // Sync GainNode with volume / muted changes
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    try {
      const target = muted ? 0 : volume * 0.32;
      engine.masterGain.gain.setTargetAtTime(target, engine.ctx.currentTime, 0.04);
    } catch {
      // Ignore audio timing edge cases
    }
  }, [muted, volume]);

  // Procedural Rhodes-like synth scheduler when playing
  useEffect(() => {
    if (schedulerRef.current !== null) {
      window.clearInterval(schedulerRef.current);
      schedulerRef.current = null;
    }

    if (!musicPlaying) {
      setAudioStatus('idle');
      return;
    }

    const engine = ensureAudioEngine();
    if (!engine) {
      setAudioStatus('fallback');
      return;
    }

    if (engine.ctx.state === 'suspended') {
      engine.ctx.resume().catch(() => {});
    }
    setAudioStatus(engine.ctx.state === 'running' ? 'synth' : 'fallback');

    const chords = TRACK_PROGRESSIONS[safeIdx % TRACK_PROGRESSIONS.length];
    const beatMs = Math.max(220, Math.round((60 / currentTrack.bpm) * 1000 * 0.5)); // eighth-note pulse

    const triggerVoice = (
      freq: number,
      type: OscillatorType,
      durationSec: number,
      peakGain: number,
      detuneCents = 0,
    ) => {
      try {
        const now = engine.ctx.currentTime;
        const osc = engine.ctx.createOscillator();
        const env = engine.ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, now);
        if (detuneCents !== 0) osc.detune.setValueAtTime(detuneCents, now);

        env.gain.setValueAtTime(0.0001, now);
        env.gain.exponentialRampToValueAtTime(peakGain, now + 0.025);
        env.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

        osc.connect(env);
        env.connect(engine.filter);
        osc.start(now);
        osc.stop(now + durationSec + 0.03);
      } catch {
        // Ignore headless audio restrictions
      }
    };

    const tickSynth = () => {
      if (engine.ctx.state === 'suspended') {
        engine.ctx.resume().catch(() => {});
      }
      setAudioStatus(engine.ctx.state === 'running' ? 'synth' : 'fallback');
      if (engine.ctx.state !== 'running') return;

      const step = stepCountRef.current++;
      const chordIdx = Math.floor(step / 8) % chords.length;
      const chord = chords[chordIdx];

      // On bar downbeat: warm Rhodes pad + soft sub bass
      if (step % 8 === 0) {
        triggerVoice(midiToHz(chord[0] - 12), 'sine', (beatMs / 1000) * 6.5, 0.24);
        for (let i = 1; i < chord.length; i++) {
          triggerVoice(midiToHz(chord[i]), 'triangle', (beatMs / 1000) * 7.2, 0.085, i % 2 === 0 ? 4 : -4);
        }
      }

      // Gentle arpeggio notes synced to eighth-note pulse
      if (step % 2 === 0 || step % 8 === 5) {
        const arpMidi = chord[1 + (step % (chord.length - 1))] + (step % 16 >= 12 ? 12 : 0);
        triggerVoice(midiToHz(arpMidi), 'sine', (beatMs / 1000) * 1.9, 0.065);
      }
    };

    tickSynth();
    schedulerRef.current = window.setInterval(tickSynth, beatMs);

    return () => {
      if (schedulerRef.current !== null) {
        window.clearInterval(schedulerRef.current);
        schedulerRef.current = null;
      }
    };
  }, [currentTrack.bpm, ensureAudioEngine, musicPlaying, safeIdx]);

  // Cleanup AudioContext on unmount
  useEffect(() => {
    return () => {
      if (schedulerRef.current !== null) {
        window.clearInterval(schedulerRef.current);
      }
      if (engineRef.current) {
        engineRef.current.ctx.close().catch(() => {});
        engineRef.current = null;
      }
    };
  }, []);

  // Fallback progress ticker only if Dashboard drawer isn't mounted (e.g. isolated unit tests)
  useEffect(() => {
    if (!musicPlaying) return;
    if (typeof document !== 'undefined' && document.querySelector('[data-testid="dashboard-drawer"]')) {
      return;
    }
    const timer = window.setInterval(() => {
      const st = useDesktopStore.getState();
      if (!st.musicPlaying) return;
      const trk = CAELESTIA_PLAYLIST[st.musicTrackIndex % trackCount];
      if (st.musicProgressSec + 1 >= trk.durationSec) {
        if (repeat === 'one') {
          st.setMusicProgress(0);
        } else {
          const next = shuffle
            ? Math.floor(Math.random() * trackCount)
            : (st.musicTrackIndex + 1) % trackCount;
          st.setMusicTrack(next);
        }
      } else {
        st.setMusicProgress(st.musicProgressSec + 1);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [musicPlaying, repeat, shuffle, trackCount]);

  // 60-bar Cava Canvas Renderer
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let rafId = 0;
    let lastDraw = 0;
    const minIntervalMs = reducedMotion ? 250 : lowPerformanceMode ? 50 : 16;

    const resizeCanvas = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(160, Math.floor(parent.clientWidth));
      const h = Math.max(120, Math.floor(parent.clientHeight));
      if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
      }
    };

    resizeCanvas();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resizeCanvas) : null;
    if (ro && canvas.parentElement) ro.observe(canvas.parentElement);

    const drawFrame = (nowMs: number) => {
      if (nowMs - lastDraw >= minIntervalMs) {
        lastDraw = nowMs;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const w = canvas.width;
          const h = canvas.height;
          ctx.clearRect(0, 0, w, h);

          // Read real FFT if AudioContext is running & outputting energy, else procedural BPM spectrum
          let hasLiveFft = false;
          const engine = engineRef.current;
          if (musicPlaying && engine && engine.ctx.state === 'running') {
            engine.analyser.getByteFrequencyData(engine.freqData);
            let sum = 0;
            for (let i = 0; i < 48; i++) sum += engine.freqData[i];
            hasLiveFft = sum > 24;
          }

          const t = nowMs * 0.001;
          const bpmFreq = currentTrack.bpm / 60;
          const bars = barsRef.current;
          const peaks = peaksRef.current;

          for (let i = 0; i < barCount; i++) {
            let target = 0.04;
            if (musicPlaying) {
              if (hasLiveFft && engine) {
                const bin = Math.min(
                  engine.freqData.length - 1,
                  Math.floor((i / barCount) * 48),
                );
                const fftVal = engine.freqData[bin] / 255;
                // Gentle harmonic lift in upper bands so high bars stay expressive
                const shape = 0.14 * Math.abs(Math.sin(t * bpmFreq * 1.4 + i * 0.28));
                target = Math.min(0.96, Math.max(0.08, fftVal * 0.92 + shape));
              } else {
                const bass = Math.exp(-i / 14) * (0.45 + 0.35 * Math.abs(Math.sin(t * bpmFreq * Math.PI)));
                const mid =
                  Math.exp(-Math.pow((i - barCount * 0.42) / 14, 2)) *
                  (0.32 + 0.35 * Math.abs(Math.cos(t * bpmFreq * 2.1 + i * 0.22)));
                const high =
                  0.18 * Math.abs(Math.sin(t * 3.7 + i * 0.55)) +
                  0.12 * Math.abs(Math.cos(t * 2.3 - i * 0.31));
                target = Math.min(0.95, Math.max(0.08, bass + mid + high));
              }
            } else {
              target = 0.03 + 0.02 * Math.sin(t * 1.1 + i * 0.25);
            }

            if (reducedMotion) {
              bars[i] = target;
              peaks[i] = target;
            } else {
              bars[i] += (target - bars[i]) * 0.28;
              if (bars[i] >= peaks[i]) {
                peaks[i] = bars[i];
              } else {
                peaks[i] = Math.max(bars[i], peaks[i] - 0.012);
              }
            }
          }

          // Build Cava 8-stop vertical gradient
          const grad = ctx.createLinearGradient(0, h, 0, 0);
          CAVA_GRADIENT_STOPS.forEach((hex, idx) => {
            grad.addColorStop(idx / (CAVA_GRADIENT_STOPS.length - 1), hex);
          });

          const slotW = w / barCount;
          const barW = Math.max(2, slotW * 0.68);
          const padX = (slotW - barW) * 0.5;
          const capH = Math.max(2, Math.round(h * 0.018));

          ctx.fillStyle = grad;

          for (let i = 0; i < barCount; i++) {
            const x = i * slotW + padX;
            const amp = bars[i];
            const peak = peaks[i];
            const r = Math.min(barW * 0.45, 4);

            if (cavaMode === 'mirrored') {
              const halfH = Math.max(4, amp * (h * 0.46));
              const centerY = h * 0.5;
              ctx.beginPath();
              ctx.roundRect(x, centerY - halfH, barW, halfH * 2, r);
              ctx.fill();

              const peakHalf = Math.max(4, peak * (h * 0.46));
              ctx.fillStyle = '#c6c177';
              ctx.fillRect(x, centerY - peakHalf - capH - 2, barW, capH);
              ctx.fillRect(x, centerY + peakHalf + 2, barW, capH);
              ctx.fillStyle = grad;
            } else {
              const barH = Math.max(4, amp * (h - 14));
              const y = h - barH;
              ctx.beginPath();
              ctx.roundRect(x, y, barW, barH, [r, r, 0, 0]);
              ctx.fill();

              const peakY = Math.max(2, h - peak * (h - 14) - capH - 3);
              ctx.fillStyle = '#c6c177';
              ctx.fillRect(x, peakY, barW, capH);
              ctx.fillStyle = grad;
            }
          }
        }
      }

      if (!reducedMotion) {
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };

    rafId = window.requestAnimationFrame(drawFrame);
    return () => {
      window.cancelAnimationFrame(rafId);
      ro?.disconnect();
    };
  }, [barCount, cavaMode, currentTrack.bpm, lowPerformanceMode, musicPlaying, reducedMotion]);

  const handleTogglePlay = () => {
    const next = !musicPlaying;
    if (next) {
      const engine = ensureAudioEngine();
      if (engine && engine.ctx.state === 'suspended') {
        engine.ctx.resume().catch(() => {});
      }
    }
    setMusicPlaying(next);
  };

  const stepTrack = (delta: number) => {
    const next =
      shuffle && delta > 0
        ? (safeIdx + 1 + Math.floor(Math.random() * Math.max(1, trackCount - 1))) % trackCount
        : (safeIdx + delta + trackCount) % trackCount;
    setMusicTrack(next);
  };

  const cycleRepeat = () => {
    setRepeat((prev) => (prev === 'off' ? 'all' : prev === 'all' ? 'one' : 'off'));
  };

  return (
    <div className="music-app" data-testid="music-app">
      <header className="music-header">
        <div className="music-header-title">
          <span className="music-badge-icon">
            <span className="material-icon filled" style={{ fontSize: 20 }}>
              graphic_eq
            </span>
          </span>
          <div>
            <div style={{ fontSize: 15, fontWeight: 700 }}>Music &amp; Cava</div>
            <div style={{ fontSize: 11.5, color: 'var(--m3-on-surface-variant)' }}>
              Offline Web Audio Synth · {barCount}-bar Cava Spectrum
            </div>
          </div>
        </div>

        <div className="music-mode-pills" role="group" aria-label="Cava visualizer mode">
          <button
            type="button"
            className="music-pill-btn"
            data-active={cavaMode === 'bars' ? 'true' : 'false'}
            onClick={() => setCavaMode('bars')}
          >
            Bars
          </button>
          <button
            type="button"
            className="music-pill-btn"
            data-active={cavaMode === 'mirrored' ? 'true' : 'false'}
            onClick={() => setCavaMode('mirrored')}
          >
            Mirrored
          </button>
        </div>
      </header>

      <div className="music-body">
        <div className="music-stage">
          <section className="music-now-card">
            <div className="music-cover-wrap">
              <img src={currentTrack.cover} alt={currentTrack.title} className="music-cover-img" />
            </div>
            <div className="music-track-meta">
              <h1 className="music-track-title">{currentTrack.title}</h1>
              <div className="music-track-artist">{currentTrack.artist}</div>
              <div className="music-track-sub">
                <span>{currentTrack.album}</span>
                <span>•</span>
                <span>{currentTrack.bpm} BPM</span>
                <span>•</span>
                <span>
                  {!musicPlaying
                    ? musicProgressSec > 0
                      ? 'Paused'
                      : 'Ready'
                    : audioStatus === 'synth'
                      ? 'WebAudio Live'
                      : audioStatus === 'fallback'
                        ? 'Visual Spectrum'
                        : 'Ready'}
                </span>
              </div>
            </div>
          </section>

          <section className="music-cava-card">
            <div className="music-cava-header">
              <span>cava · ~/.config/cava/config · 8-stop gradient</span>
              <span>{musicPlaying ? 'ACTIVE' : 'IDLE'}</span>
            </div>
            <div className="music-cava-wrap">
              <canvas
                ref={canvasRef}
                className="music-cava-canvas"
                data-testid="cava-canvas"
                aria-label="Cava 60-bar audio visualizer"
              />
            </div>
          </section>

          <section className="music-controls-card">
            <div className="music-scrubber-row">
              <span className="music-time">{formatDuration(musicProgressSec)}</span>
              <input
                type="range"
                className="music-range"
                min={0}
                max={currentTrack.durationSec}
                value={Math.min(musicProgressSec, currentTrack.durationSec)}
                aria-label="Seek track progress"
                onChange={(ev) => setMusicProgress(Number(ev.target.value))}
              />
              <span className="music-time" style={{ textAlign: 'right' }}>
                {formatDuration(currentTrack.durationSec)}
              </span>
            </div>

            <div className="music-transport-row">
              <div className="music-transport-btns">
                <button
                  type="button"
                  className="music-ctrl-btn"
                  data-active={shuffle ? 'true' : 'false'}
                  aria-label="Toggle shuffle"
                  onClick={() => setShuffle((v) => !v)}
                >
                  <span className="material-icon" style={{ fontSize: 18 }}>
                    shuffle
                  </span>
                </button>
                <button
                  type="button"
                  className="music-ctrl-btn"
                  aria-label="Previous track"
                  onClick={() => stepTrack(-1)}
                >
                  <span className="material-icon" style={{ fontSize: 20 }}>
                    skip_previous
                  </span>
                </button>
                <button
                  type="button"
                  className="music-play-btn"
                  data-playing={musicPlaying ? 'true' : 'false'}
                  aria-label={musicPlaying ? 'Pause music' : 'Play music'}
                  onClick={handleTogglePlay}
                >
                  <span className="material-icon filled" style={{ fontSize: 21 }}>
                    {musicPlaying ? 'pause' : 'play_arrow'}
                  </span>
                  <span>{musicPlaying ? 'Pause' : 'Play'}</span>
                </button>
                <button
                  type="button"
                  className="music-ctrl-btn"
                  aria-label="Next track"
                  onClick={() => stepTrack(1)}
                >
                  <span className="material-icon" style={{ fontSize: 20 }}>
                    skip_next
                  </span>
                </button>
                <button
                  type="button"
                  className="music-ctrl-btn"
                  data-active={repeat !== 'off' ? 'true' : 'false'}
                  aria-label={`Repeat mode: ${repeat}`}
                  title={`Repeat: ${repeat}`}
                  onClick={cycleRepeat}
                >
                  <span className="material-icon" style={{ fontSize: 18 }}>
                    {repeat === 'one' ? 'repeat_one' : 'repeat'}
                  </span>
                </button>
              </div>

              <div className="music-volume-wrap">
                <button
                  type="button"
                  className="music-ctrl-btn"
                  style={{ width: 32, height: 32 }}
                  aria-label={muted ? 'Unmute' : 'Mute'}
                  onClick={toggleMute}
                >
                  <span className="material-icon" style={{ fontSize: 17 }}>
                    {muted || volume === 0 ? 'volume_off' : volume < 0.5 ? 'volume_down' : 'volume_up'}
                  </span>
                </button>
                <input
                  type="range"
                  className="music-range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={muted ? 0 : volume}
                  aria-label="Master volume"
                  onChange={(ev) => setVolume(Number(ev.target.value))}
                />
              </div>
            </div>
          </section>
        </div>

        <aside className="music-queue-card" aria-label="Playlist Queue">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: 14, fontWeight: 700 }}>Caelestia Playlist</span>
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--m3-on-surface-variant)' }}>
              {trackCount} tracks
            </span>
          </div>

          <div className="music-queue-list">
            {CAELESTIA_PLAYLIST.map((track, idx) => {
              const active = idx === safeIdx;
              return (
                <button
                  key={track.id}
                  type="button"
                  className="music-queue-item"
                  data-active={active ? 'true' : 'false'}
                  data-testid={`track-item-${track.id}`}
                  onClick={() => {
                    const engine = ensureAudioEngine();
                    if (engine && engine.ctx.state === 'suspended') {
                      engine.ctx.resume().catch(() => {});
                    }
                    setMusicTrack(idx);
                    setMusicPlaying(true);
                  }}
                >
                  <img
                    src={track.cover}
                    alt={track.title}
                    style={{ width: 38, height: 38, borderRadius: 10, objectFit: 'cover', flexShrink: 0 }}
                  />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: 13,
                        fontWeight: active ? 700 : 600,
                        color: active ? 'var(--m3-primary)' : 'var(--m3-on-surface)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {track.title}
                    </div>
                    <div
                      style={{
                        fontSize: 11.5,
                        color: 'var(--m3-on-surface-variant)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {track.artist} · {track.bpm} BPM
                    </div>
                  </div>
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--m3-on-surface-variant)' }}>
                    {formatDuration(track.durationSec)}
                  </span>
                </button>
              );
            })}
          </div>
        </aside>
      </div>
    </div>
  );
};

export default MusicApp;
