'use client';

import { useState } from 'react';
import type { SceneSettings, LightMode, RectLayout } from './CanvasBackground';

interface Props {
  settings: SceneSettings;
  onSettingsChange: (s: SceneSettings) => void;
}

function Slider({ label, value, min, max, step, display, onChange }: {
  label: string; value: number; min: number; max: number;
  step: number; display: string; onChange: (v: number) => void;
}) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex justify-between text-xs">
        <span className="text-white/50">{label}</span>
        <span className="text-white/75 tabular-nums font-medium">{display}</span>
      </div>
      <input type="range" min={min} max={max} step={step} value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full h-1 accent-indigo-500 cursor-pointer" />
    </div>
  );
}

function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" onClick={() => onChange(!value)}
      className={`flex items-center justify-between w-full px-3 py-2 rounded-lg text-xs transition-all
        ${value ? 'bg-indigo-600/70 text-white' : 'bg-white/5 text-white/45 hover:bg-white/10'}`}>
      <span>{label}</span>
      <span className={`w-7 h-4 rounded-full relative transition-colors ${value ? 'bg-white/40' : 'bg-white/15'}`}>
        <span className={`absolute top-0.5 w-3 h-3 rounded-full bg-white transition-all ${value ? 'left-3.5' : 'left-0.5'}`} />
      </span>
    </button>
  );
}

function ColorPicker({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <div className="flex items-center justify-between text-xs">
      <span className="text-white/50">{label}</span>
      <input type="color"
        value={`#${value.toString(16).padStart(6, '0')}`}
        onChange={(e) => onChange(parseInt(e.target.value.slice(1), 16))}
        className="w-8 h-6 rounded cursor-pointer bg-transparent border-0 p-0" />
    </div>
  );
}

type MapType = SceneSettings['mapType'];
const MAP_OPTIONS: { id: MapType; label: string }[] = [
  { id: 'disturb', label: 'Disturb' },
  { id: 'colors',  label: 'Colors'  },
  { id: 'uv',      label: 'UV Grid' },
  { id: 'none',    label: 'None'    },
];

// Light mode definitions
const LIGHT_MODES: { id: LightMode; label: string; icon: string; desc: string }[] = [
  { id: 'spotlight', icon: '🔦', label: 'Spotlight',  desc: 'Projected texture + orbit' },
  { id: 'rectarea',  icon: '🟥', label: 'Rect Area',  desc: '3 RGB panels rotating'     },
  { id: 'traa',      icon: '✦',  label: 'TRAA',       desc: 'PointLight + SpotLight'    },
];

export default function SettingsPanel({ settings, onSettingsChange }: Props) {
  const [open, setOpen] = useState(true);
  const set = (p: Partial<SceneSettings>) => onSettingsChange({ ...settings, ...p });

  return (
    <div className="rounded-xl border border-white/10 overflow-hidden">
      <button type="button" onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center justify-between px-4 py-3 bg-white/5 hover:bg-white/8 transition-colors">
        <span className="text-xs font-semibold tracking-widest uppercase text-white/60">⚙ Scene &amp; Export</span>
        <span className="text-white/35 text-xs">{open ? '▲' : '▼'}</span>
      </button>

      {open && (
        <div className="px-4 py-4 flex flex-col gap-5 bg-black/25">

          {/* ── Scene type selector ── */}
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

          {/* ── Particle controls (only when particles scene active) ── */}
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

          {/* ── Lights sections (hidden when particles scene) ── */}
          {settings.sceneType !== 'particles' && (<>

          {/* ── Lighting Mode selector ── */}
          <section className="flex flex-col gap-2">
            <p className="text-[10px] font-bold tracking-widest uppercase text-white/50">💡 Lighting Mode</p>
            <div className="flex flex-col gap-1.5">
              {LIGHT_MODES.map((m) => (
                <button key={m.id} type="button" onClick={() => set({ lightMode: m.id })}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs transition-all text-left
                    ${settings.lightMode === m.id
                      ? 'bg-indigo-600 text-white'
                      : 'bg-white/5 text-white/50 hover:bg-white/10 hover:text-white/80'}`}>
                  <span className="text-base shrink-0">{m.icon}</span>
                  <div>
                    <div className="font-semibold">{m.label}</div>
                    <div className="text-[10px] opacity-60 mt-0.5">{m.desc}</div>
                  </div>
                </button>
              ))}
            </div>
          </section>

          {/* ── SpotLight controls (spotlight + traa modes) ── */}
          {(settings.lightMode === 'spotlight' || settings.lightMode === 'traa') && (
            <section className="flex flex-col gap-3">
              <p className="text-[10px] font-bold tracking-widest uppercase text-yellow-400">🔦 SpotLight</p>

              {/* Map — only in spotlight mode (traa always uses colors) */}
              {settings.lightMode === 'spotlight' && (
                <>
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

                  {settings.mapType === 'disturb' && (
                    <Toggle label="Auto Color Cycle" value={settings.disturbColorCycle}
                      onChange={(v) => set({ disturbColorCycle: v })} />
                  )}
                </>
              )}

              <ColorPicker label="Color" value={settings.color}
                onChange={(v) => set({ color: v })} />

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

              {settings.lightMode === 'spotlight' && (
                <>
                  <Slider label="Shadow Focus" value={settings.focus}
                    min={0} max={1} step={0.01} display={settings.focus.toFixed(2)}
                    onChange={(v) => set({ focus: v })} />
                  <Slider label="Shadow Intensity" value={settings.shadowIntensity}
                    min={0} max={1} step={0.01} display={settings.shadowIntensity.toFixed(2)}
                    onChange={(v) => set({ shadowIntensity: v })} />
                </>
              )}
            </section>
          )}

          {/* ── RectArea controls (rectarea mode) ── */}
          {settings.lightMode === 'rectarea' && (
            <section className="flex flex-col gap-3">
              <p className="text-[10px] font-bold tracking-widest uppercase text-red-400">
                🟥 Rect Area Lights <span className="text-white/30 normal-case tracking-normal font-normal">(RGB)</span>
              </p>

              <Slider label="Intensity" value={settings.rectIntensity}
                min={0} max={30} step={0.5} display={`${settings.rectIntensity.toFixed(1)}`}
                onChange={(v) => set({ rectIntensity: v })} />

              {/* Layout presets */}
              <div className="flex flex-col gap-1.5">
                <span className="text-xs text-white/50">Panel Layout</span>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: 'spread', icon: '↔', label: 'Spread',  desc: 'Front row' },
                      { id: 'left',   icon: '◀', label: 'Left',   desc: 'Left wall'  },
                      { id: 'right',  icon: '▶', label: 'Right',  desc: 'Right wall' },
                      { id: 'front',  icon: '▼', label: 'Front',  desc: 'Near cam'   },
                      { id: 'back',   icon: '▲', label: 'Back',   desc: 'Back wall'  },
                      { id: 'above',  icon: '⬆', label: 'Above',  desc: 'Overhead'   },
                    ] as { id: RectLayout; icon: string; label: string; desc: string }[]
                  ).map((o) => (
                    <button key={o.id} type="button"
                      onClick={() => set({ rectLayout: o.id })}
                      className={`flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs transition-all text-left
                        ${settings.rectLayout === o.id
                          ? 'bg-red-600/80 text-white'
                          : 'bg-white/5 text-white/45 hover:bg-white/10 hover:text-white/75'}`}>
                      <span className="text-sm w-4 text-center shrink-0">{o.icon}</span>
                      <div>
                        <div className="font-semibold leading-none">{o.label}</div>
                        <div className="text-[9px] opacity-60 mt-0.5">{o.desc}</div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <Toggle label="Volumetric Glow" value={settings.showGlow}
                onChange={(v) => set({ showGlow: v })} />
            </section>
          )}

          {/* ── PointLight controls (traa mode) ── */}
          {settings.lightMode === 'traa' && (
            <section className="flex flex-col gap-3">
              <p className="text-[10px] font-bold tracking-widest uppercase text-amber-400">
                ✦ Point Light <span className="text-white/30 normal-case tracking-normal font-normal">(amber orbit)</span>
              </p>
              <Slider label="Intensity" value={settings.pointIntensity}
                min={0} max={10} step={0.1} display={`${settings.pointIntensity.toFixed(1)}`}
                onChange={(v) => set({ pointIntensity: v })} />
              <Toggle label="Glow Sprite" value={settings.showGlow}
                onChange={(v) => set({ showGlow: v })} />
            </section>
          )}

          {/* ── Speed (all modes) ── */}
          <section className="flex flex-col gap-3">
            <p className="text-[10px] font-bold tracking-widest uppercase text-sky-400">⏱ Animation</p>
            <Slider label="Speed" value={settings.lightSpeed}
              min={0.05} max={3} step={0.05}
              display={`${settings.lightSpeed.toFixed(2)}×`}
              onChange={(v) => set({ lightSpeed: v })} />
          </section>
          </>)}

          {/* ── Cover art (all modes) ── */}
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


        </div>
      )}
    </div>
  );
}
