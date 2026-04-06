import { useRef, useState, useCallback } from 'react';

export type RecordingState = 'idle' | 'recording' | 'processing';
export type ExportFormat = 'webm-vp9' | 'webm-vp8' | 'mp4';

interface UseRecorderOptions {
  /** The Three.js WebGL canvas (must have preserveDrawingBuffer: true) */
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  /** Audio element to mix in */
  audioRef: React.RefObject<HTMLAudioElement | null>;
  /** Ref to the currently active lyric text (read each frame for compositing) */
  activeLineRef: React.RefObject<string>;
  /** Desired export format */
  format: ExportFormat;
}

function resolveMimeType(format: ExportFormat): string {
  const candidates: Record<ExportFormat, string[]> = {
    'webm-vp9': ['video/webm;codecs=vp9,opus', 'video/webm'],
    'webm-vp8': ['video/webm;codecs=vp8,opus', 'video/webm'],
    'mp4':      ['video/mp4;codecs=h264,aac',  'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'],
  };
  return candidates[format].find((m) => MediaRecorder.isTypeSupported(m)) ?? 'video/webm';
}

function drawLyricsFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  text: string,
) {
  if (!text) return;
  const fontSize = Math.max(28, Math.round(h * 0.062));
  ctx.save();

  ctx.font = `700 ${fontSize}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const x = w / 2;
  const y = h * 0.68;

  // Outer glow pass
  ctx.shadowColor = 'rgba(80, 140, 255, 0.7)';
  ctx.shadowBlur = 50;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.97)';
  ctx.fillText(text, x, y);

  // Crisp foreground pass (reset shadow)
  ctx.shadowBlur = 0;
  ctx.shadowColor = 'transparent';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(text, x, y);

  ctx.restore();
}

export function useRecorder({ canvasRef, audioRef, activeLineRef, format }: UseRecorderOptions) {
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const compositeAnimRef = useRef<number>(0);
  const isRecordingRef = useRef(false);

  // Audio graph — created once, reused across multiple recordings
  const audioCtxRef   = useRef<AudioContext | null>(null);
  const audioDestRef  = useRef<MediaStreamAudioDestinationNode | null>(null);

  const [state, setState] = useState<RecordingState>('idle');

  /** Lazy-init the Web Audio graph. Safe to call multiple times. */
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

    // Resume AudioContext if suspended (browser policy)
    if (audioCtxRef.current?.state === 'suspended') {
      audioCtxRef.current.resume();
    }

    chunksRef.current = [];

    // ── Composite canvas (Three.js + lyrics text) ─────────────────────────
    const composite = document.createElement('canvas');
    composite.width  = threeCanvas.width;
    composite.height = threeCanvas.height;
    const ctx2d = composite.getContext('2d')!;

    const compositeStream = composite.captureStream(30);

    // Add audio track from Web Audio destination
    const audioTrack = audioDestRef.current?.stream.getAudioTracks()[0];
    if (audioTrack) compositeStream.addTrack(audioTrack);

    // ── MediaRecorder ─────────────────────────────────────────────────────
    const mimeType = resolveMimeType(format);
    const recorder = new MediaRecorder(compositeStream, { mimeType });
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

    // ── Compositing loop ──────────────────────────────────────────────────
    isRecordingRef.current = true;

    const compositeLoop = () => {
      if (!isRecordingRef.current) return;

      // Resize composite if canvas changed (shouldn't happen but just in case)
      if (composite.width !== threeCanvas.width || composite.height !== threeCanvas.height) {
        composite.width  = threeCanvas.width;
        composite.height = threeCanvas.height;
      }

      // 1. Draw Three.js frame
      ctx2d.drawImage(threeCanvas, 0, 0, composite.width, composite.height);

      // 2. Draw current lyric on top
      const line = activeLineRef.current;
      if (line) drawLyricsFrame(ctx2d, composite.width, composite.height, line);

      compositeAnimRef.current = requestAnimationFrame(compositeLoop);
    };

    compositeLoop();
    recorder.start(100);
    setState('recording');
  }, [canvasRef, activeLineRef, format, ensureAudioGraph]);

  const stop = useCallback(() => {
    isRecordingRef.current = false;
    cancelAnimationFrame(compositeAnimRef.current);
    mediaRecorderRef.current?.stop();
  }, []);

  return { state, start, stop };
}
