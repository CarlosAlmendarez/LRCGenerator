'use client';

import { useEffect, useRef, forwardRef, useImperativeHandle } from 'react';
import * as THREE from 'three';
import type { CanvasBackgroundHandle, SceneSettings } from './CanvasBackground';

// ── Constants ─────────────────────────────────────────────────────────────────
const N      = 800;   // max live particles — with spawnRate=1/point, gives ~3.3s of trail history
const STRIDE = 8;     // x y z vx vy vz life hue

// ── 4 auto-spawn points — each follows its own Lissajous path ─────────────────
// Fields: frequencies and amplitudes for X/Y/Z + hue offset so each trail has
// a distinct base color that rotates with the global colorOffset.
const SPAWN_DEFS = [
  // Point A — original: wide figure-8 in XY
  { fx1: 0.37, ax1: 3.5, fx2: 0.13, ax2: 1.2,
    fy1: 0.29, ay1: 2.5, fy2: 0.17, ay2: 0.9,
    fz:  0.23, az:  0.8, px: 0.0, py: 0.0, hueOff: 0.00 },
  // Point B — faster, tighter loop, slightly behind
  { fx1: 0.53, ax1: 2.8, fx2: 0.31, ax2: 1.0,
    fy1: 0.41, ay1: 2.1, fy2: 0.23, ay2: 1.2,
    fz:  0.37, az:  1.1, px: 1.1, py: 0.7, hueOff: 0.25 },
  // Point C — slow, large amplitude, counterphase
  { fx1: 0.19, ax1: 4.2, fx2: 0.43, ax2: 0.8,
    fy1: 0.31, ay1: 1.6, fy2: 0.11, ay2: 1.5,
    fz:  0.17, az:  0.6, px: 2.2, py: 1.5, hueOff: 0.50 },
  // Point D — mid-speed, compressed vertical travel
  { fx1: 0.43, ax1: 3.0, fx2: 0.17, ax2: 1.6,
    fy1: 0.23, ay1: 1.9, fy2: 0.37, ay2: 0.7,
    fz:  0.29, az:  1.3, px: 3.3, py: 2.1, hueOff: 0.75 },
] as const;

// ── Helpers ───────────────────────────────────────────────────────────────────

function fbm3(px: number, py: number, pz: number, t: number): [number, number, number] {
  let ax = 0, ay = 0, az = 0, amp = 1.0, freq = 1.0, total = 0.0;
  for (let oct = 0; oct < 3; oct++) {
    ax += Math.sin(px * freq + pz * freq * 0.8 + t * 0.7 + 13.0 + oct * 4.1) * amp;
    ay += Math.sin(py * freq * 1.1 + px * freq + t * 0.5 +  7.3 + oct * 3.7) * amp;
    az += Math.cos(pz * freq * 0.9 + py * freq + t * 0.3 +  2.1 + oct * 5.2) * amp;
    total += amp; amp *= 0.5; freq *= 2.0;
  }
  return [ax / total, ay / total, az / total];
}

function hsl2rgb(h: number, s: number, l: number): [number, number, number] {
  h = ((h % 1) + 1) % 1;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs((h * 6) % 2 - 1));
  const m = l - c / 2;
  const lut: [number, number, number][] = [
    [c,x,0],[x,c,0],[0,c,x],[0,x,c],[x,0,c],[c,0,x],
  ];
  const [r, g, b] = lut[Math.floor(h * 6) % 6] ?? [0,0,0];
  return [r + m, g + m, b + m];
}

function makeParticleTex(): THREE.CanvasTexture {
  const sz = 128;
  const c = document.createElement('canvas');
  c.width = c.height = sz;
  const ctx = c.getContext('2d')!;
  const h = sz / 2;
  const g = ctx.createRadialGradient(h, h, 0, h, h, h);
  g.addColorStop(0,   'rgba(255,255,255,1)');
  g.addColorStop(0.4, 'rgba(255,255,255,0.6)');
  g.addColorStop(1,   'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, sz, sz);
  return new THREE.CanvasTexture(c);
}

// ── Component ─────────────────────────────────────────────────────────────────

interface Props { settings: SceneSettings }

const ParticleBackground = forwardRef<CanvasBackgroundHandle, Props>(
  ({ settings }, ref) => {
    const mountRef    = useRef<HTMLDivElement>(null);
    const canvasRef   = useRef<HTMLCanvasElement | null>(null);
    const settingsRef = useRef(settings);
    settingsRef.current = settings;

    useImperativeHandle(ref, () => ({
      get canvas() { return canvasRef.current; },
      setTime(_t: number) {},
    }));

    useEffect(() => {
      const mount = mountRef.current;
      if (!mount) return;

      // ── Renderer ───────────────────────────────────────────────────────────
      const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.setSize(mount.clientWidth, mount.clientHeight);
      renderer.setClearColor(0x14171a);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.0;
      mount.appendChild(renderer.domElement);
      canvasRef.current = renderer.domElement;

      // ── Scene / Camera ─────────────────────────────────────────────────────
      const scene  = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(60, mount.clientWidth / mount.clientHeight, 0.1, 200);
      camera.position.set(0, 0, 10);

      // ── Background: inverted icosahedron ───────────────────────────────────
      const bgGeo = new THREE.IcosahedronGeometry(80, 4);
      const bgMat = new THREE.MeshStandardMaterial({
        color: 0x000000, roughness: 0.4, metalness: 0.9, flatShading: true, side: THREE.BackSide,
      });
      scene.add(new THREE.Mesh(bgGeo, bgMat));
      const bgLight = new THREE.PointLight(0xffffff, 3000, 500);
      scene.add(bgLight);

      // ── Particle point cloud ───────────────────────────────────────────────
      const ptPos = new Float32Array(N * 3);
      const ptCol = new Float32Array(N * 3);
      const ptGeo = new THREE.BufferGeometry();
      ptGeo.setAttribute('position', new THREE.BufferAttribute(ptPos, 3));
      ptGeo.setAttribute('color',    new THREE.BufferAttribute(ptCol, 3));

      const ptTex = makeParticleTex();
      const ptMat = new THREE.PointsMaterial({
        size: 0.15, sizeAttenuation: true, vertexColors: true,
        blending: THREE.AdditiveBlending, depthWrite: false,
        transparent: true, map: ptTex, alphaTest: 0.001,
      });
      const ptMesh = new THREE.Points(ptGeo, ptMat);
      ptMesh.frustumCulled = false;
      scene.add(ptMesh);

      // ── Links ──────────────────────────────────────────────────────────────
      const lkPos = new Float32Array(N * 4 * 3);
      const lkCol = new Float32Array(N * 4 * 3);
      const lkGeo = new THREE.BufferGeometry();
      lkGeo.setAttribute('position', new THREE.BufferAttribute(lkPos, 3));
      lkGeo.setAttribute('color',    new THREE.BufferAttribute(lkCol, 3));
      const lkMat = new THREE.LineBasicMaterial({
        vertexColors: true, transparent: true,
        depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
      });
      const lkMesh = new THREE.LineSegments(lkGeo, lkMat);
      lkMesh.frustumCulled = false;
      scene.add(lkMesh);

      // ── Particle data ──────────────────────────────────────────────────────
      const pd = new Float32Array(N * STRIDE);
      for (let i = 0; i < N; i++) pd[i * STRIDE + 6] = -1;

      let spawnIdx = 0;
      let colorOff = 0;

      function spawn(sx: number, sy: number, sz: number, hue: number) {
        const base  = (spawnIdx % N) * STRIDE;
        const theta = Math.random() * Math.PI * 2;
        const phi   = Math.acos(2 * Math.random() - 1);
        // Reduced initial velocity (2 instead of 5) → particles stay near trail path longer
        const v = 2.0;
        pd[base]     = sx + (Math.random() - 0.5) * 0.05;
        pd[base + 1] = sy + (Math.random() - 0.5) * 0.05;
        pd[base + 2] = sz + (Math.random() - 0.5) * 0.05;
        pd[base + 3] = Math.sin(phi) * Math.cos(theta) * v;
        pd[base + 4] = Math.sin(phi) * Math.sin(theta) * v;
        pd[base + 5] = Math.cos(phi) * v;
        pd[base + 6] = 1.0;
        pd[base + 7] = hue;
        spawnIdx++;
      }

      // ── Post-processing (bloom) ────────────────────────────────────────────
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const composerBox = { c: null as any, bloom: null as any };
      let composerReady = false;

      Promise.all([
        import('three/examples/jsm/postprocessing/EffectComposer.js'),
        import('three/examples/jsm/postprocessing/RenderPass.js'),
        import('three/examples/jsm/postprocessing/UnrealBloomPass.js'),
      ]).then(([{ EffectComposer }, { RenderPass }, { UnrealBloomPass }]) => {
        if (!mount) return;
        const comp = new EffectComposer(renderer);
        comp.addPass(new RenderPass(scene, camera));
        const bp = new UnrealBloomPass(
          new THREE.Vector2(mount.clientWidth, mount.clientHeight),
          0.8, 0.4, 0.0,
        );
        comp.addPass(bp);
        composerBox.c = comp; composerBox.bloom = bp; composerReady = true;
      });

      // ── Mouse ──────────────────────────────────────────────────────────────
      const mouseNDC   = new THREE.Vector2(0, 0);
      const mouseWorld = new THREE.Vector3(0, 0, 0);
      const prevMouseW = new THREE.Vector3(0, 0, 0);
      const raycaster  = new THREE.Raycaster();
      const rayPlane   = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);

      const onMouseMove = (e: MouseEvent) => {
        const r = mount.getBoundingClientRect();
        mouseNDC.x =  ((e.clientX - r.left) / r.width)  * 2 - 1;
        mouseNDC.y = -((e.clientY - r.top)  / r.height) * 2 + 1;
      };
      window.addEventListener('mousemove', onMouseMove);

      // ── Resize ─────────────────────────────────────────────────────────────
      const onResize = () => {
        const w = mount.clientWidth, h = mount.clientHeight;
        renderer.setSize(w, h); camera.aspect = w / h;
        camera.updateProjectionMatrix(); composerBox.c?.setSize(w, h);
      };
      window.addEventListener('resize', onResize);

      // ── Previous positions for all 4 spawn points ─────────────────────────
      // Each entry: [prevX, prevY, prevZ]
      const prevSpawn = SPAWN_DEFS.map(() => [0, 0, 0] as [number, number, number]);
      // Fractional spawn accumulators — allows sub-1 spawn rates without gaps
      const spawnAccum = SPAWN_DEFS.map(() => 0);

      // ── Animation loop ─────────────────────────────────────────────────────
      let animId: number;
      let prevNow = performance.now();

      function animate() {
        animId = requestAnimationFrame(animate);
        const now = performance.now();
        const dt  = Math.min((now - prevNow) * 0.001, 0.05);
        prevNow = now;
        const t = now * 0.001;

        const s        = settingsRef.current;
        const speed    = s.particleSpeed;
        const lifetime = s.particleLifetime;

        if (composerReady) composerBox.bloom.strength = s.particleBloom;
        ptMat.size = s.particleSize * 0.015;
        colorOff += dt * 0.3 * speed;

        raycaster.setFromCamera(mouseNDC, camera);
        raycaster.ray.intersectPlane(rayPlane, mouseWorld);

        // ── Spawn from each of the 4 Lissajous points ─────────────────────────
        // Rate = 1/3 per point per frame → buffer lasts N/(rate*4*fps) ≈ 10s → 3× longer trails
        const ratePerPoint = (1 / 3) * speed;

        for (let p = 0; p < SPAWN_DEFS.length; p++) {
          const d = SPAWN_DEFS[p];
          const ts = t + d.px; // per-point phase offset

          // Lissajous position for this point
          const curX = Math.sin(ts * d.fx1) * d.ax1 + Math.sin(ts * d.fx2 + d.px) * d.ax2;
          const curY = Math.cos(ts * d.fy1) * d.ay1 + Math.cos(ts * d.fy2 + d.py) * d.ay2;
          const curZ = Math.sin(ts * d.fz)  * d.az;

          const [prevX, prevY, prevZ] = prevSpawn[p];

          spawnAccum[p] += ratePerPoint;
          while (spawnAccum[p] >= 1) {
            // Interpolate between prev and cur position for smooth trails even at low rates
            const f = spawnAccum[p] % 1;
            spawn(
              prevX + (curX - prevX) * (1 - f),
              prevY + (curY - prevY) * (1 - f),
              prevZ + (curZ - prevZ) * (1 - f),
              colorOff + d.hueOff + Math.random() * 0.15,
            );
            spawnAccum[p] -= 1;
          }

          prevSpawn[p][0] = curX;
          prevSpawn[p][1] = curY;
          prevSpawn[p][2] = curZ;
        }

        // ── Mouse spawn (secondary) ──────────────────────────────────────────
        if (mouseWorld.lengthSq() > 0.01) {
          for (let i = 0; i < 3; i++) {
            const f = i / 2;
            spawn(
              prevMouseW.x + (mouseWorld.x - prevMouseW.x) * f,
              prevMouseW.y + (mouseWorld.y - prevMouseW.y) * f,
              mouseWorld.z,
              colorOff + 0.5 + Math.random() * 0.4,
            );
          }
        }
        prevMouseW.copy(mouseWorld);

        // ── Update particles ─────────────────────────────────────────────────
        // Very slow drift (0.04) → particles barely move, staying near their spawn path
        const scaledDt    = dt * 0.04 * speed;
        const invLifetime = 1.0 / lifetime;

        for (let i = 0; i < N; i++) {
          const b    = i * STRIDE;
          const life = pd[b + 6];

          if (life <= 0) {
            ptPos.fill(0, i * 3, i * 3 + 3);
            ptCol.fill(0, i * 3, i * 3 + 3);
            lkPos.fill(0, i * 12, i * 12 + 12);
            lkCol.fill(0, i * 12, i * 12 + 12);
            continue;
          }

          // Turbulence
          const [tx, ty, tz] = fbm3(pd[b], pd[b+1], pd[b+2], t * speed);
          pd[b+3] += tx * (life + 0.01);
          pd[b+4] += ty * (life + 0.01);
          pd[b+5] += tz * (life + 0.01);
          // Very low friction (0.998) → velocity persists longer → straighter, longer trails
          pd[b+3] *= 0.998;
          pd[b+4] *= 0.998;
          pd[b+5] *= 0.998;

          pd[b]   += pd[b+3] * scaledDt;
          pd[b+1] += pd[b+4] * scaledDt;
          pd[b+2] += pd[b+5] * scaledDt;
          pd[b+6] -= dt * invLifetime;

          const l      = Math.max(0, pd[b+6]);
          // Longer plateau before fading: pow(1-l, 0.3) stays bright longer than 0.5
          const bright = Math.pow(1 - l, 0.3) * l * 4;
          const [r, g, bgc] = hsl2rgb(pd[b+7], 1.0, 0.5);

          const pb = i * 3;
          ptPos[pb]   = pd[b];   ptPos[pb+1] = pd[b+1]; ptPos[pb+2] = pd[b+2];
          ptCol[pb]   = r*bright; ptCol[pb+1] = g*bright; ptCol[pb+2] = bgc*bright;

          // ── 2 nearest alive neighbors ────────────────────────────────────
          let d1 = Infinity, d2 = Infinity, j1 = -1, j2 = -1;
          for (let j = 0; j < N; j++) {
            if (j === i) continue;
            const jb = j * STRIDE;
            if (pd[jb+6] <= 0) continue;
            const dx = pd[b]-pd[jb], dy = pd[b+1]-pd[jb+1], dz = pd[b+2]-pd[jb+2];
            const d  = dx*dx + dy*dy + dz*dz;
            if      (d < d1) { d2=d1; j2=j1; d1=d; j1=j; }
            else if (d < d2) { d2=d; j2=j; }
          }

          const lb = i * 12;
          if (j1 >= 0) {
            const qb = j1 * STRIDE;
            const lf = Math.pow(Math.max(0, Math.min(pd[qb+6], l)), 0.8);
            lkPos[lb]=pd[b]; lkPos[lb+1]=pd[b+1]; lkPos[lb+2]=pd[b+2];
            lkPos[lb+3]=pd[qb]; lkPos[lb+4]=pd[qb+1]; lkPos[lb+5]=pd[qb+2];
            lkCol[lb]=r*lf; lkCol[lb+1]=g*lf; lkCol[lb+2]=bgc*lf;
            lkCol[lb+3]=r*lf; lkCol[lb+4]=g*lf; lkCol[lb+5]=bgc*lf;
          } else { lkPos.fill(0,lb,lb+6); lkCol.fill(0,lb,lb+6); }

          if (j2 >= 0) {
            const qb = j2 * STRIDE;
            const lf = Math.pow(Math.max(0, Math.min(pd[qb+6], l)), 0.8);
            lkPos[lb+6]=pd[b]; lkPos[lb+7]=pd[b+1]; lkPos[lb+8]=pd[b+2];
            lkPos[lb+9]=pd[qb]; lkPos[lb+10]=pd[qb+1]; lkPos[lb+11]=pd[qb+2];
            lkCol[lb+6]=r*lf; lkCol[lb+7]=g*lf; lkCol[lb+8]=bgc*lf;
            lkCol[lb+9]=r*lf; lkCol[lb+10]=g*lf; lkCol[lb+11]=bgc*lf;
          } else { lkPos.fill(0,lb+6,lb+12); lkCol.fill(0,lb+6,lb+12); }
        }

        (ptGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
        (ptGeo.attributes.color    as THREE.BufferAttribute).needsUpdate = true;
        (lkGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
        (lkGeo.attributes.color    as THREE.BufferAttribute).needsUpdate = true;

        bgLight.position.set(
          Math.sin(t * 0.5) * 30, Math.cos(t * 0.3) * 30, Math.sin(t * 0.2) * 30,
        );

        if (composerReady) { composerBox.c.render(); }
        else               { renderer.render(scene, camera); }
      }

      animate();

      return () => {
        cancelAnimationFrame(animId);
        window.removeEventListener('resize', onResize);
        window.removeEventListener('mousemove', onMouseMove);
        ptTex.dispose();
        bgGeo.dispose(); bgMat.dispose();
        ptGeo.dispose(); ptMat.dispose();
        lkGeo.dispose(); lkMat.dispose();
        renderer.dispose();
        if (mount.contains(renderer.domElement)) mount.removeChild(renderer.domElement);
      };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    return <div ref={mountRef} className="w-full h-full" style={{ background: '#14171a' }} />;
  },
);

ParticleBackground.displayName = 'ParticleBackground';
export default ParticleBackground;
