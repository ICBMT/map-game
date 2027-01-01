"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import type { SparkleDetail } from "@/lib/client/fx";

/**
 * Full-screen Three.js confetti. Bursts are fired with the `sparkle()`
 * helper from lib/client/fx (collect moments, level-ups, arrival).
 * The render loop only runs while particles are alive, and respects
 * prefers-reduced-motion by not rendering at all.
 */
const MAX = 280;
const PALETTE = ["#ffffff", "#fbbf24", "#f472b6", "#38bdf8", "#34d399"];

interface Particle {
  alive: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: number;
  spin: number;
  life: number;
  maxLife: number;
  scale: number;
}

export default function SparkleFX() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
    } catch {
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x000000, 0);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 100);
    camera.position.set(0, 0, 8);

    const geometry = new THREE.PlaneGeometry(0.1, 0.16);
    const material = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.95, side: THREE.DoubleSide });
    const mesh = new THREE.InstancedMesh(geometry, material, MAX);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    scene.add(mesh);

    const particles: Particle[] = Array.from({ length: MAX }, () => ({
      alive: false,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      rot: 0,
      spin: 0,
      life: 0,
      maxLife: 1,
      scale: 1,
    }));

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    const hide = (i: number) => {
      dummy.position.set(0, -100, 0);
      dummy.scale.setScalar(0.0001);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    };
    for (let i = 0; i < MAX; i++) {
      hide(i);
      mesh.setColorAt(i, color.set("#ffffff"));
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

    const resize = () => {
      renderer.setSize(window.innerWidth, window.innerHeight, false);
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
    };
    resize();
    window.addEventListener("resize", resize);

    let raf = 0;
    let running = false;
    let last = performance.now();

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      let anyAlive = false;
      for (let i = 0; i < MAX; i++) {
        const p = particles[i];
        if (!p.alive) continue;
        p.life -= dt;
        if (p.life <= 0) {
          p.alive = false;
          hide(i);
          continue;
        }
        anyAlive = true;
        p.vel.y -= 3.4 * dt;
        p.vel.multiplyScalar(Math.max(0, 1 - 1.5 * dt));
        p.pos.addScaledVector(p.vel, dt);
        p.rot += p.spin * dt;
        const fade = Math.min(1, p.life / (p.maxLife * 0.35));
        const grow = Math.min(1, (p.maxLife - p.life) / 0.08);
        dummy.position.copy(p.pos);
        dummy.rotation.set(p.rot, p.rot * 0.6, p.rot * 0.35);
        dummy.scale.setScalar(Math.max(0.001, p.scale * fade * grow));
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
      renderer.render(scene, camera);
      if (anyAlive) {
        raf = requestAnimationFrame(frame);
      } else {
        running = false;
        cancelAnimationFrame(raf);
      }
    };
    const ensureLoop = () => {
      if (!running) {
        running = true;
        last = performance.now();
        raf = requestAnimationFrame(frame);
      }
    };

    const burst = (d: SparkleDetail) => {
      // Screen position -> point on the z=0 plane the camera faces.
      const v = new THREE.Vector3(d.x * 2 - 1, -(d.y * 2 - 1), 0.5).unproject(camera);
      const dir = v.sub(camera.position).normalize();
      const origin = camera.position.clone().addScaledVector(dir, -camera.position.z / dir.z);
      const count = d.count ?? (d.big ? 120 : d.color ? 64 : 44);
      const power = d.big ? 4.6 : 3.2;
      let spawned = 0;
      for (let i = 0; i < MAX && spawned < count; i++) {
        const p = particles[i];
        if (p.alive) continue;
        const angle = Math.random() * Math.PI * 2;
        const speed = (0.25 + Math.random() * 0.75) * power * (d.big ? 1.5 : 1);
        p.alive = true;
        p.pos.copy(origin);
        p.vel.set(Math.cos(angle) * speed, Math.sin(angle) * speed + power * 0.35, (Math.random() - 0.5) * 1.6);
        p.rot = Math.random() * Math.PI * 2;
        p.spin = (Math.random() - 0.5) * 14;
        p.maxLife = p.life = (d.big ? 1.3 : 0.9) + Math.random() * 0.7;
        p.scale = 0.7 + Math.random() * (d.big ? 1.1 : 0.7);
        const hex = Math.random() < 0.45 && d.color ? d.color : PALETTE[Math.floor(Math.random() * PALETTE.length)];
        mesh.setColorAt(i, color.set(hex));
        spawned++;
      }
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      ensureLoop();
    };

    const onSparkle = (e: Event) => burst((e as CustomEvent<SparkleDetail>).detail);
    window.addEventListener("wq:sparkle", onSparkle);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      window.removeEventListener("wq:sparkle", onSparkle);
      mesh.dispose();
      geometry.dispose();
      material.dispose();
      renderer.dispose();
    };
  }, []);

  return <canvas ref={ref} className="sparkle-fx" aria-hidden="true" />;
}
