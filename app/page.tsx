'use client';

import { useRef, useState, useCallback, useEffect } from 'react';
import dynamic from 'next/dynamic';
import FileInput from '@/components/FileInput';
import LyricsOverlay from '@/components/LyricsOverlay';
import SettingsPanel from '@/components/SettingsPanel';
import { parseLrc, getActiveLine, type LrcLine } from '@/utils/lrcParser';
import { useRecorder, type ExportFormat } from '@/hooks/useRecorder';
import { DEFAULT_SETTINGS, type SceneSettings, type CanvasBackgroundHandle } from '@/components/CanvasBackground';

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
  const audioRef     = useRef<HTMLAudioElement>(null);
  const canvasBgRef  = useRef<CanvasBackgroundHandle>(null);
  // Ref used by recorder to read the current lyric text every frame
  const activeLineRef = useRef<string>('');

  // Keep activeLineRef synced with current active lyric
  useEffect(() => {
    activeLineRef.current = activeIndex >= 0 ? (lrcLines[activeIndex]?.text ?? '') : '';
  }, [activeIndex, lrcLines]);

  // Stable canvas ref for recorder (reads from canvasBgRef)
  const recordCanvasRef = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    recordCanvasRef.current = canvasBgRef.current?.canvas ?? null;
  });

  // ── Recorder ───────────────────────────────────────────────────────────────
  const { state: recState, start: startRec, stop: stopRec } = useRecorder({
    canvasRef: recordCanvasRef as React.RefObject<HTMLCanvasElement | null>,
    audioRef,
    activeLineRef,
    format,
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

  return (
    <main className="flex flex-col lg:flex-row h-screen bg-[#0a0a0f] text-white overflow-hidden">

      {/* ── Sidebar ────────────────────────────────────────────────────────── */}
      <aside className="flex flex-col gap-4 p-5 lg:w-72 xl:w-80 bg-black/40 backdrop-blur-md border-r border-white/10 shrink-0 overflow-y-auto">
        <div>
          <h1 className="text-lg font-bold tracking-tight">Lyric Video</h1>
          <p className="text-[11px] text-white/35 mt-0.5">Generator</p>
        </div>

        {/* File inputs */}
        <div className="flex flex-col gap-2.5">
          <FileInput label="Audio" accept="audio/*" icon="🎵"
            fileName={audioFile?.name} onChange={handleAudio} />
          <FileInput label="LRC Lyrics" accept=".lrc,.txt" icon="📝"
            fileName={lrcLines.length > 0 ? `${lrcLines.length} lines` : undefined}
            onChange={handleLrc} />
          <FileInput label="Cover Art" accept="image/*" icon="🖼"
            fileName={coverUrl ? 'Cover loaded' : undefined} onChange={handleCover} />
        </div>

        {/* LRC stats */}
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

        {/* Settings */}
        <SettingsPanel
          settings={settings}
          format={format}
          onSettingsChange={setSettings}
          onFormatChange={setFormat}
        />

        <div className="flex-1" />

        {/* Record button */}
        <button
          disabled={!ready || recState === 'processing'}
          onClick={recState === 'recording' ? stopRec : startRec}
          className={`
            w-full py-3 rounded-xl font-semibold text-sm tracking-wide transition-all duration-200
            ${!ready
              ? 'bg-white/8 text-white/25 cursor-not-allowed'
              : recState === 'recording'
              ? 'bg-red-600 hover:bg-red-700 animate-pulse'
              : recState === 'processing'
              ? 'bg-yellow-600/60 cursor-wait'
              : 'bg-indigo-600 hover:bg-indigo-500'}
          `}
        >
          {recState === 'recording'  ? '⏹ Stop & Save'
           : recState === 'processing' ? '⏳ Processing…'
           : '⏺ Record Video'}
        </button>

        <p className="text-[10px] text-white/20 text-center -mt-2">
          Canvas + audio · lyrics embedded in video
        </p>
      </aside>

      {/* ── Preview area ───────────────────────────────────────────────────── */}
      <section className="relative flex-1 flex flex-col overflow-hidden">

        {/* Canvas + overlays */}
        <div className="relative flex-1 overflow-hidden" style={{ minHeight: 0 }}>
          <div className="absolute inset-0">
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
          </div>

          {/* HTML lyrics overlay (preview only — not captured in recording) */}
          {lrcLines.length > 0 && (
            <LyricsOverlay lines={lrcLines} activeIndex={activeIndex} />
          )}

          {!ready && (
            <div className="absolute inset-0 flex items-center justify-center text-white/15 text-sm pointer-events-none select-none">
              Load an audio file to begin
            </div>
          )}

          {recState === 'recording' && (
            <div className="absolute top-4 right-4 flex items-center gap-2 bg-red-600/90 px-3 py-1.5 rounded-full text-xs font-bold animate-pulse">
              <span className="w-2 h-2 rounded-full bg-white inline-block" />
              REC
            </div>
          )}
        </div>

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
