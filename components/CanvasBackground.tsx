'use client';

import { useEffect, useRef, forwardRef, useImperativeHandle } from 'react';
import * as THREE from 'three';

// ── Settings — all three example light types combined ─────────────────────────
export interface SceneSettings {
  // ── SpotLight (three.js spotlight example) ────────────────────────────────
  color:           number;   // hex   default 0xffffff
  intensity:       number;   // 0–500 default 100
  distance:        number;   // 0–20  default 0
  angle:           number;   // 0–π/3 default π/6
  penumbra:        number;   // 0–1   default 1
  decay:           number;   // 1–2   default 2
  focus:           number;   // 0–1   default 1
  shadowIntensity: number;   // 0–1   default 1
  mapType:         'disturb' | 'colors' | 'uv' | 'none';
  disturbColorCycle: boolean;
  lightSpeed:      number;   // multiplier for all animations
  // ── RectAreaLights (volumetric rect area example) ─────────────────────────
  rectIntensity:   number;   // 0–30  default 8
  // ── PointLight (TRAA volumetric example) ──────────────────────────────────
  pointIntensity:  number;   // 0–10  default 3
  // ── Volumetric glow sprites (WebGL simulation) ───────────────────────────
  showGlow:        boolean;
  // ── Cover art ─────────────────────────────────────────────────────────────
  coverOpacity:    number;   // 0–1   default 0.65
  coverScale:      number;   // 0.3–2.5 default 1
  // ── Scene selector ────────────────────────────────────────────────────────
  sceneType:       'lights' | 'particles';
  // ── Particle scene settings ───────────────────────────────────────────────
  particleLifetime: number;  // 0.5–8  default 3
  particleSize:     number;  // 1–30   default 10
  particleSpeed:    number;  // 0.1–3  default 1
  particleBloom:    number;  // 0–2    default 0.8
}

export const DEFAULT_SETTINGS: SceneSettings = {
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
  pointIntensity:  3,
  showGlow:        true,
  coverOpacity:    0.65,
  coverScale:      1,
  sceneType:       'lights',
  particleLifetime: 3,
  particleSize:    10,
  particleSpeed:   1,
  particleBloom:   0.8,
};

export interface CanvasBackgroundHandle {
  canvas:  HTMLCanvasElement | null;
  setTime: (t: number) => void;
}

interface Props {
  coverImageUrl: string | null;
  settings:      SceneSettings;
}

// ── Procedural textures for SpotLight projection ──────────────────────────────

function makeDisturbTexture(): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#111';
  ctx.fillRect(0, 0, size, size);
  const rng = (n: number) => Math.sin(n * 127.1 + 311.7) * 0.5 + 0.5;
  for (let i = 0; i < 60; i++) {
    const x = rng(i * 3.1) * size;
    const y = rng(i * 7.3) * size;
    const r = 30 + rng(i * 2.7) * 120;
    const v = Math.floor(rng(i * 5.9) * 200 + 55);
    const grd = ctx.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, `rgba(${v},${v},${v},0.55)`);
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeColorsTexture(): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const grd = ctx.createConicGradient(0, size / 2, size / 2);
  ['#ff0080', '#ff8000', '#ffff00', '#00ff80', '#0080ff', '#8000ff', '#ff0080'].forEach(
    (col, i, arr) => grd.addColorStop(i / (arr.length - 1), col)
  );
  ctx.fillStyle = grd;
  ctx.fillRect(0, 0, size, size);
  const edge = ctx.createRadialGradient(size / 2, size / 2, size * 0.1, size / 2, size / 2, size * 0.7);
  edge.addColorStop(0, 'rgba(0,0,0,0)');
  edge.addColorStop(1, 'rgba(0,0,0,0.6)');
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeUVTexture(): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const gridN = 8;
  const cell = size / gridN;
  for (let row = 0; row < gridN; row++) {
    for (let col = 0; col < gridN; col++) {
      ctx.fillStyle = `rgb(${Math.floor((col / gridN) * 255)},${Math.floor((row / gridN) * 255)},100)`;
      ctx.fillRect(col * cell, row * cell, cell, cell);
      ctx.strokeStyle = 'rgba(255,255,255,0.3)';
      ctx.strokeRect(col * cell, row * cell, cell, cell);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Soft radial gradient — used for glow sprites (volumetric simulation) */
function makeGlowTexture(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const half = size / 2;
  const grd = ctx.createRadialGradient(half, half, 0, half, half, half);
  grd.addColorStop(0,    'rgba(255,255,255,1)');
  grd.addColorStop(0.25, 'rgba(255,255,255,0.6)');
  grd.addColorStop(0.6,  'rgba(255,255,255,0.08)');
  grd.addColorStop(1,    'rgba(0,0,0,0)');
  ctx.fillStyle = grd;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ── RectArea panel meshes — replicates createRectLightMesh() from example ─────
function attachRectPanelMesh(light: THREE.RectAreaLight) {
  const geo = new THREE.PlaneGeometry(light.width, light.height);
  // Front emissive face (BackSide so it glows toward the lit scene)
  const frontMat = new THREE.MeshBasicMaterial({ color: light.color, side: THREE.BackSide });
  const front = new THREE.Mesh(geo, frontMat);
  front.position.z = 0.01;
  light.add(front);
  // Dark housing back
  const back = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x111111 }));
  back.position.z = 0.08;
  light.add(back);
  return frontMat; // returned so color can be synced later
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
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;

      mount.appendChild(renderer.domElement);
      canvasRef.current = renderer.domElement;

      // ── Try to init RectAreaLight LUTs (needed for MeshStandardMaterial) ──
      // Dynamic import so TypeScript doesn't complain about the addons path
      import('three/examples/jsm/lights/RectAreaLightUniformsLib.js')
        .then((m) => m.RectAreaLightUniformsLib.init())
        .catch(() => { /* graceful degradation */ });

      // ── Scene / Camera ────────────────────────────────────────────────────
      const scene = new THREE.Scene();

      const camera = new THREE.PerspectiveCamera(40, mount.clientWidth / mount.clientHeight, 0.1, 100);
      camera.position.set(7, 4, 1);
      camera.lookAt(0, 1, 0);

      // ── Procedural SpotLight textures ─────────────────────────────────────
      const textures: Record<string, THREE.CanvasTexture | null> = {
        disturb: makeDisturbTexture(),
        colors:  makeColorsTexture(),
        uv:      makeUVTexture(),
        none:    null,
      };

      // ── Shared glow texture ───────────────────────────────────────────────
      const glowTex = makeGlowTexture();

      // ── Ground + walls (MeshStandardMaterial for RectAreaLight support) ───
      const ground = new THREE.Mesh(
        new THREE.PlaneGeometry(20, 20),
        new THREE.MeshStandardMaterial({ color: 0xbcbcbc, roughness: 0.8, metalness: 0.1 })
      );
      ground.position.set(0, -1, 0);
      ground.rotation.x = -Math.PI / 2;
      ground.receiveShadow = true;
      scene.add(ground);

      const wall = new THREE.Mesh(
        new THREE.PlaneGeometry(20, 10),
        new THREE.MeshStandardMaterial({ color: 0x888888, roughness: 0.9 })
      );
      wall.position.set(0, 4, -8);
      wall.receiveShadow = true;
      scene.add(wall);

      // ── [1] HemisphereLight + SpotLight — spotlight example ───────────────
      const hemi = new THREE.HemisphereLight(0xffffff, 0x8d8d8d, 0.25);
      scene.add(hemi);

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
      scene.add(spotLight.target); // target at origin by default

      // ── [2] RectAreaLights — volumetric rect area example ─────────────────
      // Three colored area lights (RGB) that rotate at different speeds.
      // Positioned high, looking down+inward at the scene.
      const rectLight1 = new THREE.RectAreaLight(0xff2222, s0.rectIntensity, 4, 8);
      const rectLight2 = new THREE.RectAreaLight(0x22ff44, s0.rectIntensity, 4, 8);
      const rectLight3 = new THREE.RectAreaLight(0x2266ff, s0.rectIntensity, 4, 8);

      // Parent containers handle Y orbit; children hold the light tilted downward
      const rectContainers = [
        new THREE.Object3D(),
        new THREE.Object3D(),
        new THREE.Object3D(),
      ];

      const rectLights = [rectLight1, rectLight2, rectLight3];
      const rectColors = [0xff2222, 0x22ff44, 0x2266ff];
      const rectPanelMats: THREE.MeshBasicMaterial[] = [];

      rectLights.forEach((light, i) => {
        const container = rectContainers[i];
        // Spread containers around the scene at different azimuths
        const azimuth = (i / 3) * Math.PI * 2;
        container.position.set(Math.cos(azimuth) * 5, 7, Math.sin(azimuth) * 5);
        scene.add(container);

        // Tilt the light 35° downward so it illuminates the floor/scene
        light.position.set(0, 0, 0);
        light.rotation.x = -Math.PI / 2.5; // ~72° from vertical = looks down-ish
        container.add(light);

        // Visual panel mesh attached to the light
        const panelMat = attachRectPanelMesh(light);
        rectPanelMats.push(panelMat);

        // Glow sprite for volumetric halo effect
        const glow = new THREE.Sprite(new THREE.SpriteMaterial({
          map: glowTex,
          color: rectColors[i],
          blending: THREE.AdditiveBlending,
          transparent: true,
          depthWrite: false,
          opacity: 0.55,
        }));
        glow.scale.setScalar(4);
        glow.position.z = -0.5;
        light.add(glow);
      });

      // ── [3] PointLight — TRAA volumetric example ──────────────────────────
      // Warm amber orbiting point light (like the teapot scene)
      const pointLight = new THREE.PointLight(0xf9bb50, s0.pointIntensity, 100);
      pointLight.castShadow = false; // skip shadow for perf
      scene.add(pointLight);

      // Glow sprite for point light
      const pointGlow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTex,
        color: 0xf9bb50,
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
        opacity: 0.7,
      }));
      pointGlow.scale.setScalar(2.5);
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

      // Accumulated rotations for rect light containers
      const containerRot = [0, 0, 0];

      const animate = () => {
        animId = requestAnimationFrame(animate);

        const now  = performance.now();
        const delta = Math.min((now - prevFrameTime) * 0.001, 0.05); // cap 50ms
        prevFrameTime = now;

        const s    = settingsRef.current;
        const spd  = s.lightSpeed;

        // real-seconds time (matches TRAA / spotlight formula)
        const realT = now * 0.001;

        // ── [1] SpotLight orbit — exact spotlight example formula ─────────────
        const spotT = (realT / 3) * spd; // performance.now()/3000 * lightSpeed
        spotLight.position.x = Math.cos(spotT) * 2.5;
        spotLight.position.z = Math.sin(spotT) * 2.5;

        // Color (static or cycling hue through disturb map)
        if (s.disturbColorCycle && s.mapType === 'disturb') {
          spotLight.color.setHSL((spotT / 40) % 1, 0.9, 0.65);
        } else {
          spotLight.color.setHex(s.color);
        }
        spotLight.intensity   = s.intensity;
        spotLight.distance    = s.distance;
        spotLight.angle       = s.angle;
        spotLight.penumbra    = s.penumbra;
        spotLight.decay       = s.decay;
        spotLight.map         = textures[s.mapType] ?? null;
        if ('focus'     in spotLight.shadow)
          (spotLight.shadow as unknown as { focus: number }).focus = s.focus;
        if ('intensity' in spotLight.shadow)
          (spotLight.shadow as unknown as { intensity: number }).intensity = s.shadowIntensity;

        // ── [2] RectAreaLights — volumetric example rotation speeds ──────────
        // ratios: -1, +0.5, +1  (same as the volumetric rect area example)
        const rotSpeeds = [-1, 0.5, 1];
        rectContainers.forEach((container, i) => {
          containerRot[i] += delta * spd * rotSpeeds[i];
          container.rotation.y = containerRot[i];
        });

        // Sync intensities + panel mat colors
        rectLights.forEach((light, i) => {
          light.intensity = s.rectIntensity;
          rectPanelMats[i].color.setHex(rectColors[i]);
        });

        // Sync glow sprite visibility
        const glowOpacity = s.showGlow ? 0.55 : 0;
        rectLights.forEach((light) => {
          const sprite = light.children.find((c) => c instanceof THREE.Sprite) as THREE.Sprite | undefined;
          if (sprite) (sprite.material as THREE.SpriteMaterial).opacity = glowOpacity;
        });
        (pointGlow.material as THREE.SpriteMaterial).opacity = s.showGlow ? 0.7 : 0;

        // ── [3] PointLight orbit — TRAA example formula ───────────────────────
        // Original: pointLight.position.x = Math.sin(animationTime * 0.7) * 2.4;
        // We use realT * spd as "animationTime" so lightSpeed controls everything
        const ptT = realT * spd;
        const ptS = 2.4;
        pointLight.position.x = Math.sin(ptT * 0.7) * ptS;
        pointLight.position.y = 1.5 + Math.cos(ptT * 0.5) * 1.2; // keep above floor
        pointLight.position.z = Math.cos(ptT * 0.3) * ptS;
        pointLight.intensity  = s.pointIntensity;

        // ── Cover ─────────────────────────────────────────────────────────────
        if (coverMesh) {
          coverMesh.quaternion.copy(camera.quaternion); // always faces camera
          coverMesh.position.y = 1 + Math.sin(ptT * 0.6) * 0.07;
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
