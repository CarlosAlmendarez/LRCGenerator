'use client';

import { useEffect, useRef, forwardRef, useImperativeHandle } from 'react';
import * as THREE from 'three';

// ── Light modes ────────────────────────────────────────────────────────────────
// 'spotlight' → Three.js spotlight example (HemisphereLight + SpotLight + projected texture)
// 'rectarea'  → Volumetric rect area example (3 colored RectAreaLights rotating)
// 'traa'      → TRAA volumetric example (PointLight orbit + SpotLight lookAt)
export type LightMode    = 'spotlight' | 'rectarea' | 'traa';
export type RectLayout   = 'spread' | 'left' | 'right' | 'front' | 'back' | 'above';
export type CameraPreset = 'front' | 'diagonal' | 'side' | 'high' | 'low' | 'auto';

// ── Camera presets ────────────────────────────────────────────────────────────
// Designed for cover art at (0,1,0) and scene spanning ±8 on X/Z
type CamPresetDef = { pos: [number,number,number]; target: [number,number,number] };
const CAMERA_PRESETS: Record<Exclude<CameraPreset,'auto'>, CamPresetDef> = {
  front:    { pos: [ 0, 3, 10], target: [0, 1, 0] }, // classic frontal view
  diagonal: { pos: [ 6, 4,  8], target: [0, 1, 0] }, // slight angle
  side:     { pos: [10, 3,  0], target: [0, 1, 0] }, // full side
  high:     { pos: [ 0, 9,  7], target: [0, 0, 0] }, // bird's eye angle
  low:      { pos: [ 0, 0,  9], target: [0, 3, 0] }, // dramatic low angle
};

// ── RectArea panel position presets ──────────────────────────────────────────
// Defined relative to a FRONT-facing camera (0,3,10) → (0,1,0).
// X: negative = viewer's left, positive = viewer's right
// Z: positive = closer to camera, negative = further away / behind subject
type P3 = [number,number,number];
const RECT_POSITIONS: Record<RectLayout, [P3, P3, P3]> = {
  spread: [[-5, 6, 2], [ 0, 7, 2], [ 5, 6, 2]],  // horizontal row in front of subject
  left:   [[-8, 4, 0], [-8, 6, 2], [-8, 8,-2]],  // viewer's left wall
  right:  [[ 8, 4, 0], [ 8, 6, 2], [ 8, 8,-2]],  // viewer's right wall
  front:  [[-3, 5, 7], [ 0, 6, 7], [ 3, 5, 7]],  // close to camera (footlights)
  back:   [[-3, 6,-4], [ 0, 7,-4], [ 3, 6,-4]],  // behind subject
  above:  [[-3,11, 0], [ 0,11, 2], [ 3,11,-2]],  // overhead cluster
};

export interface SceneSettings {
  lightMode: LightMode;
  // ── SpotLight params (spotlight example GUI) ───────────────────────────────
  color:           number;
  intensity:       number;
  distance:        number;
  angle:           number;
  penumbra:        number;
  decay:           number;
  focus:           number;
  shadowIntensity: number;
  mapType:         'disturb' | 'colors' | 'uv' | 'none';
  disturbColorCycle: boolean;
  lightSpeed:      number;
  // ── RectArea params (rectarea mode) ───────────────────────────────────────
  rectIntensity:   number;
  rectLayout:      RectLayout;
  // ── PointLight params (traa mode) ─────────────────────────────────────────
  pointIntensity:  number;
  // ── Glow sprites ──────────────────────────────────────────────────────────
  showGlow:        boolean;
  // ── Camera ────────────────────────────────────────────────────────────────
  cameraPreset:    CameraPreset;
  cameraSpeed:     number;   // auto-rotation speed 0.05–1.0
  // ── Cover art ─────────────────────────────────────────────────────────────
  coverOpacity:    number;
  coverScale:      number;
  // ── Scene selector ────────────────────────────────────────────────────────
  sceneType:        'lights' | 'particles';
  // ── Particle scene settings ───────────────────────────────────────────────
  particleLifetime: number;  // 0.5–8  default 3
  particleSize:     number;  // 1–30   default 10
  particleSpeed:    number;  // 0.1–3  default 1
  particleBloom:    number;  // 0–2    default 0.8
  // ── Output ────────────────────────────────────────────────────────────────
  orientation:  'landscape' | 'portrait';
  videoBitrate: 'good' | 'high' | 'max';  // 8 / 16 / 40 Mbps
}

export const DEFAULT_SETTINGS: SceneSettings = {
  lightMode:       'spotlight',
  color:           0xffffff,
  intensity:       100,
  distance:        0,
  angle:           Math.PI / 6,
  penumbra:        1,
  decay:           2,
  focus:           1,
  shadowIntensity: 1,
  mapType:         'disturb',
  disturbColorCycle: true,
  lightSpeed:      1,
  rectIntensity:   8,
  rectLayout:      'spread',
  pointIntensity:  3,
  showGlow:        true,
  cameraPreset:    'front',
  cameraSpeed:     0.2,
  coverOpacity:    0.65,
  coverScale:      1,
  sceneType:        'lights',
  particleLifetime: 12,
  particleSize:     10,
  particleSpeed:    1,
  particleBloom:    0.8,
  orientation:      'landscape',
  videoBitrate:     'high',
};

export interface CanvasBackgroundHandle {
  canvas:  HTMLCanvasElement | null;
  setTime: (t: number) => void;
}

interface Props {
  coverImageUrl: string | null;
  settings:      SceneSettings;
}

// ── Procedural SpotLight textures ─────────────────────────────────────────────

function makeDisturbTexture(): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#111';
  ctx.fillRect(0, 0, size, size);
  const rng = (n: number) => Math.sin(n * 127.1 + 311.7) * 0.5 + 0.5;
  for (let i = 0; i < 60; i++) {
    const x = rng(i * 3.1) * size, y = rng(i * 7.3) * size;
    const r = 30 + rng(i * 2.7) * 120;
    const v = Math.floor(rng(i * 5.9) * 200 + 55);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${v},${v},${v},0.55)`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const t = new THREE.CanvasTexture(c);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeColorsTexture(): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const g = ctx.createConicGradient(0, size / 2, size / 2);
  ['#ff0080','#ff8000','#ffff00','#00ff80','#0080ff','#8000ff','#ff0080']
    .forEach((col, i, a) => g.addColorStop(i / (a.length - 1), col));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const e = ctx.createRadialGradient(size/2, size/2, size*0.1, size/2, size/2, size*0.7);
  e.addColorStop(0, 'rgba(0,0,0,0)');
  e.addColorStop(1, 'rgba(0,0,0,0.6)');
  ctx.fillStyle = e;
  ctx.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeUVTexture(): THREE.CanvasTexture {
  const size = 512, gridN = 8, cell = size / gridN;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  for (let row = 0; row < gridN; row++) {
    for (let col = 0; col < gridN; col++) {
      ctx.fillStyle = `rgb(${Math.floor((col/gridN)*255)},${Math.floor((row/gridN)*255)},100)`;
      ctx.fillRect(col*cell, row*cell, cell, cell);
      ctx.strokeStyle = 'rgba(255,255,255,0.3)';
      ctx.strokeRect(col*cell, row*cell, cell, cell);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Soft radial gradient used by glow sprites */
function makeGlowTexture(): THREE.CanvasTexture {
  const size = 256, half = size / 2;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(half, half, 0, half, half, half);
  g.addColorStop(0,    'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,255,255,0.6)');
  g.addColorStop(0.6,  'rgba(255,255,255,0.08)');
  g.addColorStop(1,    'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Replicates createRectLightMesh() from the volumetric rect area example */
function attachRectPanel(light: THREE.RectAreaLight): THREE.MeshBasicMaterial {
  const geo = new THREE.PlaneGeometry(light.width, light.height);
  const frontMat = new THREE.MeshBasicMaterial({ color: light.color, side: THREE.BackSide });
  const front = new THREE.Mesh(geo, frontMat);
  front.position.z = 0.01;
  light.add(front);
  const back = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x111111 }));
  back.position.z = 0.08;
  light.add(back);
  return frontMat;
}

// ─────────────────────────────────────────────────────────────────────────────

const CanvasBackground = forwardRef<CanvasBackgroundHandle, Props>(
  ({ coverImageUrl, settings }, ref) => {
    const mountRef    = useRef<HTMLDivElement>(null);
    const canvasRef   = useRef<HTMLCanvasElement | null>(null);
    const timeRef     = useRef(0);
    const settingsRef = useRef(settings);
    settingsRef.current = settings;

    useImperativeHandle(ref, () => ({
      get canvas() { return canvasRef.current; },
      setTime(t: number) { timeRef.current = t; },
    }));

    useEffect(() => {
      const mount = mountRef.current;
      if (!mount) return;

      // ── Renderer ──────────────────────────────────────────────────────────
      const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.setSize(mount.clientWidth, mount.clientHeight);
      const neutralTM = (THREE as unknown as Record<string, THREE.ToneMapping>)['NeutralToneMapping'];
      renderer.toneMapping = neutralTM ?? THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFShadowMap;
      mount.appendChild(renderer.domElement);
      canvasRef.current = renderer.domElement;

      // Lazy-load RectAreaLight LUTs (needed for MeshStandardMaterial)
      import('three/examples/jsm/lights/RectAreaLightUniformsLib.js')
        .then((m) => m.RectAreaLightUniformsLib.init())
        .catch(() => {});

      // ── Scene / Camera ────────────────────────────────────────────────────
      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(40, mount.clientWidth / mount.clientHeight, 0.1, 100);
      // Start at 'front' preset
      camera.position.set(0, 3, 10);
      camera.lookAt(0, 1, 0);

      // Camera animation state
      const camTargetPos  = new THREE.Vector3(0, 3, 10);
      const camLookTarget = new THREE.Vector3(0, 1, 0);
      let   autoAngle     = Math.atan2(10, 0); // start at 'front' angle

      // ── Textures ──────────────────────────────────────────────────────────
      const textures: Record<string, THREE.CanvasTexture | null> = {
        disturb: makeDisturbTexture(),
        colors:  makeColorsTexture(),
        uv:      makeUVTexture(),
        none:    null,
      };
      const glowTex = makeGlowTexture();

      // ── Surfaces — MeshStandardMaterial supports all light types ──────────
      // Ground (same colour as spotlight example: 0xbcbcbc)
      const ground = new THREE.Mesh(
        new THREE.PlaneGeometry(20, 20),
        new THREE.MeshStandardMaterial({ color: 0xbcbcbc, roughness: 0.8, metalness: 0 })
      );
      ground.position.set(0, -1, 0);
      ground.rotation.x = -Math.PI / 2;
      ground.receiveShadow = true;
      scene.add(ground);

      // Back wall (not in original examples but helps visualise beams)
      const wall = new THREE.Mesh(
        new THREE.PlaneGeometry(20, 12),
        new THREE.MeshStandardMaterial({ color: 0x888888, roughness: 0.9 })
      );
      wall.position.set(0, 5, -8);
      wall.receiveShadow = true;
      scene.add(wall);

      // ── [SHARED] HemisphereLight — present in all modes ───────────────────
      const hemi = new THREE.HemisphereLight(0xffffff, 0x8d8d8d, 0.25);
      scene.add(hemi);

      // ══════════════════════════════════════════════════════════════════════
      // MODE: spotlight — Three.js spotlight example
      //   SpotLight with projected texture map, orbiting at radius 2.5
      // ══════════════════════════════════════════════════════════════════════
      const s0 = settingsRef.current;
      const spotLight = new THREE.SpotLight(s0.color, s0.intensity);
      spotLight.name     = 'spotLight';
      spotLight.map      = textures[s0.mapType] ?? null;
      spotLight.position.set(2.5, 5, 2.5);
      spotLight.angle    = s0.angle;
      spotLight.penumbra = s0.penumbra;
      spotLight.decay    = s0.decay;
      spotLight.distance = s0.distance;
      spotLight.castShadow = true;
      spotLight.shadow.mapSize.set(1024, 1024);
      spotLight.shadow.camera.near = 2;
      spotLight.shadow.camera.far  = 10;
      if ('focus'     in spotLight.shadow) (spotLight.shadow as unknown as { focus: number }).focus = s0.focus;
      if ('intensity' in spotLight.shadow) (spotLight.shadow as unknown as { intensity: number }).intensity = s0.shadowIntensity;
      scene.add(spotLight);
      scene.add(spotLight.target); // target stays at world origin

      // ══════════════════════════════════════════════════════════════════════
      // MODE: rectarea — Volumetric rect area lighting example
      //   Three RectAreaLights (RGB) + panel meshes, rotating at example speeds:
      //   rectLight1.rotation.y += -delta
      //   rectLight2.rotation.y += delta * 0.5
      //   rectLight3.rotation.y += delta
      //   Positions identical to example: (-5,6,5), (0,6,5), (5,6,5)
      // ══════════════════════════════════════════════════════════════════════
      const RECT_COLORS = [0xff0000, 0x00ff00, 0x0000ff] as const;

      const rectLight1 = new THREE.RectAreaLight(RECT_COLORS[0], s0.rectIntensity, 4, 10);
      rectLight1.position.set(-5, 6, 5);
      scene.add(rectLight1);

      const rectLight2 = new THREE.RectAreaLight(RECT_COLORS[1], s0.rectIntensity, 4, 10);
      rectLight2.position.set(0, 6, 5);
      scene.add(rectLight2);

      const rectLight3 = new THREE.RectAreaLight(RECT_COLORS[2], s0.rectIntensity, 4, 10);
      rectLight3.position.set(5, 6, 5);
      scene.add(rectLight3);

      const rectLights = [rectLight1, rectLight2, rectLight3];
      const rectPanelMats = rectLights.map(attachRectPanel);

      // Glow sprites attached to each rect light (volumetric simulation)
      const rectGlowSprites = rectLights.map((light, i) => {
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
          map: glowTex,
          color: RECT_COLORS[i],
          blending: THREE.AdditiveBlending,
          transparent: true,
          depthWrite: false,
          opacity: 0.55,
        }));
        sprite.scale.setScalar(5);
        sprite.position.z = -0.5;
        light.add(sprite);
        return sprite;
      });

      // ══════════════════════════════════════════════════════════════════════
      // MODE: traa — TRAA volumetric example
      //   PointLight (amber, orbits in 3 axes) + SpotLight (cos orbit, lookAt)
      //   Orbit formula from example:
      //     pointLight: sin(t*0.7), cos(t*0.5), cos(t*0.3) — scale 2.4
      //     spotLight:  cos(t*0.3) on X, lookAt origin
      // ══════════════════════════════════════════════════════════════════════
      const pointLight = new THREE.PointLight(0xf9bb50, s0.pointIntensity, 100);
      pointLight.castShadow = false;
      scene.add(pointLight);

      const pointGlow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTex,
        color: 0xf9bb50,
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
        opacity: 0.7,
      }));
      pointGlow.scale.setScalar(3);
      pointLight.add(pointGlow);

      // ── Cover art ─────────────────────────────────────────────────────────
      let coverMesh: THREE.Mesh | null = null;
      const buildCover = (url: string) => {
        if (coverMesh) {
          scene.remove(coverMesh);
          (coverMesh.material as THREE.MeshBasicMaterial).map?.dispose();
          coverMesh.geometry.dispose();
          (coverMesh.material as THREE.MeshBasicMaterial).dispose();
          coverMesh = null;
        }
        new THREE.TextureLoader().load(url, (tex) => {
          const aspect = tex.image.width / tex.image.height;
          const h = 3 * settingsRef.current.coverScale;
          coverMesh = new THREE.Mesh(
            new THREE.PlaneGeometry(h * aspect, h),
            new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: settingsRef.current.coverOpacity })
          );
          coverMesh.position.set(0, 1, 0);
          scene.add(coverMesh);
        });
      };
      if (coverImageUrl) buildCover(coverImageUrl);

      // ── Resize ─────────────────────────────────────────────────────────────
      const onResize = () => {
        if (!mount) return;
        renderer.setSize(mount.clientWidth, mount.clientHeight);
        camera.aspect = mount.clientWidth / mount.clientHeight;
        camera.updateProjectionMatrix();
      };
      window.addEventListener('resize', onResize);

      // ── Animation loop ────────────────────────────────────────────────────
      let animId: number;
      let prevFrameTime = performance.now();

      const animate = () => {
        animId = requestAnimationFrame(animate);

        const now   = performance.now();
        const delta = Math.min((now - prevFrameTime) * 0.001, 0.05);
        prevFrameTime = now;

        const s    = settingsRef.current;
        const mode = s.lightMode;
        const spd  = s.lightSpeed;
        const realT = now * 0.001; // real seconds

        // ── Deactivate / hide all mode-specific lights first ─────────────
        spotLight.intensity  = 0;
        pointLight.intensity = 0;
        // Setting visible=false also hides all children (panel meshes + glow sprites)
        rectLights.forEach((l) => { l.intensity = 0; l.visible = false; });

        // ── Glow defaults off ─────────────────────────────────────────────
        rectGlowSprites.forEach((sp) => { (sp.material as THREE.SpriteMaterial).opacity = 0; });
        (pointGlow.material as THREE.SpriteMaterial).opacity = 0;

        // ══════════════════════════════════════════════════════════════════
        if (mode === 'spotlight') {
          // Orbit formula: cos(time)*2.5 / sin(time)*2.5 — exact spotlight example
          const time = (realT / 3) * spd;
          spotLight.position.x = Math.cos(time) * 2.5;
          spotLight.position.z = Math.sin(time) * 2.5;
          spotLight.position.y = 5;

          // Color: static or HSL cycling through disturb map
          if (s.disturbColorCycle && s.mapType === 'disturb') {
            spotLight.color.setHSL((time / 40) % 1, 0.9, 0.65);
          } else {
            spotLight.color.setHex(s.color);
          }
          spotLight.intensity   = s.intensity;
          spotLight.distance    = s.distance;
          spotLight.angle       = s.angle;
          spotLight.penumbra    = s.penumbra;
          spotLight.decay       = s.decay;
          spotLight.map         = textures[s.mapType] ?? null;
          if ('focus'     in spotLight.shadow) (spotLight.shadow as unknown as { focus: number }).focus = s.focus;
          if ('intensity' in spotLight.shadow) (spotLight.shadow as unknown as { intensity: number }).intensity = s.shadowIntensity;

        // ══════════════════════════════════════════════════════════════════
        } else if (mode === 'rectarea') {
          // Apply preset positions from the layout selector
          const pos = RECT_POSITIONS[s.rectLayout];
          rectLights.forEach((l, i) => {
            l.visible   = true;
            l.intensity = s.rectIntensity;
            l.position.set(...pos[i]);
            rectPanelMats[i].color.setHex(RECT_COLORS[i]);
          });

          // Rotation speeds from example: -delta, +delta*0.5, +delta
          rectLight1.rotation.y -= delta * spd;
          rectLight2.rotation.y += delta * 0.5 * spd;
          rectLight3.rotation.y += delta * spd;

          if (s.showGlow) {
            rectGlowSprites.forEach((sp) => { (sp.material as THREE.SpriteMaterial).opacity = 0.55; });
          }

        // ══════════════════════════════════════════════════════════════════
        } else if (mode === 'traa') {
          // TRAA example orbit formulas (animationTime → realT * spd)
          const t     = realT * spd;
          const scale = 2.4;

          // PointLight: sin/cos 3-axis orbit
          pointLight.position.x = Math.sin(t * 0.7) * scale;
          pointLight.position.y = 1.5 + Math.cos(t * 0.5) * 1.2; // keep above floor
          pointLight.position.z = Math.cos(t * 0.3) * scale;
          pointLight.intensity  = s.pointIntensity;

          // SpotLight: cos on X only, always lookAt origin
          // (spotLight.target is at origin, so position movement auto-aims it)
          spotLight.position.x = Math.cos(t * 0.3) * scale;
          spotLight.position.y = 5;
          spotLight.position.z = Math.sin(t * 0.15) * scale;
          // TRAA example uses colors.png map on the spotLight
          spotLight.map         = textures['colors'] ?? null;
          spotLight.color.setHex(0xffffff);
          spotLight.intensity   = s.intensity;
          spotLight.angle       = s.angle;
          spotLight.penumbra    = s.penumbra;
          spotLight.decay       = s.decay;
          spotLight.distance    = s.distance;

          if (s.showGlow) {
            (pointGlow.material as THREE.SpriteMaterial).opacity = 0.7;
          }
        }

        // ── Camera preset / auto-rotation ────────────────────────────────
        if (s.cameraPreset === 'auto') {
          autoAngle += delta * s.cameraSpeed * 0.5;
          camTargetPos.set(Math.cos(autoAngle) * 10, 3, Math.sin(autoAngle) * 10);
          camLookTarget.set(0, 1, 0);
        } else {
          const cp = CAMERA_PRESETS[s.cameraPreset];
          camTargetPos.set(...cp.pos);
          camLookTarget.set(...cp.target);
        }
        camera.position.lerp(camTargetPos, 0.04);
        camera.lookAt(camLookTarget);
        camera.updateProjectionMatrix();

        // ── Cover ─────────────────────────────────────────────────────────
        if (coverMesh) {
          coverMesh.quaternion.copy(camera.quaternion);
          coverMesh.position.y = 1 + Math.sin(realT * spd * 0.6) * 0.07;
          (coverMesh.material as THREE.MeshBasicMaterial).opacity = s.coverOpacity;
        }

        renderer.render(scene, camera);
      };

      animate();

      return () => {
        cancelAnimationFrame(animId);
        window.removeEventListener('resize', onResize);
        glowTex.dispose();
        Object.values(textures).forEach((t) => t?.dispose());
        renderer.dispose();
        if (mount.contains(renderer.domElement)) mount.removeChild(renderer.domElement);
      };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    return (
      <div ref={mountRef} className="w-full h-full" style={{ background: '#000' }} />
    );
  }
);

CanvasBackground.displayName = 'CanvasBackground';
export default CanvasBackground;
