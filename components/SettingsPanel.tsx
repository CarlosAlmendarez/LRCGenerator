'use client';

import { useState } from 'react';
import type { SceneSettings } from './CanvasBackground';
import type { ExportFormat } from '@/hooks/useRecorder';

interface Props {
  settings: SceneSettings;
  format: ExportFormat;
  onSettingsChange: (s: SceneSettings) => void;
  onFormatChange: (f: ExportFormat) => void;
}

// ── Re-usable slider ──────────────────────────────────────────────────────────
function Slider({
  label, value, min, max, step, display, onChange,
}: {
  label: string; value: number; min: number; max: number;
  step: number; display: string; onChange: (v: number) => void;
}) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex justify-between text-xs">
        <span className="text-white/50">{label}</span>
        <span className="text-white/75 tabular-nums font-medium">{display}</span>
      </div>
      <input
        type="range" min={min} max={max} step={step} value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full h-1 accent-indigo-500 cursor-pointer"
      />
    </div>
  );
}

// ── Color picker row ──────────────────────────────────────────────────────────
function ColorPicker({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  const hex = `#${value.toString(16).padStart(6, '0')}`;
  return (
    <div className="flex items-center justify-between text-xs">
      <span className="text-white/50">{label}</span>
      <input
        type="color"
        value={hex}
        onChange={(e) => onChange(parseInt(e.target.value.slice(1), 16))}
        className="w-8 h-6 rounded cursor-pointer bg-transparent border-0 p-0"
        title="Pick color"
      />
    </div>
  );
}

const FORMAT_OPTIONS: { id: ExportFormat; label: string; note: string }[] = [
  { id: 'webm-vp9', label: 'WebM VP9', note: 'Best' },
  { id: 'webm-vp8', label: 'WebM VP8', note: 'Compat' },
  { id: 'mp4',      label: 'MP4',      note: '≥Chrome113' },
];

type MapType = SceneSettings['mapType'];
const MAP_OPTIONS: { id: MapType; label: string }[] = [
  { id: 'disturb', label: 'Disturb'  },
  { id: 'colors',  label: 'Colors'   },
  { id: 'uv',      label: 'UV Grid'  },
  { id: 'none',    label: 'None'     },
];

export default function SettingsPanel({ settings, format, onSettingsChange, onFormatChange }: Props) {
  const [open, setOpen] = useState(false);

  const set = (p: Partial<SceneSettings>) => onSettingsChange({ ...settings, ...p });

  return (
    <div className="rounded-xl border border-white/10 overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center justify-between px-4 py-3 bg-white/5 hover:bg-white/8 transition-colors"
      >
        <span className="text-xs font-semibold tracking-widest uppercase text-white/60">⚙ Scene &amp; Export</span>
        <span className="text-white/35 text-xs">{open ? '▲' : '▼'}</span>
      </button>

      {open && (
        <div className="px-4 py-4 flex flex-col gap-5 bg-black/25">

          {/* ── Scene selector ── */}
          <section className="flex flex-col gap-2">
            <p className="text-[10px] font-bold tracking-widest uppercase text-white/40">Escena</p>
            <div className="grid grid-cols-2 gap-1">
              {(['lights', 'particles'] as const).map((type) => (
                <button key={type} type="button" onClick={() => set({ sceneType: type })}
                  className={`py-1.5 rounded-md text-[10px] font-medium transition-all
                    ${settings.sceneType === type ? 'bg-indigo-600 text-white' : 'bg-white/5 text-white/45 hover:bg-white/10'}`}>
                  {type === 'lights' ? '💡 Luces' : '✦ Partículas'}
                </button>
              ))}
            </div>
          </section>

          {/* ── Particle settings (visible only in particle scene) ── */}
          {settings.sceneType === 'particles' && (
            <section className="flex flex-col gap-3">
              <p className="text-[10px] font-bold tracking-widest uppercase text-cyan-400">✦ Partículas</p>

              <Slider label="Vida" value={settings.particleLifetime}
                min={0.5} max={8} step={0.1}
                display={`${settings.particleLifetime.toFixed(1)}s`}
                onChange={(v) => set({ particleLifetime: v })} />

              <Slider label="Tamaño" value={settings.particleSize}
                min={1} max={30} step={0.5}
                display={`${settings.particleSize.toFixed(1)}`}
                onChange={(v) => set({ particleSize: v })} />

              <Slider label="Velocidad" value={settings.particleSpeed}
                min={0.1} max={3} step={0.05}
                display={`${settings.particleSpeed.toFixed(2)}×`}
                onChange={(v) => set({ particleSpeed: v })} />

              <Slider label="Bloom" value={settings.particleBloom}
                min={0} max={2} step={0.05}
                display={`${settings.particleBloom.toFixed(2)}`}
                onChange={(v) => set({ particleBloom: v })} />
            </section>
          )}

          {/* ── Light sections — only visible in lights scene ── */}
          {settings.sceneType !== 'particles' && (<>
          <section className="flex flex-col gap-3">
            <p className="text-[10px] font-bold tracking-widest uppercase text-yellow-400">💡 SpotLight</p>

            {/* Texture map selector */}
            <div className="flex flex-col gap-1.5">
              <span className="text-xs text-white/50">Projected Map</span>
              <div className="grid grid-cols-4 gap-1">
                {MAP_OPTIONS.map((o) => (
                  <button key={o.id} type="button" onClick={() => set({ mapType: o.id })}
                    className={`py-1.5 rounded-md text-[10px] font-medium transition-all
                      ${settings.mapType === o.id ? 'bg-indigo-600 text-white' : 'bg-white/5 text-white/45 hover:bg-white/10'}`}>
                    {o.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Color cycle toggle — only relevant with Disturb map */}
            {settings.mapType === 'disturb' && (
              <button
                type="button"
                onClick={() => set({ disturbColorCycle: !settings.disturbColorCycle })}
                className={`flex items-center justify-between w-full px-3 py-2 rounded-lg text-xs transition-all
                  ${settings.disturbColorCycle
                    ? 'bg-indigo-600/80 text-white'
                    : 'bg-white/5 text-white/45 hover:bg-white/10'}`}
              >
                <span>Auto Color Cycle</span>
                <span className={`w-7 h-4 rounded-full relative transition-colors ${settings.disturbColorCycle ? 'bg-white/40' : 'bg-white/15'}`}>
                  <span className={`absolute top-0.5 w-3 h-3 rounded-full bg-white transition-all ${settings.disturbColorCycle ? 'left-3.5' : 'left-0.5'}`} />
                </span>
              </button>
            )}

            <ColorPicker label="Color" value={settings.color} onChange={(v) => set({ color: v })} />

            <Slider label="Intensity" value={settings.intensity}
              min={0} max={500} step={1} display={`${settings.intensity}`}
              onChange={(v) => set({ intensity: v })} />

            <Slider label="Distance" value={settings.distance}
              min={0} max={20} step={0.1} display={`${settings.distance.toFixed(1)}`}
              onChange={(v) => set({ distance: v })} />

            <Slider label="Angle" value={settings.angle}
              min={0} max={Math.PI / 3} step={0.01}
              display={`${(settings.angle * (180 / Math.PI)).toFixed(1)}°`}
              onChange={(v) => set({ angle: v })} />

            <Slider label="Penumbra" value={settings.penumbra}
              min={0} max={1} step={0.01} display={settings.penumbra.toFixed(2)}
              onChange={(v) => set({ penumbra: v })} />

            <Slider label="Decay" value={settings.decay}
              min={1} max={2} step={0.01} display={settings.decay.toFixed(2)}
              onChange={(v) => set({ decay: v })} />

            <Slider label="Shadow Focus" value={settings.focus}
              min={0} max={1} step={0.01} display={settings.focus.toFixed(2)}
              onChange={(v) => set({ focus: v })} />

            <Slider label="Shadow Intensity" value={settings.shadowIntensity}
              min={0} max={1} step={0.01} display={settings.shadowIntensity.toFixed(2)}
              onChange={(v) => set({ shadowIntensity: v })} />

            <Slider label="Orbit Speed" value={settings.lightSpeed}
              min={0.05} max={3} step={0.05} display={`${settings.lightSpeed.toFixed(2)}×`}
              onChange={(v) => set({ lightSpeed: v })} />
          </section>

          {/* ── RectArea Lights ── */}
          <section className="flex flex-col gap-3">
            <p className="text-[10px] font-bold tracking-widest uppercase text-red-400">🔲 Area Lights <span className="text-white/30 normal-case tracking-normal font-normal">(RGB panels)</span></p>

            <Slider label="Intensity" value={settings.rectIntensity}
              min={0} max={30} step={0.5} display={`${settings.rectIntensity.toFixed(1)}`}
              onChange={(v) => set({ rectIntensity: v })} />

            <button
              type="button"
              onClick={() => set({ showGlow: !settings.showGlow })}
              className={`flex items-center justify-between w-full px-3 py-2 rounded-lg text-xs transition-all
                ${settings.showGlow ? 'bg-indigo-600/70 text-white' : 'bg-white/5 text-white/45 hover:bg-white/10'}`}
            >
              <span>Volumetric Glow</span>
              <span className={`w-7 h-4 rounded-full relative transition-colors ${settings.showGlow ? 'bg-white/40' : 'bg-white/15'}`}>
                <span className={`absolute top-0.5 w-3 h-3 rounded-full bg-white transition-all ${settings.showGlow ? 'left-3.5' : 'left-0.5'}`} />
              </span>
            </button>
          </section>

          {/* ── Point Light ── */}
          <section className="flex flex-col gap-3">
            <p className="text-[10px] font-bold tracking-widest uppercase text-amber-400">✦ Point Light <span className="text-white/30 normal-case tracking-normal font-normal">(amber orbit)</span></p>

            <Slider label="Intensity" value={settings.pointIntensity}
              min={0} max={10} step={0.1} display={`${settings.pointIntensity.toFixed(1)}`}
              onChange={(v) => set({ pointIntensity: v })} />
          </section>
          </>)}

          {/* ── Cover Art ── */}
          <section className="flex flex-col gap-3">
            <p className="text-[10px] font-bold tracking-widest uppercase text-pink-400">🖼 Cover Art</p>

            <Slider label="Opacity" value={settings.coverOpacity}
              min={0} max={1} step={0.01}
              display={`${Math.round(settings.coverOpacity * 100)}%`}
              onChange={(v) => set({ coverOpacity: v })} />

            <Slider label="Scale" value={settings.coverScale}
              min={0.3} max={2.5} step={0.05}
              display={`${settings.coverScale.toFixed(2)}×`}
              onChange={(v) => set({ coverScale: v })} />
          </section>

          {/* ── Export Format ── */}
          <section className="flex flex-col gap-2">
            <p className="text-[10px] font-bold tracking-widest uppercase text-emerald-400">📹 Export</p>
            <div className="grid grid-cols-3 gap-1.5">
              {FORMAT_OPTIONS.map((o) => (
                <button key={o.id} type="button" onClick={() => onFormatChange(o.id)}
                  className={`flex flex-col items-center py-2 rounded-lg text-xs transition-all
                    ${format === o.id ? 'bg-indigo-600 text-white' : 'bg-white/5 text-white/45 hover:bg-white/10'}`}>
                  <span className="font-semibold">{o.label}</span>
                  <span className="text-[9px] opacity-60 mt-0.5">{o.note}</span>
                </button>
              ))}
            </div>
          </section>

        </div>
      )}
    </div>
  );
}
