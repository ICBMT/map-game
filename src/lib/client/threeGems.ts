import * as THREE from "three";
import * as maplibregl from "maplibre-gl";
import { RARITY } from "@/lib/game";
import type { Checkpoint, Rarity } from "@/lib/types";

/**
 * A MapLibre custom layer that draws a spinning, gently bobbing Three.js
 * crystal above every uncollected reward. Gem size, colour and glow follow
 * rarity; epic and legendary gems get a slowly orbiting golden ring.
 * Mirrors the translucent beacon heights drawn in MapView (45 m / 90 m).
 */
const SIZE_METRES: Record<Rarity, number> = { common: 9, rare: 11.5, epic: 15, legendary: 19 };
const BEACON_TOP = (c: Checkpoint) => (c.rarity === "legendary" ? 90 : 45);

interface Gem {
  group: THREE.Group;
  ringPivot?: THREE.Group;
  baseZ: number;
  unit: number;
  phase: number;
  spin: number;
}

export class TreasureLayer implements maplibregl.CustomLayerInterface {
  id = "treasure-3d";
  type = "custom" as const;
  renderingMode = "3d" as const;

  private renderer?: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.Camera();
  private group = new THREE.Group();
  private gems: Gem[] = [];
  private map?: maplibregl.Map;
  private last = 0;
  private reduced = false;
  private features: Checkpoint[] = [];

  constructor() {
    this.scene.add(this.group);
    const hemi = new THREE.HemisphereLight(0xffffff, 0x334155, 1.15);
    const sun = new THREE.DirectionalLight(0xffffff, 2.4);
    sun.position.set(0.4, -0.8, 1);
    this.scene.add(hemi, sun);
  }

  /** Replace the open rewards drawn as 3D gems. */
  setFeatures(checkpoints: Checkpoint[]) {
    this.features = checkpoints;
    this.rebuild();
    this.map?.triggerRepaint();
  }

  onAdd(map: maplibregl.Map, gl: WebGL2RenderingContext) {
    this.map = map;
    this.reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.renderer = new THREE.WebGLRenderer({
      canvas: map.getCanvas(),
      context: gl as unknown as WebGLRenderingContext,
      antialias: true,
    });
    this.renderer.autoClear = false;
    this.rebuild();
  }

  onRemove() {
    this.clearGroup();
    this.renderer?.dispose();
    this.renderer = undefined;
    this.map = undefined;
  }

  render(_gl: WebGL2RenderingContext, options: { defaultProjectionData: { mainMatrix: ArrayLike<number> } }) {
    if (!this.renderer) return;
    this.camera.projectionMatrix.fromArray(options.defaultProjectionData.mainMatrix);
    const now = performance.now() / 1000;
    const dt = Math.min(0.05, Math.max(0, now - this.last));
    this.last = now;
    if (!this.reduced) {
      for (const g of this.gems) {
        g.group.rotation.y += dt * g.spin;
        g.group.position.z = g.baseZ + Math.sin(now * 1.7 + g.phase) * 3 * g.unit;
        if (g.ringPivot) g.ringPivot.rotation.y += dt * 1.3;
      }
    }
    this.renderer.resetState();
    this.renderer.render(this.scene, this.camera);
    // Keep the crystals alive; only repaint while they'd actually be visible.
    if (!this.reduced && this.gems.length && this.map && this.map.getZoom() >= 11) this.map.triggerRepaint();
  }

  private clearGroup() {
    for (const g of this.gems) {
      g.group.traverse((o) => {
        const mesh = o as THREE.Mesh;
        mesh.geometry?.dispose?.();
        const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else mat?.dispose?.();
      });
    }
    this.group.clear();
    this.gems = [];
  }

  private rebuild() {
    this.clearGroup();
    // Opacity of the layer is owned by the map style; keep depth testing on
    // so gems correctly disappear behind buildings.
    for (const cp of this.features) {
      const hex = RARITY[cp.rarity].color;
      const size = SIZE_METRES[cp.rarity];
      const altitude = BEACON_TOP(cp) + size * 1.15;
      const coord = maplibregl.MercatorCoordinate.fromLngLat([cp.lng, cp.lat], altitude);
      const unit = coord.meterInMercatorCoordinateUnits();

      const group = new THREE.Group();
      group.position.set(coord.x, coord.y, coord.z);
      group.scale.setScalar(size * unit);

      const gemMat = new THREE.MeshStandardMaterial({
        color: hex,
        emissive: hex,
        emissiveIntensity: cp.rarity === "legendary" ? 0.85 : 0.5,
        metalness: 0.2,
        roughness: 0.28,
        flatShading: true,
      });
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), gemMat);
      gem.scale.y = 1.38; // a tall crystal, not a pebble
      group.add(gem);

      let ringPivot: THREE.Group | undefined;
      if (cp.rarity === "epic" || cp.rarity === "legendary") {
        ringPivot = new THREE.Group();
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(1.55, 0.09, 10, 44),
          new THREE.MeshStandardMaterial({
            color: "#fbbf24",
            emissive: "#f59e0b",
            emissiveIntensity: 0.9,
            metalness: 0.6,
            roughness: 0.3,
          }),
        );
        ring.rotation.x = Math.PI / 2.4;
        ringPivot.add(ring);
        group.add(ringPivot);
      }

      this.group.add(group);
      this.gems.push({
        group,
        ringPivot,
        baseZ: coord.z,
        unit,
        phase: Math.random() * Math.PI * 2,
        spin: 0.7 + Math.random() * 0.7 + (cp.rarity === "legendary" ? 0.5 : 0),
      });
    }
  }
}
