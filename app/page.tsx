'use client';

import { useRef, useState, useCallback, useEffect } from 'react';
import dynamic from 'next/dynamic';
import FileInput from '@/components/FileInput';
import LyricsOverlay from '@/components/LyricsOverlay';
import SettingsPanel from '@/components/SettingsPanel';
import { parseLrc, getActiveLine, type LrcLine } from '@/utils/lrcParser';
import { useRecorder, type ExportFormat, type LyricsState } from '@/hooks/useRecorder';
import { DEFAULT_SETTINGS, type SceneSettings, type CanvasBackgroundHandle, type CameraPreset } from '@/components/CanvasBackground';

const CanvasBackground = dynamic(() => import('@/components/CanvasBackground'), {
  ssr: false,
  loading: () => <div className="w-full h-full bg-[#050505]" />,
});

const ParticleBackground = dynamic(() => import('@/components/ParticleBackground'), {
  ssr: false,
  loading: () => <div className="w-full h-full bg-[#14171a]" />,
});

export default function Home() {
  // ── Files ──────────────────────────────────────────────────────────────────
  const [audioFile, setAudioFile]   = useState<File | null>(null);
  const [audioUrl, setAudioUrl]     = useState<string | null>(null);
  const [lrcLines, setLrcLines]     = useState<LrcLine[]>([]);
  const [coverUrl, setCoverUrl]     = useState<string | null>(null);
  const [coverKey, setCoverKey]     = useState(0);

  // ── Playback ───────────────────────────────────────────────────────────────
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration]       = useState(0);
  const [isPlaying, setIsPlaying]     = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  // ── Scene settings & export format ────────────────────────────────────────
  const [settings, setSettings] = useState<SceneSettings>(DEFAULT_SETTINGS);
  const [format, setFormat]     = useState<ExportFormat>('webm-vp9');

  // ── Refs ───────────────────────────────────────────────────────────────────
  const audioRef    = useRef<HTMLAudioElement>(null);
  const canvasBgRef = useRef<CanvasBackgroundHandle>(null);

  // Full lyrics state ref — read each frame by the recorder for compositing
  const lyricsRef = useRef<LyricsState>({ lines: [], activeIndex: -1 });
  useEffect(() => {
    lyricsRef.current = { lines: lrcLines, activeIndex };
  }, [activeIndex, lrcLines]);

  // Stable canvas ref for recorder
  const recordCanvasRef = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    recordCanvasRef.current = canvasBgRef.current?.canvas ?? null;
  });

  // ── Recorder ───────────────────────────────────────────────────────────────
  const { state: recState, start: startRec, stop: stopRec } = useRecorder({
    canvasRef: recordCanvasRef as React.RefObject<HTMLCanvasElement | null>,
    audioRef,
    lyricsRef,
    format,
    videoBitrate: settings.videoBitrate,
  });

  // ── File handlers ──────────────────────────────────────────────────────────
  const handleAudio = useCallback((file: File) => {
    setAudioFile(file);
    setAudioUrl(URL.createObjectURL(file));
    setCurrentTime(0);
    setIsPlaying(false);
  }, []);

  const handleLrc = useCallback((file: File) => {
    const reader = new FileReader();
    reader.onload = (e) => setLrcLines(parseLrc(e.target?.result as string));
    reader.readAsText(file);
  }, []);

  const handleCover = useCallback((file: File) => {
    setCoverUrl(URL.createObjectURL(file));
    setCoverKey((k) => k + 1);
  }, []);

  // ── Playback handlers ──────────────────────────────────────────────────────
  const handleTimeUpdate = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const t = audio.currentTime;
    setCurrentTime(t);
    const idx = getActiveLine(lrcLines, t);
    setActiveIndex(idx);
    canvasBgRef.current?.setTime(t);
  }, [lrcLines]);

  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !audioUrl) return;
    if (audio.paused) { audio.play(); setIsPlaying(true); }
    else              { audio.pause(); setIsPlaying(false); }
  }, [audioUrl]);

  const handleSeek = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    if (audioRef.current) audioRef.current.currentTime = Number(e.target.value);
  }, []);

  const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

  const ready = !!audioUrl;
  const [sideTab, setSideTab] = useState<'files' | 'scene' | 'camera'>('files');

  return (
    <main className="flex flex-col lg:flex-row h-screen bg-[#0a0a0f] text-white overflow-hidden">

      {/* ── Sidebar ────────────────────────────────────────────────────────── */}
      <aside className="flex flex-col w-72 xl:w-80 bg-black/40 backdrop-blur-md border-r border-white/10 shrink-0 h-screen overflow-hidden">

        {/* Header */}
        <div className="shrink-0 px-5 pt-5 pb-3 border-b border-white/8">
          <h1 className="text-base font-bold tracking-tight">Lyric Video <span className="text-white/35 font-normal text-xs">Generator</span></h1>
          {/* Tabs */}
          <div className="flex gap-1 mt-3">
            {([['files', '📁 Files'], ['scene', '🎨 Scene'], ['camera', '🎥 Camera']] as const).map(([tab, label]) => (
              <button key={tab} type="button" onClick={() => setSideTab(tab)}
                className={`flex-1 py-1.5 rounded-lg text-[10px] font-semibold transition-all
                  ${sideTab === tab ? 'bg-indigo-600 text-white' : 'bg-white/5 text-white/40 hover:bg-white/10 hover:text-white/70'}`}>
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Tab content — scrollable */}
        <div className="flex-1 overflow-y-auto min-h-0 px-4 py-4 flex flex-col gap-4"
          style={{ scrollbarWidth: 'thin', scrollbarColor: 'rgba(255,255,255,0.15) transparent' }}>

          {sideTab === 'files' && (
            <>
              <div className="flex flex-col gap-2.5">
                <FileInput label="Audio" accept="audio/*" icon="🎵"
                  fileName={audioFile?.name} onChange={handleAudio} />
                <FileInput label="LRC Lyrics" accept=".lrc,.txt" icon="📝"
                  fileName={lrcLines.length > 0 ? `${lrcLines.length} lines` : undefined}
                  onChange={handleLrc} />
                <FileInput label="Cover Art" accept="image/*" icon="🖼"
                  fileName={coverUrl ? 'Cover loaded' : undefined} onChange={handleCover} />
              </div>

              {lrcLines.length > 0 && (
                <div className="rounded-lg bg-white/5 px-3 py-2.5 text-xs text-white/45 space-y-1">
                  <div className="flex justify-between">
                    <span>Lines</span>
                    <span className="text-white/75">{lrcLines.length}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>First cue</span>
                    <span className="text-white/75">{fmt(lrcLines[0]?.time ?? 0)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Last cue</span>
                    <span className="text-white/75">{fmt(lrcLines[lrcLines.length - 1]?.time ?? 0)}</span>
                  </div>
                </div>
              )}

              {!audioUrl && (
                <p className="text-xs text-white/20 text-center mt-2">Load an audio file to start</p>
              )}

              {/* ── Export options ── */}
              <div className="flex flex-col gap-3 pt-1">
                <p className="text-[10px] font-bold tracking-widest uppercase text-emerald-400">📹 Export</p>

                <div className="flex flex-col gap-1.5">
                  <span className="text-[10px] text-white/40 uppercase tracking-wider">Format</span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {([
                      { id: 'webm-vp9', label: 'WebM VP9', note: 'Best'    },
                      { id: 'webm-vp8', label: 'WebM VP8', note: 'Compat'  },
                      { id: 'mp4',      label: 'MP4',      note: '≥Chrome' },
                    ] as { id: ExportFormat; label: string; note: string }[]).map((o) => (
                      <button key={o.id} type="button" onClick={() => setFormat(o.id)}
                        className={`flex flex-col items-center py-2 rounded-lg text-xs transition-all
                          ${format === o.id ? 'bg-indigo-600 text-white' : 'bg-white/5 text-white/45 hover:bg-white/10'}`}>
                        <span className="font-semibold">{o.label}</span>
                        <span className="text-[9px] opacity-60 mt-0.5">{o.note}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <span className="text-[10px] text-white/40 uppercase tracking-wider">Quality</span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {([
                      { id: 'good', label: 'Good', note: '8 Mbps'  },
                      { id: 'high', label: 'High', note: '16 Mbps' },
                      { id: 'max',  label: 'Max',  note: '40 Mbps' },
                    ] as { id: SceneSettings['videoBitrate']; label: string; note: string }[]).map((o) => (
                      <button key={o.id} type="button" onClick={() => setSettings((s) => ({ ...s, videoBitrate: o.id }))}
                        className={`flex flex-col items-center py-2 rounded-lg text-xs transition-all
                          ${settings.videoBitrate === o.id ? 'bg-emerald-700 text-white' : 'bg-white/5 text-white/45 hover:bg-white/10'}`}>
                        <span className="font-semibold">{o.label}</span>
                        <span className="text-[9px] opacity-60 mt-0.5">{o.note}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <span className="text-[10px] text-white/40 uppercase tracking-wider">Orientation</span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {([
                      { id: 'landscape', icon: '▬', label: 'Landscape', note: '16:9' },
                      { id: 'portrait',  icon: '▮', label: 'Portrait',  note: '9:16' },
                    ] as { id: SceneSettings['orientation']; icon: string; label: string; note: string }[]).map((o) => (
                      <button key={o.id} type="button" onClick={() => setSettings((s) => ({ ...s, orientation: o.id }))}
                        className={`flex items-center justify-center gap-2 py-2.5 rounded-lg text-xs transition-all
                          ${settings.orientation === o.id ? 'bg-emerald-700 text-white' : 'bg-white/5 text-white/45 hover:bg-white/10'}`}>
                        <span className="text-base leading-none">{o.icon}</span>
                        <div className="text-left">
                          <div className="font-semibold">{o.label}</div>
                          <div className="text-[9px] opacity-60">{o.note}</div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}

          {sideTab === 'scene' && (
            <SettingsPanel
              settings={settings}
              onSettingsChange={setSettings}
            />
          )}

          {sideTab === 'camera' && (
            <div className="flex flex-col gap-5">
              <section className="flex flex-col gap-2">
                <p className="text-[10px] font-bold tracking-widest uppercase text-cyan-400">🎥 Position</p>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'front',    icon: '⬛', label: 'Front',    desc: 'Frontal'    },
                      { id: 'diagonal', icon: '↗',  label: 'Diagonal', desc: 'Side angle' },
                      { id: 'side',     icon: '▷',  label: 'Side',     desc: 'Full side'  },
                      { id: 'high',     icon: '⬆',  label: 'High',     desc: "Bird's eye" },
                      { id: 'low',      icon: '⬇',  label: 'Low',      desc: 'Low angle'  },
                      { id: 'auto',     icon: '↺',  label: 'Auto',     desc: 'Orbiting'   },
                    ] as { id: CameraPreset; icon: string; label: string; desc: string }[]
                  ).map((o) => (
                    <button key={o.id} type="button"
                      onClick={() => setSettings((s) => ({ ...s, cameraPreset: o.id }))}
                      className={`flex flex-col items-center gap-0.5 px-2 py-3 rounded-lg text-xs transition-all
                        ${settings.cameraPreset === o.id
                          ? 'bg-cyan-600/80 text-white'
                          : 'bg-white/5 text-white/45 hover:bg-white/10 hover:text-white/75'}`}>
                      <span className="text-lg leading-none">{o.icon}</span>
                      <span className="font-semibold leading-none mt-1">{o.label}</span>
                      <span className="text-[9px] opacity-60 mt-0.5">{o.desc}</span>
                    </button>
                  ))}
                </div>
              </section>

              {settings.cameraPreset === 'auto' && (
                <section className="flex flex-col gap-2">
                  <p className="text-[10px] font-bold tracking-widest uppercase text-cyan-400">⏱ Rotation Speed</p>
                  <div className="flex flex-col gap-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-white/50">Speed</span>
                      <span className="text-white/75 tabular-nums font-medium">{settings.cameraSpeed.toFixed(2)}×</span>
                    </div>
                    <input type="range" min={0.05} max={1} step={0.05} value={settings.cameraSpeed}
                      onChange={(e) => setSettings((s) => ({ ...s, cameraSpeed: Number(e.target.value) }))}
                      className="w-full h-1 accent-cyan-500 cursor-pointer" />
                  </div>
                </section>
              )}
            </div>
          )}
        </div>

        {/* Footer — record button always visible */}
        <div className="shrink-0 px-4 pb-4 pt-3 border-t border-white/8">
          <button
            disabled={!ready || recState === 'processing'}
            onClick={recState === 'recording' ? stopRec : startRec}
            className={`w-full py-3 rounded-xl font-semibold text-sm tracking-wide transition-all duration-200
              ${!ready
                ? 'bg-white/8 text-white/25 cursor-not-allowed'
                : recState === 'recording'
                ? 'bg-red-600 hover:bg-red-700 animate-pulse'
                : recState === 'processing'
                ? 'bg-yellow-600/60 cursor-wait'
                : 'bg-indigo-600 hover:bg-indigo-500'}`}
          >
            {recState === 'recording'  ? '⏹ Stop & Save'
             : recState === 'processing' ? '⏳ Processing…'
             : '⏺ Record Video'}
          </button>
          <p className="text-[10px] text-white/20 text-center mt-2">Canvas + audio · lyrics in video</p>
        </div>
      </aside>

      {/* ── Preview area ───────────────────────────────────────────────────── */}
      <section className="relative flex-1 flex flex-col overflow-hidden">

        {/* Canvas + overlays */}
        {/* Outer shell — always fills, black bg gives letterbox in portrait */}
        <div className="relative flex-1 flex items-center justify-center overflow-hidden bg-black" style={{ minHeight: 0 }}>

          {/* Canvas box — landscape: fills whole area | portrait: centered 9:16 */}
          <div
            className="relative overflow-hidden"
            style={settings.orientation === 'portrait'
              ? { height: '100%', aspectRatio: '9 / 16' }
              : { position: 'absolute', inset: 0 }}
          >
            {settings.sceneType === 'particles' ? (
              <ParticleBackground ref={canvasBgRef} settings={settings} />
            ) : (
              <CanvasBackground
                key={coverKey}
                ref={canvasBgRef}
                coverImageUrl={coverUrl}
                settings={settings}
              />
            )}

            {/* Lyrics inside the canvas box so they clip correctly in portrait */}
            {lrcLines.length > 0 && (
              <LyricsOverlay lines={lrcLines} activeIndex={activeIndex} />
            )}

            {recState === 'recording' && (
              <div className="absolute top-4 right-4 flex items-center gap-2 bg-red-600/90 px-3 py-1.5 rounded-full text-xs font-bold animate-pulse">
                <span className="w-2 h-2 rounded-full bg-white inline-block" />
                REC
              </div>
            )}
          </div>{/* end canvas box */}

          {/* "Load audio" — centered in the outer shell, visible in both orientations */}
          {!ready && (
            <div className="absolute inset-0 flex items-center justify-center text-white/15 text-sm pointer-events-none select-none">
              Load an audio file to begin
            </div>
          )}
        </div>{/* end outer shell */}

        {/* ── Transport bar ─────────────────────────────────────────────────── */}
        <div className="shrink-0 bg-black/60 backdrop-blur-sm border-t border-white/10 px-6 py-4">
          <audio
            ref={audioRef}
            src={audioUrl ?? undefined}
            onTimeUpdate={handleTimeUpdate}
            onLoadedMetadata={() => setDuration(audioRef.current?.duration ?? 0)}
            onEnded={() => setIsPlaying(false)}
          />

          <div className="flex items-center gap-3 mb-3">
            <span className="text-xs text-white/35 w-10 text-right tabular-nums">{fmt(currentTime)}</span>
            <input
              type="range" min={0} max={duration || 1} step={0.1} value={currentTime}
              onChange={handleSeek} disabled={!ready}
              className="flex-1 accent-indigo-500 cursor-pointer h-1"
            />
            <span className="text-xs text-white/35 w-10 tabular-nums">{fmt(duration)}</span>
          </div>

          <div className="flex items-center justify-center gap-6">
            <button
              disabled={!ready}
              onClick={() => { if (audioRef.current) audioRef.current.currentTime = 0; }}
              className="text-white/40 hover:text-white disabled:opacity-20 transition-colors text-lg"
            >⏮</button>

            <button
              disabled={!ready}
              onClick={togglePlay}
              className={`w-12 h-12 rounded-full flex items-center justify-center text-xl transition-all
                ${ready ? 'bg-indigo-600 hover:bg-indigo-500 text-white' : 'bg-white/8 text-white/25 cursor-not-allowed'}`}
            >
              {isPlaying ? '⏸' : '▶'}
            </button>

            <button
              disabled={!ready}
              onClick={() => {
                if (audioRef.current)
                  audioRef.current.currentTime = Math.min(audioRef.current.currentTime + 10, duration);
              }}
              className="text-white/40 hover:text-white disabled:opacity-20 transition-colors text-lg"
            >⏭</button>
          </div>
        </div>
      </section>
    </main>
  );
}
