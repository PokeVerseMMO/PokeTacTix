import * as THREE from "./vendor/three.module.min.js";
import { BENCH, BENCH_TOP, PODIUM, benchXZ } from "./arena.js";
import { ARENA_SKINS } from "./arena-skin-catalog.js";
import { paintArenaAtmosphere } from "./arena-skin-effects.js";
import { sceneryMotion } from "./scenery-motion.js";
import { slabGeometry } from "./scenery.js";

const ART_ASPECT = 16 / 9;
const COURT_HALF_WIDTH = 9.25;
const COURT_HALF_DEPTH = 8.12;
const skinBenchXZ = (index) => ({ x: benchXZ(index).x, z: 7.23 });
export const skinCameraTarget = new THREE.Vector3(0, 0, 0);

// Fit the camera to the painted front and rear edges. The art and the live
// board then use the same view window, including on non-16:9 displays.
function cameraFit([[leftFar, farY], [rightFar], [rightNear, nearY], [leftNear]]) {
  const nearWidth = rightNear - leftNear;
  const depthRatio = (rightFar - leftFar) / nearWidth;
  const sine = (nearY - farY) * 2 * COURT_HALF_WIDTH / (nearWidth * ART_ASPECT * COURT_HALF_DEPTH * (1 + depthRatio));
  const cosine = Math.sqrt(1 - sine * sine);
  const offset = COURT_HALF_DEPTH * cosine;
  const distance = offset * (1 + depthRatio) / (1 - depthRatio);
  return {
    position: new THREE.Vector3(0, distance * sine, distance * cosine),
    fov: THREE.MathUtils.radToDeg(2 * Math.atan(COURT_HALF_WIDTH / (nearWidth * ART_ASPECT * (distance - offset)))),
    centerX: (leftFar + rightFar + leftNear + rightNear) / 4,
    centerY: (farY + depthRatio * nearY) / (1 + depthRatio),
  };
}

function frameSkinCamera(camera, fit, w, h) {
  camera.fov = fit.fov;
  camera.position.copy(fit.position);
  camera.lookAt(skinCameraTarget);
  camera.setViewOffset(16, 9, (1 - fit.centerX - w / 2) * 16, (1 - fit.centerY - h / 2) * 9, w * 16, h * 9);
  camera.updateMatrixWorld();
}

// Register the artwork to the ten existing slot centers in the painted view.
// The lobby and match share these coordinates even when the live camera shows extra margins.
export function arenaBenchBounds(board) {
  const camera = new THREE.PerspectiveCamera();
  frameSkinCamera(camera, cameraFit(board), 1, 1);
  const projectSeat = (index) => {
    const { x, z } = skinBenchXZ(index);
    return new THREE.Vector3(x, BENCH_TOP + .03, z).project(camera);
  };
  const first = projectSeat(0);
  const spacing = (projectSeat(1).x - first.x) / 2;
  const width = spacing * BENCH;
  const height = width * ART_ASPECT * (128 / 1500) * .78;
  return new THREE.Vector4((first.x + 1 - spacing) / 2, (1 - first.y) / 2 - height * .54, width, height);
}

const artwork = new THREE.TextureLoader();
async function loadPainting(url) {
  const texture = await artwork.loadAsync(url);
  texture.flipY = false;
  return texture;
}

export async function loadArenaSkinArt(id) {
  const skin = ARENA_SKINS[id];
  const [painting, bench] = await Promise.allSettled([loadPainting(skin.art), loadPainting(skin.benchArt)]);
  if (painting.status === "rejected") {
    if (bench.status === "fulfilled") bench.value.dispose();
    throw painting.reason;
  }
  if (bench.status === "rejected") console.warn("Bench artwork is unavailable. Using the stone bench.", bench.reason);
  return { painting: painting.value, bench: bench.status === "fulfilled" ? bench.value : null };
}

const plateVertex = `
  varying vec2 screenUV;
  void main() {
    screenUV = vec2(uv.x, 1. - uv.y);
    gl_Position = vec4(position.xy, .99, 1.);
  }`;

const plateFragment = `
  varying vec2 screenUV;
  uniform sampler2D painting;
  uniform sampler2D benchArt;
  uniform vec4 benchBounds;
  uniform bool showBenchArt;
  uniform sampler2D atmosphere;
  uniform vec2 windowSize;
  uniform float brightness;
  uniform float saturation;

  void main() {
    vec2 artUV = .5 + (screenUV - .5) * windowSize;
    vec3 color = texture2D(painting, clamp(artUV, .0, 1.)).rgb;
    if (max(windowSize.x, windowSize.y) > 1.) {
      // An aspect-correct, softly darkened extension fills the extra margin.
      vec2 outerUV = .5 + (screenUV - .5) * windowSize / max(windowSize.x, windowSize.y) * .93;
      vec3 outer = texture2D(painting, outerUV).rgb * .36;
      outer += (texture2D(painting, outerUV + vec2(.025, .0)).rgb
        + texture2D(painting, outerUV - vec2(.025, .0)).rgb
        + texture2D(painting, outerUV + vec2(.0, .032)).rgb
        + texture2D(painting, outerUV - vec2(.0, .032)).rgb) * .16;
      vec2 inset = min(artUV, 1. - artUV);
      float margin = min(windowSize.x > 1. ? inset.x : 1., windowSize.y > 1. ? inset.y : 1.);
      color = mix(outer * .48 + vec3(.025, .024, .042), color, smoothstep(-.016, .034, margin));
    }
    if (showBenchArt) {
      vec2 benchUV = (artUV - benchBounds.xy) / benchBounds.zw;
      if (all(greaterThanEqual(benchUV, vec2(0.))) && all(lessThanEqual(benchUV, vec2(1.)))) {
        vec4 bench = texture2D(benchArt, benchUV);
        color = mix(color, bench.rgb, bench.a);
      }
    }
    float gray = dot(color, vec3(.2126, .7152, .0722));
    color = mix(vec3(gray), color, saturation) * brightness;
    if (all(greaterThanEqual(artUV, vec2(0.))) && all(lessThanEqual(artUV, vec2(1.)))) {
      vec4 effect = texture2D(atmosphere, artUV);
      color = mix(color, effect.rgb, effect.a);
    }
    gl_FragColor = vec4(color, 1.);
  }`;

function makeFixtures() {
  const stone = new THREE.MeshStandardMaterial({ roughness: .89, vertexColors: true });
  const base = new THREE.MeshStandardMaterial({ roughness: .84 });
  const trim = new THREE.MeshStandardMaterial({ roughness: .5, metalness: .16, emissiveIntensity: .14 });
  const root = new THREE.Group();
  const podium = new THREE.Group();
  podium.position.set(PODIUM.x, 0, PODIUM.z);
  root.add(podium);

  function pedestal(top, bottom, height, y, material) {
    const deck = new THREE.Mesh(new THREE.CylinderGeometry(top, bottom, height, 12), material);
    deck.position.y = y;
    deck.castShadow = deck.receiveShadow = true;
    podium.add(deck);
  }
  pedestal(1.40, 1.51, .30, .15, base);
  pedestal(1.24, 1.39, .46, .53, base);
  pedestal(1.23, 1.23, .048, .785, trim);
  pedestal(1.18, 1.23, .142, .879, base);
  const crest = new THREE.Mesh(new THREE.RingGeometry(.84, .875, 24), trim);
  crest.rotation.x = -Math.PI / 2;
  crest.position.y = PODIUM.h + .006;
  podium.add(crest);

  const reserve = new THREE.Group();
  reserve.visible = false;
  root.add(reserve);
  const stoneBench = new THREE.Group();
  root.add(stoneBench);
  const stonePad = slabGeometry(1.42, .86, BENCH_TOP, 411, .062);
  const line = new THREE.BoxGeometry(1.18, .023, .036);
  const inlay = new THREE.PlaneGeometry(1.25, .63);
  inlay.rotateX(-Math.PI / 2);
  const reserveMark = new THREE.MeshBasicMaterial({ color: 0xcebad7, transparent: true, opacity: .21, depthWrite: false });
  for (let i = 0; i < BENCH; i++) {
    const { x, z } = skinBenchXZ(i);
    const step = new THREE.Mesh(stonePad, stone);
    step.position.set(x, 0, z);
    step.castShadow = step.receiveShadow = true;
    const seam = new THREE.Mesh(line, trim);
    seam.position.set(x, .34, z + .475);
    stoneBench.add(step, seam);
    const inset = new THREE.Mesh(inlay, reserveMark);
    inset.position.set(1.2 - x, .025, .5 - z);
    reserve.add(inset);
  }
  return { root, podium, reserve, stoneBench, stone, base, trim, reserveMark };
}

export function buildArenaSkin(scene, quality) {
  const root = new THREE.Group();
  root.name = "Arena skin";
  scene.add(root);
  const canvas = document.createElement("canvas");
  canvas.width = quality.texSize >= 1024 ? 960 : 640;
  canvas.height = canvas.width / ART_ASPECT;
  const ctx = canvas.getContext("2d");
  const atmosphere = new THREE.CanvasTexture(canvas);
  atmosphere.flipY = false;
  atmosphere.minFilter = THREE.LinearFilter;
  atmosphere.generateMipmaps = false;
  const material = new THREE.ShaderMaterial({
    uniforms: {
      painting: { value: null }, atmosphere: { value: atmosphere }, windowSize: { value: new THREE.Vector2(1, 1) },
      benchArt: { value: null }, benchBounds: { value: new THREE.Vector4() }, showBenchArt: { value: false },
      brightness: { value: 1 }, saturation: { value: 1 },
    },
    vertexShader: plateVertex, fragmentShader: plateFragment, depthWrite: false, depthTest: false, toneMapped: false,
  });
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  plate.frustumCulled = false;
  plate.renderOrder = -100;
  root.add(plate);

  const fixtures = makeFixtures();
  root.add(fixtures.root);
  const fill = new THREE.HemisphereLight(0xf5eafa, 0x727587, 1.64);
  const sun = new THREE.DirectionalLight(0xffffff, 2.05);
  sun.position.set(-10, 16, 8);
  root.add(fill, sun, sun.target);
  if (quality.shadows) {
    sun.castShadow = true;
    sun.shadow.mapSize.set(quality.shadowSize, quality.shadowSize);
    Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 14, bottom: -14, near: 1, far: 48 });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.normalBias = .027;
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(19, 16.2), new THREE.ShadowMaterial({ opacity: .24, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2;
    shadow.receiveShadow = true;
    shadow.renderOrder = -2;
    root.add(shadow);
  }

  let id, fit, skin, combat = false, blend = 0, lastBlend = -1;
  let time = 0, lastPaint = -Infinity, dirty = true, hasMotion = false;
  const prepLight = new THREE.Color(), combatLight = new THREE.Color();
  const applyLight = () => {
    material.uniforms.brightness.value = THREE.MathUtils.lerp(skin.prep.brightness, skin.combat.brightness, blend);
    material.uniforms.saturation.value = THREE.MathUtils.lerp(skin.prep.saturation, skin.combat.saturation, blend);
    sun.color.copy(prepLight).lerp(combatLight, blend);
    fixtures.trim.emissiveIntensity = .14 + blend * .31;
    lastBlend = blend;
  };

  return {
    root, podium: fixtures.podium, oppBench: fixtures.reserve, benchXZ: skinBenchXZ,
    opponentBenchTop: 0, opponentReserveScale: .78,
    get benchBottom() {
      const { y, w } = material.uniforms.benchBounds.value;
      return .5 + (y + w - .5) / material.uniforms.windowSize.value.y;
    },
    groundSource() {
      const { painting, windowSize, brightness, saturation } = material.uniforms;
      const width = 1 / windowSize.value.x, height = 1 / windowSize.value.y;
      return { image: painting.value.image, x: (1 - width) / 2, y: (1 - height) / 2, width, height,
        brightness: brightness.value, saturation: saturation.value };
    },
    select(next, { painting, bench }) {
      id = next;
      skin = ARENA_SKINS[id];
      fit = cameraFit(skin.board);
      material.uniforms.painting.value?.dispose();
      material.uniforms.painting.value = painting;
      material.uniforms.benchArt.value?.dispose();
      material.uniforms.benchArt.value = bench;
      material.uniforms.showBenchArt.value = Boolean(bench);
      material.uniforms.benchBounds.value.copy(arenaBenchBounds(skin.board));
      fixtures.stoneBench.visible = !bench;
      root.name = skin.name;
      fixtures.stone.color.setHex(skin.stone);
      fixtures.base.color.setHex(skin.stone);
      fixtures.trim.color.setHex(skin.trim);
      fixtures.trim.emissive.setHex(skin.trim);
      fixtures.reserveMark.color.setHex(skin.trim);
      prepLight.setHex(skin.prep.light);
      combatLight.setHex(skin.combat.light);
      combat = false;
      blend = time = 0;
      dirty = true;
      applyLight();
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      atmosphere.needsUpdate = true;
      hasMotion = false;
    },
    frameCamera(camera, aspect) {
      const w = Math.max(1, aspect / ART_ASPECT), h = Math.max(1, ART_ASPECT / aspect);
      material.uniforms.windowSize.value.set(w, h);
      frameSkinCamera(camera, fit, w, h);
    },
    setPhase(phase) {
      const next = phase === "Combat";
      if (next !== combat) { combat = next; dirty = true; }
    },
    update(_time, elapsed, visible = true) {
      if (!visible) return;
      blend = THREE.MathUtils.lerp(blend, combat ? 1 : 0, Math.min(1, elapsed * 5));
      if (Math.abs(blend - lastBlend) > .001) applyLight();
      if (!sceneryMotion.enabled) {
        if (hasMotion) {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          atmosphere.needsUpdate = true;
          hasMotion = false;
        }
        return;
      }
      time += Math.min(elapsed, .1);
      if (dirty || !hasMotion || time - lastPaint >= 1 / 32) {
        paintArenaAtmosphere(ctx, id, canvas.width, canvas.height, time, combat);
        atmosphere.needsUpdate = true;
        lastPaint = time;
        dirty = false;
        hasMotion = true;
      }
    },
  };
}
