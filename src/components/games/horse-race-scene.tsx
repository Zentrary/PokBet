"use client";

import { useEffect, useRef, useState } from "react";
import type * as Three from "three";
import { racePosition } from "@/lib/horse-race-scene";

// Presentation only: the server's ranking is never calculated or changed here.
const SILKS = [0xf26a60, 0x5fc6d5, 0xc19aff, 0xf7c560, 0x9acf80, 0xed8ab3];
const HORSES = 6;
const FINISH_X = 57;

function smoothstep(a: number, b: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

export function HorseRaceScene({ ranking, tick, reduced, th }: { ranking: number[]; tick: number; reduced: boolean; th: boolean }) {
  const container = useRef<HTMLDivElement>(null);
  const progress = useRef({ tick: 0, changedAt: 0 });
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => { progress.current = { tick: reduced ? 30 : tick, changedAt: performance.now() }; }, [tick, reduced]);
  useEffect(() => {
    let cancelled = false, frame = 0;
    let renderer: Three.WebGLRenderer | undefined;
    let observer: ResizeObserver | undefined;
    let visibilityObserver: IntersectionObserver | undefined;
    let visible = true;
    const mixers: Three.AnimationMixer[] = [];
    let sceneToDispose: Three.Scene | undefined;
    const root = container.current;
    if (!root) return;
    const host = root;
    async function start() {
      try {
        const THREE = await import("three");
        const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
        const { clone } = await import("three/examples/jsm/utils/SkeletonUtils.js");
        if (cancelled) return;
        const mobile = window.matchMedia("(max-width: 640px)").matches;
        renderer = new THREE.WebGLRenderer({ antialias: !mobile, alpha: false, powerPreference: "low-power" });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1 : 1.5));
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.06;
        if (!mobile) {
          renderer.shadowMap.enabled = true;
          renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        }
        host.appendChild(renderer.domElement);
        renderer.domElement.addEventListener("webglcontextlost", event => { event.preventDefault(); if (!cancelled) setUnavailable(true); });

        const scene = new THREE.Scene();
        sceneToDispose = scene;

        // ── sky, light, weather ────────────────────────────────────────────────
        const sky = document.createElement("canvas");
        sky.width = 32; sky.height = 512;
        const skyCtx = sky.getContext("2d")!;
        const skyGrad = skyCtx.createLinearGradient(0, 0, 0, 512);
        skyGrad.addColorStop(0, "#5fb0ec");
        skyGrad.addColorStop(0.45, "#a9d8f4");
        skyGrad.addColorStop(0.78, "#e8eef0");
        skyGrad.addColorStop(1, "#f7e3bd");
        skyCtx.fillStyle = skyGrad;
        skyCtx.fillRect(0, 0, 32, 512);
        const skyTex = new THREE.CanvasTexture(sky);
        skyTex.colorSpace = THREE.SRGBColorSpace;
        scene.background = skyTex;
        scene.fog = new THREE.Fog(0xd7e6ee, 70, 190);

        scene.add(new THREE.HemisphereLight(0xdff2ff, 0x4a5a3a, 1.35));
        const sun = new THREE.DirectionalLight(0xfff0cd, 2.1);
        sun.position.set(-20, 26, 16);
        if (!mobile) {
          sun.castShadow = true;
          sun.shadow.mapSize.set(2048, 2048);
          sun.shadow.camera.left = -46;
          sun.shadow.camera.right = 46;
          sun.shadow.camera.top = 40;
          sun.shadow.camera.bottom = -40;
          sun.shadow.camera.near = 1;
          sun.shadow.camera.far = 120;
          sun.shadow.bias = -0.0006;
        }
        scene.add(sun);
        scene.add(sun.target);

        // ── ground, track, rails ───────────────────────────────────────────────
        const grassTex = noiseTexture(THREE, "#3f6b41", "#527d4c", 256, 256, 1600);
        grassTex.wrapS = grassTex.wrapT = THREE.RepeatWrapping;
        grassTex.repeat.set(18, 8);
        const ground = new THREE.Mesh(
          new THREE.PlaneGeometry(240, 110),
          new THREE.MeshStandardMaterial({ map: grassTex, roughness: 1, metalness: 0 }),
        );
        ground.rotation.x = -Math.PI / 2;
        ground.position.set(35, -0.06, 0);
        ground.receiveShadow = true;
        scene.add(ground);

        const dirtTex = noiseTexture(THREE, "#a8885f", "#8e6f49", 256, 256, 2200);
        dirtTex.wrapS = dirtTex.wrapT = THREE.RepeatWrapping;
        dirtTex.repeat.set(16, 2);
        const track = new THREE.Mesh(
          new THREE.PlaneGeometry(240, 17),
          new THREE.MeshStandardMaterial({ map: dirtTex, roughness: 1, metalness: 0 }),
        );
        track.rotation.x = -Math.PI / 2;
        track.position.set(35, 0, 0);
        track.receiveShadow = true;
        scene.add(track);

        // lane dividers
        const laneMat = new THREE.MeshStandardMaterial({ color: 0xf3ead6, roughness: 0.9 });
        for (const z of [-5.5, -3.3, -1.1, 1.1, 3.3, 5.5]) {
          const line = new THREE.Mesh(new THREE.BoxGeometry(240, 0.02, 0.09), laneMat);
          line.position.set(35, 0.02, z);
          scene.add(line);
        }

        const postGeo = new THREE.BoxGeometry(0.12, 1.15, 0.12);
        const railGeo = new THREE.BoxGeometry(240, 0.1, 0.1);
        const white = new THREE.MeshStandardMaterial({ color: 0xf6f1e4, roughness: 0.6 });
        const postMesh = new THREE.InstancedMesh(postGeo, white, 2 * (Math.floor((120 - -45) / 5) + 1));
        const postMatrix = new THREE.Matrix4();
        let postIndex = 0;
        for (const z of [-8.6, 8.6]) {
          const rail = new THREE.Mesh(railGeo, white);
          rail.position.set(35, 0.95, z);
          scene.add(rail);
          const rail2 = new THREE.Mesh(railGeo, white);
          rail2.position.set(35, 0.55, z);
          scene.add(rail2);
          for (let x = -45; x <= 120; x += 5) postMesh.setMatrixAt(postIndex++, postMatrix.makeTranslation(x, 0.58, z));
        }
        postMesh.instanceMatrix.needsUpdate = true;
        scene.add(postMesh);

        // finish line: checkered strip + posts + banner
        const checker = document.createElement("canvas");
        checker.width = 128; checker.height = 32;
        const cctx = checker.getContext("2d")!;
        for (let i = 0; i < 16; i++) for (let j = 0; j < 4; j++) {
          cctx.fillStyle = (i + j) % 2 ? "#12241c" : "#f6f1e4";
          cctx.fillRect(i * 8, j * 8, 8, 8);
        }
        const checkerTex = new THREE.CanvasTexture(checker);
        checkerTex.colorSpace = THREE.SRGBColorSpace;
        const finishLine = new THREE.Mesh(
          new THREE.PlaneGeometry(1.2, 17),
          new THREE.MeshBasicMaterial({ map: checkerTex }),
        );
        finishLine.rotation.x = -Math.PI / 2;
        finishLine.position.set(FINISH_X, 0.03, 0);
        scene.add(finishLine);

        const finishPostMat = new THREE.MeshStandardMaterial({ color: 0xc8452c, roughness: 0.5 });
        for (const z of [-8.6, 8.6]) {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 5.4, 12), finishPostMat);
          post.position.set(FINISH_X, 2.7, z);
          scene.add(post);
        }
        const banner = new THREE.Mesh(
          new THREE.BoxGeometry(0.18, 1.1, 17.6),
          new THREE.MeshStandardMaterial({ color: 0x14352a, roughness: 0.7 }),
        );
        banner.position.set(FINISH_X, 5.2, 0);
        scene.add(banner);
        const bannerText = makeTextSprite(THREE, th ? "เส้นชัย" : "FINISH", "#f5d384");
        bannerText.position.set(FINISH_X, 5.2, 0);
        bannerText.scale.set(3.2, 1.5, 1);
        scene.add(bannerText);

        // ── scenery: trees, bushes, grandstand, clouds ────────────────────────
        const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2f, roughness: 1 });
        const leafMats = [0x2f6b3a, 0x3c7d43, 0x4b8a3f].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 1 }));
        let seed = 7;
        const rand = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
        for (let i = 0; i < 18; i++) {
          const x = -38 + i * 7.5 + rand() * 4;
          const z = (i % 2 ? 1 : -1) * (16 + rand() * 16);
          const h = 2.2 + rand() * 2.4;
          const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.26, h * 0.5, 6), trunkMat);
          trunk.position.set(x, h * 0.25, z);
          const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(h * 0.55, 0), leafMats[i % 3]);
          crown.position.set(x, h * 0.75, z);
          crown.castShadow = !mobile;
          scene.add(trunk, crown);
        }
        for (let i = 0; i < 10; i++) {
          const x = -30 + i * 10 + rand() * 5;
          const z = (rand() - 0.5) * 12;
          if (Math.abs(z) < 9) continue;
          const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(0.7 + rand() * 0.7, 0), leafMats[i % 3]);
          bush.position.set(x, 0.5, z);
          scene.add(bush);
        }

        // grandstand on the home straight
        const stand = new THREE.Group();
        const standBase = new THREE.Mesh(
          new THREE.BoxGeometry(34, 5.5, 9),
          new THREE.MeshStandardMaterial({ color: 0x243b32, roughness: 0.85 }),
        );
        standBase.position.y = 2.75;
        const seats = new THREE.Mesh(
          new THREE.BoxGeometry(34, 2.2, 8.2),
          new THREE.MeshStandardMaterial({ color: 0x2f6f5a, roughness: 0.9 }),
        );
        seats.position.set(0, 4.2, 0.2);
        const roof = new THREE.Mesh(
          new THREE.BoxGeometry(38, 0.5, 12),
          new THREE.MeshStandardMaterial({ color: 0xc8452c, roughness: 0.6 }),
        );
        roof.position.set(0, 8.2, 0.5);
        roof.rotation.z = -0.06;
        stand.add(standBase, seats, roof);
        stand.position.set(FINISH_X - 2, 0, 22);
        scene.add(stand);

        // clouds
        const cloudTex = cloudTexture(THREE);
        const clouds: Three.Sprite[] = [];
        for (let i = 0; i < 7; i++) {
          const mat = new THREE.SpriteMaterial({ map: cloudTex, transparent: true, opacity: 0.75, depthWrite: false });
          const cloud = new THREE.Sprite(mat);
          cloud.position.set(-40 + i * 22 + rand() * 8, 20 + rand() * 9, -30 + rand() * 60);
          const s = 10 + rand() * 12;
          cloud.scale.set(s, s * 0.45, 1);
          clouds.push(cloud);
          scene.add(cloud);
        }

        // ── horses ────────────────────────────────────────────────────────────
        const gltf = await new GLTFLoader().loadAsync("/models/draft-horse.glb");
        if (cancelled) return;
        const horses: Three.Group[] = [];
        const saddleMats = SILKS.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55 }));
        for (let i = 0; i < HORSES; i++) {
          const group = new THREE.Group();
          const model = clone(gltf.scene);
          const bounds = new THREE.Box3().setFromObject(model);
          const size = bounds.getSize(new THREE.Vector3());
          const scale = 2.3 / Math.max(size.x, size.y, size.z);
          model.scale.setScalar(scale);
          model.position.y = -bounds.min.y * scale;
          if (size.z > size.x) model.rotation.y = Math.PI / 2;
          model.traverse((obj) => {
            const mesh = obj as Three.Mesh;
            if (mesh.isMesh) { mesh.castShadow = !mobile; mesh.receiveShadow = false; }
          });
          group.add(model);

          const bodyLen = Math.max(size.x, size.z) * scale;
          const bodyH = size.y * scale;
          // silk blanket + girth strap give each horse its racing colours
          const blanket = new THREE.Mesh(new THREE.BoxGeometry(bodyLen * 0.42, bodyH * 0.24, 1.15), saddleMats[i]);
          blanket.position.set(-bodyLen * 0.02, bodyH * 0.6, 0);
          blanket.castShadow = !mobile;
          group.add(blanket);
          const cap = new THREE.Mesh(new THREE.SphereGeometry(bodyH * 0.13, 12, 10), saddleMats[i]);
          cap.position.set(bodyLen * 0.28, bodyH * 0.62, 0);
          group.add(cap);

          const marker = new THREE.Sprite(new THREE.SpriteMaterial({ map: badgeTexture(THREE, SILKS[i], i + 1), transparent: true, depthWrite: false }));
          marker.position.set(0, bodyH + 0.85, 0);
          marker.scale.set(0.95, 0.95, 1);
          group.add(marker);

          const mixer = new THREE.AnimationMixer(model);
          if (gltf.animations[0] && !reduced) mixer.clipAction(gltf.animations[0]).play();
          mixers.push(mixer);
          scene.add(group);
          horses.push(group);
        }

        // ── dust kicked up by the field ───────────────────────────────────────
        const DUST = mobile ? 90 : 240;
        const dustPos = new Float32Array(DUST * 3);
        const dustVel = new Float32Array(DUST * 3);
        const dustLife = new Float32Array(DUST);
        for (let i = 0; i < DUST; i++) dustPos[i * 3 + 1] = -50;
        const dustGeo = new THREE.BufferGeometry();
        dustGeo.setAttribute("position", new THREE.BufferAttribute(dustPos, 3));
        const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({
          size: mobile ? 1.1 : 1.7, map: dustTexture(THREE), transparent: true, opacity: 0.32,
          depthWrite: false, color: 0xd8c49a, sizeAttenuation: true,
        }));
        dust.frustumCulled = false;
        scene.add(dust);
        let dustCursor = 0;
        const spawnDust = (x: number, y: number, z: number, strength: number) => {
          const i = dustCursor++ % DUST;
          dustPos[i * 3] = x + (Math.random() - 0.5) * 0.5;
          dustPos[i * 3 + 1] = y + Math.random() * 0.25;
          dustPos[i * 3 + 2] = z + (Math.random() - 0.5) * 0.6;
          dustVel[i * 3] = -0.8 - Math.random() * 1.2 * strength;
          dustVel[i * 3 + 1] = 0.5 + Math.random() * 0.8;
          dustVel[i * 3 + 2] = (Math.random() - 0.5) * 0.8;
          dustLife[i] = 0.7 + Math.random() * 0.7;
        };

        const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 260);
        const resize = () => {
          if (!renderer || !host.clientWidth) return;
          const w = host.clientWidth, h = host.clientHeight;
          renderer.setSize(w, h, false);
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          renderer.render(scene, camera);
        };
        observer = new ResizeObserver(resize);
        observer.observe(host);
        resize();
        if (typeof IntersectionObserver !== "undefined") {
          visibilityObserver = new IntersectionObserver(entries => { visible = entries[0]?.isIntersecting ?? true; });
          visibilityObserver.observe(host);
        }
        host.dataset.ready = "true";

        let last = performance.now();
        const draw = (now: number) => {
          if (cancelled || !renderer) return;
          const dt = Math.min((now - last) / 1000, 0.05);
          last = now;
          if (document.hidden || !visible) { frame = requestAnimationFrame(draw); return; }
          const current = progress.current;
          const p = reduced ? 1 : Math.min((current.tick + Math.min(1, Math.max(0, (now - current.changedAt) / 240))) / 30, 1);
          const groupX = p * FINISH_X;
          const finishEase = smoothstep(0.68, 1, p);

          horses.forEach((horse, i) => {
            const rank = ranking.indexOf(i + 1);
            const x = racePosition(p, i, rank);
            horse.position.set(x, 0, (i - 2.5) * 2.15);
            // a little suspension bob so the field feels alive between gallop beats
            horse.position.y = p < 1 ? Math.abs(Math.sin((now / 1000) * 9 + i * 1.3)) * 0.06 : 0;
            if (p < 1) mixers[i].update(dt);
            if (p < 1 && !reduced && Math.random() < (mobile ? 0.35 : 0.8)) {
              spawnDust(x - 0.6, 0.15, (i - 2.5) * 2.15, 1);
            }
          });

          // dust simulation
          for (let i = 0; i < DUST; i++) {
            if (dustLife[i] <= 0) continue;
            dustLife[i] -= dt;
            dustPos[i * 3] += dustVel[i * 3] * dt;
            dustPos[i * 3 + 1] += dustVel[i * 3 + 1] * dt;
            dustPos[i * 3 + 2] += dustVel[i * 3 + 2] * dt;
            if (dustLife[i] <= 0) dustPos[i * 3 + 1] = -50;
          }
          (dustGeo.attributes.position as Three.BufferAttribute).needsUpdate = true;

          // clouds drift slowly
          for (let i = 0; i < clouds.length; i++) {
            clouds[i].position.x += dt * (0.35 + i * 0.05);
            if (clouds[i].position.x > 130) clouds[i].position.x = -50;
          }

          // tracking camera: wide and low early, tightening on the finish
          const camBack = 10.5 - finishEase * 2.5;
          const camHigh = 7.2 - finishEase * 2.6;
          const camSide = 13.5 - finishEase * 3.2;
          camera.position.set(groupX - camBack, camHigh, camSide);
          camera.lookAt(groupX + 2.5, 1.1 - finishEase * 0.3, 0);

          if (!mobile) {
            sun.position.set(groupX - 18, 26, 18);
            sun.target.position.set(groupX, 0, 0);
            sun.target.updateMatrixWorld();
          }

          renderer.render(scene, camera);
          if (p < 1) frame = requestAnimationFrame(draw);
        };
        frame = requestAnimationFrame(draw);
      } catch { if (!cancelled) setUnavailable(true); }
    }
    void start();
    return () => {
      cancelled = true;
      delete host.dataset.ready;
      cancelAnimationFrame(frame);
      observer?.disconnect();
      visibilityObserver?.disconnect();
      mixers.forEach(m => m.stopAllAction());
      sceneToDispose?.traverse(object => {
        const mesh = object as Three.Mesh;
        mesh.geometry?.dispose();
        const materials = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
        materials.forEach(material => { const map = (material as Three.MeshStandardMaterial).map; map?.dispose(); material.dispose(); });
      });
      renderer?.dispose();
      renderer?.domElement.remove();
    };
  }, [ranking, reduced]);
  return (
    <div className="relative mt-6 overflow-hidden rounded-2xl border border-gold/25 bg-[#142b22]" aria-label={th ? "ภาพการแข่งม้า" : "Horse race"}>
      <div ref={container} className="h-52 w-full sm:h-80" />
      {unavailable && (
        <div className="absolute inset-0 grid place-items-center bg-[#142b22] px-6 text-center text-sm text-white/80">
          {th ? "อุปกรณ์นี้ไม่รองรับภาพแข่ง 3 มิติ ผลการแข่งขันจะแสดงด้านล่าง" : "3D race unavailable on this device. The result will appear below."}
        </div>
      )}
      {/* CC BY 4.0 credit for the horse model — inline so no separate docs file is needed */}
      <p className="mt-1 text-right text-[10px] leading-relaxed text-white/40">
        {th ? "โมเดลม้าโดย " : "Horse model by "}
        <a
          href="https://sketchfab.com/3d-models/horse-riggedgame-ready-bc64f4ff7966474ca9bacd42fa73a754"
          target="_blank"
          rel="noreferrer"
          className="underline decoration-white/25 underline-offset-2 hover:text-gold"
        >
          abhayexe
        </a>
        {" · "}
        <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer" className="underline decoration-white/25 underline-offset-2 hover:text-gold">CC BY 4.0</a>
      </p>
    </div>
  );
}

// ── procedural textures (kept module-local so the 3D bundle stays dynamic) ──
function noiseTexture(THREE: typeof import("three"), base: string, speck: string, w: number, h: number, count: number) {
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = speck;
  for (let i = 0; i < count; i++) {
    const s = 1 + Math.random() * 2.5;
    ctx.globalAlpha = 0.12 + Math.random() * 0.3;
    ctx.fillRect(Math.random() * w, Math.random() * h, s, s);
  }
  ctx.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function cloudTexture(THREE: typeof import("three")) {
  const canvas = document.createElement("canvas");
  canvas.width = 256; canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, 256, 128);
  const blob = (x: number, y: number, r: number, a: number) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(255,255,255,${a})`);
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  };
  blob(80, 78, 55, 0.9); blob(128, 62, 62, 0.95); blob(178, 80, 50, 0.85); blob(105, 88, 48, 0.8); blob(155, 90, 44, 0.8);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function dustTexture(THREE: typeof import("three")) {
  const canvas = document.createElement("canvas");
  canvas.width = 64; canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 30);
  g.addColorStop(0, "rgba(255,250,235,0.85)");
  g.addColorStop(0.5, "rgba(255,250,235,0.35)");
  g.addColorStop(1, "rgba(255,250,235,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function badgeTexture(THREE: typeof import("three"), color: number, num: number) {
  const canvas = document.createElement("canvas");
  canvas.width = 128; canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  const hex = `#${color.toString(16).padStart(6, "0")}`;
  ctx.beginPath();
  ctx.arc(64, 64, 58, 0, Math.PI * 2);
  ctx.fillStyle = hex;
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = "rgba(255,255,255,0.9)";
  ctx.stroke();
  ctx.fillStyle = "#101510";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "bold 72px system-ui, sans-serif";
  ctx.fillText(String(num), 64, 68);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeTextSprite(THREE: typeof import("three"), text: string, color: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 512; canvas.height = 96;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "bold 56px system-ui, sans-serif";
  ctx.fillText(text, 256, 50);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true }));
}
