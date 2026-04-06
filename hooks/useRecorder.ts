import { useRef, useState, useCallback } from 'react';

export type RecordingState = 'idle' | 'recording' | 'processing';
export type ExportFormat = 'webm-vp9' | 'webm-vp8' | 'mp4';

export interface LyricsState {
  lines: { time: number; text: string }[];
  activeIndex: number;
}

const VIDEO_BITRATES = { good: 8_000_000, high: 16_000_000, max: 40_000_000 } as const;

interface UseRecorderOptions {
  /** The Three.js WebGL canvas (must have preserveDrawingBuffer: true) */
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  /** Audio element to mix in */
  audioRef: React.RefObject<HTMLAudioElement | null>;
  /** Full lyrics state — lines array + active index, read each frame */
  lyricsRef: React.RefObject<LyricsState>;
  /** Desired export format */
  format: ExportFormat;
  /** Video bitrate preset */
  videoBitrate?: 'good' | 'high' | 'max';
}

// ── MIME type resolution ───────────────────────────────────────────────────────
function resolveMimeType(format: ExportFormat): string {
  const candidates: Record<ExportFormat, string[]> = {
    'webm-vp9': ['video/webm;codecs=vp9,opus', 'video/webm'],
    'webm-vp8': ['video/webm;codecs=vp8,opus', 'video/webm'],
    // Try AAC-specific codec strings first — Chrome 113+ requires the explicit
    // mp4a.40.2 codec to encode audio in MP4; bare "aac" is not recognized.
    'mp4': [
      'video/mp4;codecs=avc1,mp4a.40.2',
      'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
      'video/mp4;codecs=h264,mp4a.40.2',
      'video/mp4;codecs=h264,aac',
      // Bare 'video/mp4' omitted — Chrome records video-only (silently drops audio track)
      // Fall back to WebM which reliably encodes audio via Opus
      'video/webm;codecs=vp9,opus',
      'video/webm',
    ],
  };
  return candidates[format].find((m) => MediaRecorder.isTypeSupported(m)) ?? 'video/webm';
}

// ── Canvas lyrics overlay — mirrors LyricsOverlay.tsx visually ────────────────
function drawLyricsOverlay(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  lyrics: LyricsState,
) {
  const { lines, activeIndex } = lyrics;
  if (lines.length === 0 || activeIndex < 0) return;

  // Font sizes matching LyricsOverlay.tsx clamp() values
  const activeFS = Math.max(22, Math.min(45, w * 0.035));  // clamp(1.4rem,3.5vw,2.8rem)
  const otherFS  = Math.max(16, Math.min(32, w * 0.025));  // clamp(1rem,2.5vw,2rem)
  const lineGap  = otherFS * 1.6;   // vertical distance between non-active lines
  const centerY  = h * 0.48;        // slightly above center (matches paddingBottom:10%)

  // Draw farthest lines first so the active line renders on top
  const renderOrder = [-5,-4,-3,5,4,3,-2,-1,2,1,0];

  for (const pass of renderOrder) {
    const idx = activeIndex + pass;
    if (idx < 0 || idx >= lines.length) continue;

    const text   = lines[idx].text || '\u00A0';
    const dist   = Math.abs(pass);
    const isAct  = pass === 0;
    const isPrev = pass < 0;

    // Opacity: active=1, neighbours much more visible than HTML (video compression crushes low opacity)
    const opacity  = isAct ? 1.0
                   : dist === 1 ? 0.70
                   : dist === 2 ? 0.45
                   : dist === 3 ? 0.25
                   : 0.12;
    const blurPx   = isAct ? 0 : Math.min(dist * 1.2, 5);
    const fontSize = isAct ? activeFS : Math.max(otherFS * 0.72, otherFS - dist * 2);
    const color    = isAct ? '#ffffff' : isPrev ? '#b0b0dd' : '#9090bb';

    // Y position: active line at center, others spread above/below
    const y = centerY + pass * lineGap;

    ctx.save();
    ctx.globalAlpha  = opacity;
    ctx.filter       = blurPx > 0 ? `blur(${blurPx}px)` : 'none';
    ctx.font         = `${isAct ? 700 : 400} ${fontSize}px "Helvetica Neue",Arial,sans-serif`;
    ctx.textAlign    = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle    = color;

    if (isAct) {
      // Glow — two shadow passes then crisp final
      ctx.shadowColor = 'rgba(100,150,255,0.85)';
      ctx.shadowBlur  = 35;
      ctx.fillText(text, w / 2, y);
      ctx.shadowColor = 'rgba(100,150,255,0.45)';
      ctx.shadowBlur  = 70;
      ctx.fillText(text, w / 2, y);
      ctx.shadowBlur  = 0;
      ctx.shadowColor = 'transparent';
    }
    ctx.fillText(text, w / 2, y);
    ctx.restore();
  }

  // Top + bottom fade mask (matches LyricsOverlay maskImage gradient)
  const fadeH = h * 0.18;
  const topGrad = ctx.createLinearGradient(0, 0, 0, fadeH);
  topGrad.addColorStop(0, 'rgba(0,0,0,1)');
  topGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, w, fadeH);
  const botGrad = ctx.createLinearGradient(0, h - fadeH, 0, h);
  botGrad.addColorStop(0, 'rgba(0,0,0,0)');
  botGrad.addColorStop(1, 'rgba(0,0,0,1)');
  ctx.fillStyle = botGrad;
  ctx.fillRect(0, h - fadeH, w, fadeH);
  ctx.restore();
}

// ── Hook ───────────────────────────────────────────────────────────────────────
export function useRecorder({ canvasRef, audioRef, lyricsRef, format, videoBitrate = 'high' }: UseRecorderOptions) {
  const mediaRecorderRef  = useRef<MediaRecorder | null>(null);
  const chunksRef         = useRef<Blob[]>([]);
  const compositeAnimRef  = useRef<number>(0);
  const isRecordingRef    = useRef(false);

  // Audio graph — created once, reused across recordings
  const audioCtxRef  = useRef<AudioContext | null>(null);
  const audioDestRef = useRef<MediaStreamAudioDestinationNode | null>(null);

  const [state, setState] = useState<RecordingState>('idle');

  const ensureAudioGraph = useCallback(() => {
    const audio = audioRef.current;
    if (audioCtxRef.current || !audio) return;

    const ctx  = new AudioContext();
    const src  = ctx.createMediaElementSource(audio);
    const dest = ctx.createMediaStreamDestination();

    src.connect(ctx.destination); // speakers
    src.connect(dest);            // recording

    audioCtxRef.current  = ctx;
    audioDestRef.current = dest;
  }, [audioRef]);

  const start = useCallback(() => {
    const threeCanvas = canvasRef.current;
    if (!threeCanvas) return;

    ensureAudioGraph();

    if (audioCtxRef.current?.state === 'suspended') {
      audioCtxRef.current.resume();
    }

    chunksRef.current = [];

    // ── Composite canvas ─────────────────────────────────────────────────────
    const composite   = document.createElement('canvas');
    composite.width   = threeCanvas.width;
    composite.height  = threeCanvas.height;
    const ctx2d       = composite.getContext('2d')!;

    const compositeStream = composite.captureStream(60);

    const audioTrack = audioDestRef.current?.stream.getAudioTracks()[0];
    if (audioTrack) compositeStream.addTrack(audioTrack);

    // ── MediaRecorder ────────────────────────────────────────────────────────
    const mimeType = resolveMimeType(format);
    const recorder = new MediaRecorder(compositeStream, {
      mimeType,
      videoBitsPerSecond: VIDEO_BITRATES[videoBitrate],
      audioBitsPerSecond: 192_000,
    });
    mediaRecorderRef.current = recorder;

    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunksRef.current.push(e.data);
    };

    recorder.onstop = () => {
      setState('processing');
      const ext  = mimeType.startsWith('video/mp4') ? 'mp4' : 'webm';
      const blob = new Blob(chunksRef.current, { type: mimeType });
      const url  = URL.createObjectURL(blob);
      const a    = document.createElement('a');
      a.href     = url;
      a.download = `lyric-video.${ext}`;
      a.click();
      URL.revokeObjectURL(url);
      setState('idle');
    };

    // ── Compositing loop ─────────────────────────────────────────────────────
    isRecordingRef.current = true;

    const compositeLoop = () => {
      if (!isRecordingRef.current) return;

      if (composite.width !== threeCanvas.width || composite.height !== threeCanvas.height) {
        composite.width  = threeCanvas.width;
        composite.height = threeCanvas.height;
      }

      // 1. Three.js frame
      ctx2d.drawImage(threeCanvas, 0, 0, composite.width, composite.height);

      // 2. Full lyrics overlay (matches preview exactly)
      const lyrics = lyricsRef.current;
      if (lyrics && lyrics.lines.length > 0 && lyrics.activeIndex >= 0) {
        drawLyricsOverlay(ctx2d, composite.width, composite.height, lyrics);
      }

      compositeAnimRef.current = requestAnimationFrame(compositeLoop);
    };

    compositeLoop();
    recorder.start(100);
    setState('recording');
  }, [canvasRef, lyricsRef, format, ensureAudioGraph]);

  const stop = useCallback(() => {
    isRecordingRef.current = false;
    cancelAnimationFrame(compositeAnimRef.current);
    mediaRecorderRef.current?.stop();
  }, []);

  return { state, start, stop };
}
