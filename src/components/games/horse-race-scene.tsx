"use client";

import { useEffect, useRef, useState } from "react";
import type * as Three from "three";
import { racePosition } from "@/lib/horse-race-scene";

// Presentation only: the server's ranking is never calculated or changed here.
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
        host.appendChild(renderer.domElement);
        renderer.domElement.addEventListener("webglcontextlost", event => { event.preventDefault(); if (!cancelled) setUnavailable(true); });
        const scene = new THREE.Scene(); sceneToDispose = scene; scene.background = new THREE.Color("#acc2b8"); scene.fog = new THREE.Fog("#acc2b8", 35, 95);
        const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 200);
        scene.add(new THREE.HemisphereLight(0xe4f5ff, 0x3b4930, 2.2));
        const sun = new THREE.DirectionalLight(0xffe4b0, 2.3); sun.position.set(-10, 20, 10); scene.add(sun);
        const ground = new THREE.Mesh(new THREE.PlaneGeometry(180, 80), new THREE.MeshStandardMaterial({ color: 0x426b44 })); ground.rotation.x = -Math.PI / 2; ground.position.x = 35; ground.position.y = -0.04; scene.add(ground);
        const track = new THREE.Mesh(new THREE.PlaneGeometry(180, 15), new THREE.MeshStandardMaterial({ color: 0x9b805e, roughness: 1 })); track.rotation.x = -Math.PI / 2; track.position.x = 35; scene.add(track);
        const white = new THREE.MeshStandardMaterial({color:0xe9dfca});
        const postMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(.1, 1, .1), white, 82);
        const postMatrix = new THREE.Matrix4(); let postIndex = 0;
        for (const z of [-7.8, 7.8]) {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(180, .12, .12), white); rail.position.set(35, .9, z); scene.add(rail);
          for (let x = -40; x <= 120; x += 4) postMesh.setMatrixAt(postIndex++, postMatrix.makeTranslation(x, .45, z));
        }
        scene.add(postMesh);
        for (let z = -7; z < 7; z += 2) { const mark = new THREE.Mesh(new THREE.BoxGeometry(.18,.02,1), white); mark.position.set(50,.02,z); scene.add(mark); }
        const gltf = await new GLTFLoader().loadAsync("/models/draft-horse.glb");
        if (cancelled) return;
        const horses: Three.Group[] = [];
        const colors = [0xf26a60,0x5fc6d5,0xc19aff,0xf7c560,0x9acf80,0xed8ab3];
        for (let i = 0; i < 6; i++) {
          const group = new THREE.Group(); const model = clone(gltf.scene);
          const bounds = new THREE.Box3().setFromObject(model); const size = bounds.getSize(new THREE.Vector3());
          const scale = 2.3 / Math.max(size.x, size.y, size.z); model.scale.setScalar(scale);
          model.position.y = -bounds.min.y * scale;
          // The model's main axis can be X or Z depending on export.
          if (size.z > size.x) model.rotation.y = Math.PI / 2;
          group.add(model);
          const canvas = document.createElement("canvas"); canvas.width = 128; canvas.height = 128;
          const ctx = canvas.getContext("2d");
          if (ctx) { ctx.fillStyle = `#${colors[i].toString(16).padStart(6,"0")}`; ctx.beginPath(); ctx.arc(64,64,56,0,Math.PI*2); ctx.fill(); ctx.fillStyle="#101510"; ctx.textAlign="center"; ctx.textBaseline="middle"; ctx.font="bold 80px sans-serif"; ctx.fillText(String(i+1),64,68); }
          const marker = new THREE.Sprite(new THREE.SpriteMaterial({map:new THREE.CanvasTexture(canvas)})); marker.position.set(0,2.5,0); marker.scale.set(.75,.75,1); group.add(marker);
          const mixer = new THREE.AnimationMixer(model); if (gltf.animations[0] && !reduced) mixer.clipAction(gltf.animations[0]).play(); mixers.push(mixer);
          scene.add(group); horses.push(group);
        }
        const resize = () => { if (!renderer || !host.clientWidth) return; const w=host.clientWidth, h=host.clientHeight; renderer.setSize(w,h,false); camera.aspect=w/h; camera.updateProjectionMatrix(); renderer.render(scene,camera); };
        observer = new ResizeObserver(resize); observer.observe(host); resize();
        if (typeof IntersectionObserver !== "undefined") {
          visibilityObserver = new IntersectionObserver(entries => { visible = entries[0]?.isIntersecting ?? true; });
          visibilityObserver.observe(host);
        }
        host.dataset.ready = "true";
        let last = performance.now();
        const draw = (now: number) => {
          if (cancelled || !renderer) return;
          const dt = Math.min((now-last)/1000, .05); last=now;
          if (document.hidden || !visible) { frame=requestAnimationFrame(draw); return; }
          // Interpolate between 240ms UI ticks instead of moving in visible jumps.
          const current = progress.current;
          const p = reduced ? 1 : Math.min((current.tick + Math.min(1, Math.max(0, (now-current.changedAt)/240))) / 30, 1);
          const groupX = p * 57;
          horses.forEach((horse,i) => {
            const rank = ranking.indexOf(i+1);
            // Different pace early on; the stored rank determines only the finish.
            horse.position.set(racePosition(p, i, rank), 0, (i-2.5)*2.05);
            if (p < 1) mixers[i].update(dt);
          });
          camera.position.set(groupX - 9, 7, 13); camera.lookAt(groupX + 1, 0.9, 0);
          renderer.render(scene,camera);
          if (p < 1) frame=requestAnimationFrame(draw);
        };
        frame=requestAnimationFrame(draw);
      } catch { if (!cancelled) setUnavailable(true); }
    }
    void start();
    return () => { cancelled=true; delete host.dataset.ready; cancelAnimationFrame(frame); observer?.disconnect(); visibilityObserver?.disconnect(); mixers.forEach(m => m.stopAllAction());
      sceneToDispose?.traverse(object => {
        const mesh = object as Three.Mesh;
        mesh.geometry?.dispose();
        const materials = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
        materials.forEach(material => { const map = (material as Three.MeshStandardMaterial).map; map?.dispose(); material.dispose(); });
      });
      renderer?.dispose(); renderer?.domElement.remove(); };
  }, [ranking, reduced]);
  return <div className="relative mt-6 overflow-hidden rounded-2xl border border-gold/25 bg-[#142b22]" aria-label={th ? "ภาพการแข่งขันม้าจำลอง" : "Simulated horse race"}>
    <div ref={container} className="h-52 w-full sm:h-80" />
    {unavailable && <div className="absolute inset-0 grid place-items-center bg-[#142b22] px-6 text-center text-sm text-white/80">{th ? "อุปกรณ์นี้ไม่รองรับภาพแข่ง 3 มิติ ผลการแข่งขันจะแสดงด้านล่าง" : "3D race unavailable on this device. The result will appear below."}</div>}
    <p className="px-3 py-2 text-xs text-white/60">{th ? "การแข่งขันจำลอง · ภาพแสดงผลที่สุ่มไว้แล้ว" : "Simulated race · animation illustrates a predetermined random result."} <a className="underline" href="https://sketchfab.com/3d-models/horse-riggedgame-ready-bc64f4ff7966474ca9bacd42fa73a754" target="_blank" rel="noreferrer">Horse model: abhayexe · CC BY 4.0</a></p>
  </div>;
}
