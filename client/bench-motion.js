import * as THREE from "./vendor/three.module.min.js";
import { BENCH, BENCH_TOP } from "./arena.js";
import { BENCH_LANDING_MS, paintBenchMotion } from "./bench-motion-painter.js?v=2";

const SLOT_WIDTH = 96;
const SEAT_Y = 63;
const HEIGHT = 96;
const STORAGE = "benchMotion";
let enabled = true;
try { enabled = localStorage.getItem(STORAGE) !== "off"; } catch {}

export const benchMotionPreference = {
  get enabled() { return enabled; },
  set enabled(value) {
    enabled = value;
    try { localStorage.setItem(STORAGE, value ? "on" : "off"); } catch {}
  },
};

export function createBenchMotion(scene) {
  const canvas = document.createElement("canvas");
  canvas.width = BENCH * SLOT_WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext("2d");
  const atlas = new THREE.CanvasTexture(canvas);
  atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.minFilter = THREE.LinearFilter;
  atlas.generateMipmaps = false;
  const rect = new THREE.Vector4();
  const material = new THREE.ShaderMaterial({
    uniforms: { atlas: { value: atlas }, rect: { value: rect }, opacity: { value: 1 } },
    vertexShader: `
      uniform vec4 rect;
      varying vec2 atlasUV;
      void main() {
        atlasUV = uv;
        gl_Position = vec4(mix(rect.xy, rect.zw, uv), 0.0, 1.0);
      }`,
    fragmentShader: `
      uniform sampler2D atlas;
      uniform float opacity;
      varying vec2 atlasUV;
      void main() {
        gl_FragColor = texture2D(atlas, atlasUV);
        gl_FragColor.a *= opacity;
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  mesh.name = "Bench motion";
  mesh.renderOrder = -1;
  mesh.frustumCulled = false;
  mesh.visible = false;
  scene.add(mesh);

  const first = new THREE.Vector3();
  const last = new THREE.Vector3();
  const landings = new Map();
  const lift = new Float32Array(BENCH);
  let lastPaint = -Infinity;
  let arena = null;

  return {
    clear() { landings.clear(); },
    observe(previous, next, ownBoard) {
      if (!ownBoard || !benchMotionPreference.enabled || !previous || previous.round !== next.round || previous.seat !== next.seat) {
        landings.clear();
        return;
      }
      const held = next.you.units.filter(unit => unit.col === null);
      const slots = new Map(held.map((unit, index) => [unit.uid, index]));
      const before = new Map(previous.you.units.map(unit => [unit.uid, unit]));
      for (const [uid, event] of landings) {
        if (slots.has(uid)) event.slot = slots.get(uid);
        else landings.delete(uid);
      }
      for (const unit of held) {
        const old = before.get(unit.uid);
        if (!old || old.col !== null || unit.stars > old.stars) {
          landings.set(unit.uid, { slot: slots.get(unit.uid), start: null });
        }
      }
    },
    frame({ arenaId, visible, camera, viewport, benchXZ, units, time, combat }) {
      mesh.visible = visible && benchMotionPreference.enabled;
      if (!mesh.visible) {
        landings.clear();
        lastPaint = -Infinity;
        return;
      }

      // A narrow screen-aligned strip follows the same slot centers as sprites and picking.
      const a = benchXZ(0);
      const b = benchXZ(BENCH - 1);
      camera.updateMatrixWorld();
      first.set(a.x, BENCH_TOP + .03, a.z).project(camera);
      last.set(b.x, BENCH_TOP + .03, b.z).project(camera);
      const step = (last.x - first.x) / (BENCH - 1);
      const pixelY = step * viewport.clientWidth / (viewport.clientHeight * SLOT_WIDTH);
      rect.set(first.x - step / 2, first.y - (HEIGHT - SEAT_Y) * pixelY,
        last.x + step / 2, first.y + SEAT_Y * pixelY);
      material.uniforms.opacity.value = combat ? .78 : 1;

      const now = performance.now();
      if (arena === arenaId && now - lastPaint < 1000 / 32) return;
      arena = arenaId;
      lastPaint = now;
      lift.fill(0);
      for (const [uid, landing] of landings) {
        const visual = units.get("u" + uid);
        if (!visual?.root.visible || visual.shopArrival) continue;
        landing.start ??= now;
        const progress = (now - landing.start) / BENCH_LANDING_MS;
        if (progress >= 1) landings.delete(uid);
        else lift[landing.slot] = Math.sin(Math.PI * progress);
      }

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      paintBenchMotion(ctx, arenaId, time, { firstX: SLOT_WIDTH / 2, y: SEAT_Y, spacing: SLOT_WIDTH, count: BENCH, arrivals: lift });
      atlas.needsUpdate = true;
    },
  };
}
