// 3D battlefield: renderer, fixed camera, hex tiles, unit visuals, picking and effects. No gameplay logic lives here.
import * as THREE from "./vendor/three.module.min.js";
import { buildArena, boardXZ, benchXZ, BENCH_TOP, COLS, ROWS, BENCH, R } from "./arena.js";
import { buildVerdantTerrace, frameTerrace, loadTerraceArt, terraceTarget } from "./verdant-terrace.js?v=2";
import { DEFAULT_ARENA_SKIN, normalizeArenaSkin } from "./arena-skin-catalog.js";
import { buildArenaSkin, loadArenaSkinArt, skinCameraTarget } from "./arena-skin-scene.js?v=3";
import { createBenchMotion } from "./bench-motion.js?v=2";
import { UnitVisual, Effects, uiTex, measureSprite } from "./units.js?v=2";
import { CombatFeedback } from "./combat-feedback.js?v=2";
import { styleOf, artPath, ART } from "./art.js";
import { GLTFLoader } from "./vendor/GLTFLoader.js";
const TRAINER_LOADER = new GLTFLoader(), MOTION_CACHE = new Map();
const TERRACE_ROWS = [boardXZ(0, 0).z, boardXZ(0, ROWS - 1).z];
const WEATHER_FX = {
  sun: ["Sun", "rgba(255,170,40,.16)"],
  rain: ["Rain", "rgba(60,110,200,.20)"],
  sandstorm: ["Sandstorm", "rgba(190,150,70,.22)"],
  snow: ["Snow", "rgba(210,235,255,.18)"],
};

function benchMarkTexture(engraving) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d");
  ctx.strokeStyle = "white";
  ctx.beginPath();
  if (engraving) {
    ctx.moveTo(64, 35); ctx.lineTo(95, 64); ctx.lineTo(64, 93); ctx.lineTo(33, 64);
    ctx.closePath();
    ctx.lineWidth = 4;
  } else {
    ctx.roundRect(10, 10, 108, 108, 11);
    ctx.fillStyle = "rgba(255,255,255,.25)";
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.shadowColor = "white";
    ctx.shadowBlur = 9;
  }
  ctx.stroke();
  return new THREE.CanvasTexture(canvas);
}

// Loads a fresh trainer model (own skeleton per instance) plus its stand/walk motions.
async function loadTrainer(id) {
  try {
    const base = `art/models/${id}/`, g = await TRAINER_LOADER.loadAsync(base + "model.glb");
    if (!MOTION_CACHE.has(id)) MOTION_CACHE.set(id, fetch(base + "anim.json").then((r) => r.json()).then((j) => j.motions).catch(() => ({})));
    const motions = await MOTION_CACHE.get(id), bones = {};
    g.scene.traverse((o) => { if (o.isBone) bones[o.name] = o; if (o.isMesh) { o.castShadow = true; if (o.material && o.material.name && o.material.name.endsWith("_eye") && o.material.map) { o.material.map.wrapS = o.material.map.wrapT = THREE.RepeatWrapping; o.material.map.needsUpdate = true; } } });
    return { root: g.scene, motions, bones };
  } catch (e) { return null; }
}
// A walking trainer: a pivot group at the feet, the model offset inside it, stand/walk pose playback.
class Walker {
  constructor(scene, m, height = 1.7) {
    this.group = new THREE.Group(); const root = m.root; root.scale.setScalar(height / ((new THREE.Box3().setFromObject(root)).getSize(new THREE.Vector3()).y || 1));
    const bb = new THREE.Box3().setFromObject(root); root.position.set(-(bb.max.x + bb.min.x) / 2, -bb.min.y, -(bb.max.z + bb.min.z) / 2);
    this.group.add(root); scene.add(this.group); this.scene = scene; this.motions = m.motions; this.bones = m.bones; this.t = 0; this.cur = "stand"; this.x = 0; this.y = 0; this.z = 0; this.yaw = 0;
  }
  place(x, y, z, yaw) { this.x = x; this.y = y; this.z = z; this.yaw = yaw; this.group.position.set(x, y, z); this.group.rotation.y = yaw; }
  pose(dt, walking) {
    const want = walking && this.motions.walk ? "walk" : "stand"; if (want !== this.cur) { this.cur = want; this.t = 0; }
    const mo = this.motions[this.cur]; if (!mo) return; this.t += dt; const i = Math.floor(this.t * 30) % mo.frames;
    for (const [name, k] of Object.entries(mo.bones)) { const b = this.bones[name]; if (!b) continue; if (k.q) b.quaternion.fromArray(k.q[Math.min(i, k.q.length - 1)]); if (k.t) b.position.fromArray(k.t[Math.min(i, k.t.length - 1)]); }
  }
  dispose() { this.scene.remove(this.group); }
}
const angLerp = (a, b, t) => { let d = ((b - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI; return a + d * Math.min(1, t); };

const MARK = 2.15;
export const QUALITY = {
  Low: { shadows: false, shadowSize: 512, texSize: 512, grass: 450, flowers: 110, blossoms: 80, petals: 30, motes: 20, clouds: 9, dpr: 1, antialias: false },
  Medium: { shadows: true, shadowSize: 1024, texSize: 1024, grass: 1000, flowers: 180, blossoms: 150, petals: 60, motes: 40, clouds: 13, dpr: 1.5, antialias: true },
  High: { shadows: true, shadowSize: 2048, texSize: 1536, grass: 1900, flowers: 260, blossoms: 230, petals: 100, motes: 70, clouds: 17, dpr: 2, antialias: true },
};

export class Scene3D {
  static async create(canvas, qualityName) {
    return new Scene3D(canvas, qualityName, await loadTerraceArt());
  }
  constructor(canvas, qualityName = "High", terraceArt = null) {
    this.canvas = canvas; this.qname = QUALITY[qualityName] ? qualityName : "High"; const q = QUALITY[this.qname];
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: q.antialias, powerPreference: "high-performance", preserveDrawingBuffer: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.dpr));
    this.renderer.shadowMap.enabled = q.shadows; this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 1.05; this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(32, 16 / 9, 0.5, 400);
    this.defaultArena = terraceArt ? buildVerdantTerrace(this.scene, q, terraceArt) : buildArena(this.scene, q);
    this.arena = this.defaultArena;
    this.defaultArenaNodes = [...this.scene.children];
    this.benchMotion = createBenchMotion(this.scene);
    this.defaultBackground = this.scene.background;
    this.defaultFog = this.scene.fog;
    this.terraceAvailable = Boolean(terraceArt);
    this.arenaSkinId = DEFAULT_ARENA_SKIN;
    this.benchXZ = this.arena.benchXZ || benchXZ;
    this.cameraTarget = terraceArt ? terraceTarget : new THREE.Vector3(0.2, 0, 1.0);
    this.useTerraceCamera = !!terraceArt;
    this.cameraUp = new THREE.Vector3();
    this.fx = new Effects(this.scene);
    this.units = new Map(); this.clock = new THREE.Clock(); this.t = 0;
    this.hover = null; this.dragging = false; this.showGrid = true; this.combatView = null;
    this.ray = new THREE.Raycaster(); this.ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.buildTiles(); this.resize(); this.commanderVisual = null;
    this.shakeT = 0;
  }
  async setArenaSkin(skinId) {
    const id = normalizeArenaSkin(skinId);
    if (id === this.arenaSkinId) return id;
    let selected = id;
    if (id !== DEFAULT_ARENA_SKIN) {
      try {
        const art = await loadArenaSkinArt(id);
        this.skinArena ??= buildArenaSkin(this.scene, QUALITY[this.qname]);
        this.skinArena.select(id, art);
      } catch (error) {
        console.warn("Arena artwork is unavailable. Using the default arena.", error);
        selected = DEFAULT_ARENA_SKIN;
      }
    }
    if (selected === this.arenaSkinId) return selected;
    const useSkin = selected !== DEFAULT_ARENA_SKIN;
    for (const node of this.defaultArenaNodes) node.visible = !useSkin;
    if (this.skinArena) this.skinArena.root.visible = useSkin;
    this.scene.background = useSkin ? null : this.defaultBackground;
    this.scene.fog = useSkin ? null : this.defaultFog;
    this.arenaSkinId = selected;
    this.arena = useSkin ? this.skinArena : this.defaultArena;
    this.benchXZ = this.arena.benchXZ || benchXZ;
    this.useTerraceCamera = useSkin || this.terraceAvailable;
    this.cameraTarget = useSkin ? skinCameraTarget : this.terraceAvailable ? terraceTarget : new THREE.Vector3(0.2, 0, 1.0);
    this.camera.clearViewOffset();
    this.cameraUp.set(0, 0, 0);
    if (this.oppPod) this.scene.remove(this.oppPod);
    this.oppPod = null;
    for (let i = 0; i < this.benchHi.length; i++) {
      const { x, z } = this.benchXZ(i);
      this.benchHi[i].position.set(x, BENCH_TOP + .08, z);
      this.benchEtch[i].position.set(x, BENCH_TOP + .08, z);
    }
    this.resize();
    return selected;
  }
  setArenaPhase(phase) { this.arena.setPhase?.(phase); }
  setNumberContainer(el) { this.feedback = new CombatFeedback(el); }
  buildTiles() {
    this.tiles = [];
    const hex = new THREE.Shape(); for (let i = 0; i < 6; i++) { const a = Math.PI / 180 * (60 * i - 30); const x = Math.cos(a) * (R * 0.96), y = Math.sin(a) * (R * 0.96); i ? hex.lineTo(x, y) : hex.moveTo(x, y); } hex.closePath();
    const fillGeo = new THREE.ShapeGeometry(hex); fillGeo.rotateX(-Math.PI / 2);
    const pts = hex.getPoints().map((p) => new THREE.Vector3(p.x, 0, -p.y)); const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
    this.tileGroup = new THREE.Group(); this.scene.add(this.tileGroup);
    const markGeo = new THREE.PlaneGeometry(MARK, MARK); markGeo.rotateX(-Math.PI / 2); // hex art: stroke spans 198x229 of 256 px => 2.15 world units makes it coincide with the tile outline (R*0.96)
    for (let row = 0; row < ROWS; row++) for (let col = 0; col < COLS; col++) {
      const { x, z } = boardXZ(col, row);
      const fill = new THREE.Mesh(fillGeo, new THREE.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0, depthWrite: false })); fill.position.set(x, 0.035, z);
      const line = new THREE.LineLoop(lineGeo, new THREE.LineBasicMaterial({ color: 0xe8fbff, transparent: true, opacity: 0.35, depthWrite: false })); line.position.set(x, 0.045, z);
      const mark = new THREE.Mesh(markGeo, new THREE.MeshBasicMaterial({ map: uiTex("effects/valid"), transparent: true, opacity: 0, depthWrite: false })); mark.position.set(x, 0.06, z);
      this.tileGroup.add(fill, line, mark); this.tiles.push({ col, row, fill, line, mark });
    }
    const benchGeo = new THREE.PlaneGeometry(1.48, 1.18);
    const pad = benchMarkTexture(false), engraving = benchMarkTexture(true);
    this.benchHi = [];
    this.benchEtch = [];
    for (let i = 0; i < BENCH; i++) {
      const p = this.benchXZ(i);
      const mark = new THREE.Mesh(benchGeo, new THREE.MeshBasicMaterial({ map: pad, color: 0xffd486, transparent: true, opacity: 0, depthWrite: false }));
      const etch = new THREE.Mesh(benchGeo, new THREE.MeshBasicMaterial({ map: engraving, color: 0x4c3143, transparent: true, opacity: .32, depthWrite: false }));
      for (const mesh of [mark, etch]) {
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.set(p.x, BENCH_TOP + 0.08, p.z);
        mesh.visible = false;
        this.scene.add(mesh);
      }
      this.benchHi.push(mark);
      this.benchEtch.push(etch);
    }
  }
  setGrid({ mode, hoverCell, hoverBench, flip, shop, commander }) { // mode: 'prep' | 'drag' | 'combat'
    this.tileGroup.visible = mode !== "combat";
    for (const t of this.tiles) {
      const mine = t.row < 4, hov = hoverCell && hoverCell.col === t.col && hoverCell.row === t.row;
      t.line.visible = mode === "drag" ? mine : mine || mode === "prep"; t.line.material.opacity = mine ? (mode === "drag" ? 0.9 : 0.5) : 0.12;
      t.fill.material.color.set(mine ? 0x8affc0 : 0xff6b6b);
      t.fill.material.opacity = mode === "drag" && mine ? (hov ? 0.5 : 0.18) : hov && mode === "prep" && mine ? 0.22 : 0;
      if (mode === "drag" && hov && !mine) { t.fill.material.opacity = 0.35; }
      const mk = t.mark.material; mk.map = uiTex(mode === "drag" ? (mine ? "effects/valid" : "effects/invalid") : "effects/hover");
      mk.opacity = mode === "drag" ? (mine ? (hov ? 1 : 0.5) : hov ? 1 : 0) : mode === "prep" && mine && hov ? 0.9 : 0;
      t.fill.material.opacity = 0; t.line.visible = t.line.visible && mk.opacity < 0.3;
      const match = mode === "prep" && shop?.board.has(`${t.col},${t.row}`);
      t.line.material.color.setHex(match ? 0xffd486 : 0xe8fbff);
      if (match) {
        t.line.visible = true;
        t.line.material.opacity = 1;
        t.fill.material.color.set(0xffc980);
        t.fill.material.opacity = .19;
      }
      if (commander) {
        const chosen = commander.selectedCell?.col === t.col && commander.selectedCell.row === t.row;
        t.line.visible = true;
        t.line.material.color.setHex(mine ? (chosen ? 0xffd08e : 0xe8d3ff) : 0xe8fbff);
        t.line.material.opacity = mine ? 1 : .1;
        t.fill.material.color.setHex(chosen ? 0xffbd78 : 0x56396f);
        t.fill.material.opacity = chosen ? .77 : mine ? .43 : 0;
        mk.opacity = 0;
      }
    }
    this.benchHi.forEach((mark, i) => {
      const match = !commander && shop?.matches.has(i);
      const free = shop && i >= shop.occupied;
      mark.material.opacity = commander ? 0 : match ? 1 : shop?.landing === i ? .64 : mode === "drag" ? (hoverBench === i ? .93 : free ? .38 : 0) : 0;
      mark.visible = mark.material.opacity > 0;
      this.benchEtch[i].visible = Boolean(free && !mark.visible);
    });
    void flip;
  }
  worldOf(cell, flip) { // cell: {col,row} board | {bench:i}
    if (cell.bench !== undefined) { const p = this.benchXZ(cell.bench); return { x: p.x, z: p.z, y: BENCH_TOP + 0.03 }; }
    let { col, row } = cell; if (flip) { col = COLS - 1 - col; row = ROWS - 1 - row; }
    const p = boardXZ(col, row); return { x: p.x, z: p.z, y: 0.02 };
  }
  opponentBenchPosition(index) {
    const p = this.benchXZ(index);
    return { x: 1.2 - p.x, z: 0.5 - p.z, y: (this.arena.opponentBenchTop ?? BENCH_TOP) + 0.03 };
  }
  // ---- unit sync ----
  // list: [{key,id,def,fcolor,stars,items:[{color}],cell|world,hp,mana,showMana,selected,flip,instant}]
  sync(list) {
    const seen = new Set();
    for (const u of list) {
      seen.add(u.key);
      let v = this.units.get(u.key);
      if (!v) {
        if (u.fainted) continue;
        const terrace = this.useTerraceCamera && !u.key.startsWith("m") ? TERRACE_ROWS : null;
        const sprite = this.spriteFor(u.art ?? u.id, !!u.mine);
        v = new UnitVisual(u.key, u.id, u.def, styleOf(u.id, u.def, u.fcolor), this.fx, sprite, terrace);
        if (u.opponentReserve) v.root.scale.setScalar(this.arena.opponentReserveScale ?? 1);
        this.units.set(u.key, v);
        this.scene.add(v.root);
        const w = u.world || this.worldOf(u.cell, u.flip);
        v.place(w.x, w.z, w.y, true);
        v.pop = u.noPop ? 0 : 0.0001;
        if (u.spawnFx) this.fx.burst(v.worldPos(0.8), 0xfff0a0, 14, 1.8);
      }
      v.away = !!u.mine; if (u.big) v.giantT = u.big; // far-side units are drawn larger so they read like the near side
      {
        const artKey = u.art ?? u.id, want = this.spriteFor(artKey, v.away);
        if (v.artKey === undefined) v.artKey = artKey;
        if (v.artKey !== artKey) { const evolving = !u.noEvo && !!want && v.sprMat; v.artKey = artKey; if (evolving) { v.cryKey = u.art; v.onEvolve = this.onEvolve; v.startEvolve(want); } else if (want) v.setSprite(want); }
        else if (want) { if (v.evo) v.evo.want = want; else v.setSprite(want); }
      }
      v.stars = v.stars || 0; v.setStars(u.stars, !u.noUpgradeFx);
      const w = u.world || this.worldOf(u.cell, u.flip); v.place(w.x, w.z, w.y, !!u.instant);
      if (u.lift) v.ty = w.y + 1.0;
      if (v.terraceRows) {
        const overBench = Math.abs(w.z - this.benchXZ(0).z) < .65 && Math.abs(w.x - .6) < 8.1;
        v.shadowFloor = u.lift ? w.y : u.world && u.instant ? (overBench ? BENCH_TOP : 0) : null;
      }
      v.setBars(u.hp ?? 1, u.mana ?? 0, !!u.showMana); v.setItems(u.items || []); v.selected = !!u.selected;
      v.statuses = u.statuses;
      v.deploymentPose = u.deploymentPose;
      if (u.shopArrival || v.shopArrival) {
        v.shopArrival = Boolean(u.shopArrival);
        v.body.visible = !v.shopArrival;
        v.ui.visible = !v.shopArrival && !v.dead;
        if (v.icons) v.icons.visible = v.ui.visible;
      }
      v.root.visible = !u.hidden && !(v.dead && v.deathT > 0.6);
    }
    for (const [k, v] of this.units) if (!seen.has(k)) { v.dispose(); this.units.delete(k); }
  }
  spriteFor(id, back = false) { // own units show the back sprite (they face the enemy); animated sheets (art/anim) when available, else the static art
    const key = back ? id + "_back" : id, A = ART.anim || {}, ak = A[key] ? key : A[id] ? id : null;
    this._sprites ??= new Map();
    if (ak) {
      if (this._sprites.has("a:" + ak)) return this._sprites.get("a:" + ak);
      const t = this.loadUnitSprite((ART.base || "") + "/art/anim/" + ak + ".png", id, A[ak]);
      t.magFilter = THREE.NearestFilter; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false;
      t.repeat.set(1 / A[ak].cols, 1 / A[ak].rows); this._sprites.set("a:" + ak, t); return t;
    }
    const url = artPath("sprites", key) || artPath("sprites", id); if (!url) return null;
    const spriteKey = artPath("sprites", key) ? key : id;
    if (this._sprites.has(spriteKey)) return this._sprites.get(spriteKey);
    const t = this.loadUnitSprite(url, id);
    t.anisotropy = 4; this._sprites.set(spriteKey, t);
    return t;
  }
  loadUnitSprite(url, id, anim) {
    const texture = new THREE.TextureLoader().load(url, (loaded) => {
      if (this.useTerraceCamera) loaded.userData.layout = measureSprite(loaded.image, anim);
      loaded.userData.loading = false;
    }, undefined, () => {
      texture.userData.loading = false;
    });
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.userData.loading = true;
    texture.userData.pokemon = id;
    if (anim) texture.userData.anim = anim;
    return texture;
  }
  clearUnits() {
    for (const v of this.units.values()) v.dispose();
    this.units.clear();
    this.combatView = null;
    this.feedback?.clear();
  }
  setCombatView(view) {
    if (this.combatView === view) return false;
    this.combatView = view;
    for (const [key, v] of this.units) {
      if (!key.startsWith("c")) continue;
      v.dispose();
      this.units.delete(key);
    }
    this.feedback?.clear();
    return true;
  }
  combatAnchors(v) {
    const track = v.barBg;
    const bar = track.getWorldPosition(new THREE.Vector3());
    const size = new THREE.Vector3().setFromMatrixScale(track.matrixWorld).x;
    const half = new THREE.Vector3(size / 2, 0, 0).applyQuaternion(this.camera.quaternion);
    const base = v.root.getWorldPosition(new THREE.Vector3());
    return { bar, left: bar.clone().sub(half), right: bar.clone().add(half), body: base.lerp(bar, .48) };
  }
  fxEvent(kind, key, tgKey, data = {}) {
    const v = this.units.get(key), tg = tgKey !== undefined ? this.units.get(tgKey) : null;
    if (kind === "atk" && v && tg) { v.play("atk", tg.x - v.x, tg.z - v.z); if ((v.def?.range ?? 1) > 1) this.moveFx(v, tg, false); }
    else if (kind === "cast" && v) {
      v.play("cast", tg ? tg.x - v.x : 0, tg ? tg.z - v.z : 0);
      if (tg) this.moveFx(v, tg, true);
      if (data.name) this.feedback?.number(this.combatAnchors(v).bar, key, "cast", "", data.name);
    }
    else if (kind === "dmg" && tg) {
      const ability = data.kind === "ability";
      const hit = data.v <= 0 ? "tick" : data.crit ? "crit" : ability ? "ability" : data.kind === "basic" ? "hit" : "tick";
      const { bar, body } = this.combatAnchors(tg);
      if (ability && data.ability && hit !== "tick") this.feedback?.clearCast(key, data.ability);
      if (hit !== "tick") {
        const flash = tg.flash || 0;
        tg.play("hit", v ? tg.x - v.x : 0, v ? tg.z - v.z : 0);
        tg.flash = Math.max(flash, data.crit ? .9 : ability ? .58 : .37);
        this.feedback?.impact(hit, body, tgKey);
        if (data.crit && ability) this.feedback?.impact("ability", body, tgKey);
      }
      const label = hit === "crit" ? (data.ability ? "CRIT · " + data.ability : "CRIT") : hit === "ability" ? data.ability || "Ability" : "";
      this.feedback?.number(bar, tgKey, hit, String(data.v), label);
    }
    else if (kind === "heal" && tg) { this.fx.burst(tg.worldPos(1.0), 0x7dffa8, 8, 1.2); this.feedback?.number(this.combatAnchors(tg).bar, tgKey, "heal", "+" + data.v); }
    else if (kind === "shield" && tg) { this.fx.ring(tg.worldPos(0.2), 0x9fd8ff, 1.6); }
    else if (kind === "die" && v) v.play("die");
    else if (kind === "status" && v) this.feedback?.impact(data.name, null, key, true);
    else if (kind === "mega" && v) {
      const c = v.worldPos(1.4), n = 14;
      for (let i = 0; i < n; i++) { const a = (i / n) * 6.283, r = 3.2; this.fx.missile(i % 2 ? "ebMega001" : "ebMega003", new THREE.Vector3(c.x + Math.cos(a) * r, c.y + 0.2 + Math.sin(i) * 0.8, c.z + Math.sin(a) * r * 0.6), c, { size: 0.55, dur: 0.55, delay: i * 0.02, add: true, spin: 0 }); }
      this.fx.stamp("ebMega006", c, { size: 1, grow: 3, dur: 0.6, delay: 0.4, add: true }); this.fx.stamp("ebMegaImpact", c, { size: 7, dur: 0.45, delay: 0.5, add: true });
      this.fx.burst(c, 0xffffff, 30, 3.5); this.fx.ring(v.worldPos(0.1), 0xff9bf0, 3.4); this.shake(0.12); this.feedback?.number(v.worldPos(3.2), key, "callout", "", "Mega Evolution!");
    }
    else if (kind === "gmax" && v) {
      const c = v.worldPos(1.6);
      if (data.on) {
        v.giantT = 1.5; this.fx.stamp("ebMegaImpact", c, { size: 9, dur: 0.6, add: true, tint: 0xff2a55 }); this.fx.stamp("ebMega006", c, { size: 1, grow: 6, dur: 0.8, add: true, tint: 0xff4d6d });
        for (let i = 0; i < 16; i++) { const a = (i / 16) * 6.283; this.fx.missile("ebMega003", c, new THREE.Vector3(c.x + Math.cos(a) * 3.6, c.y + 1 + Math.sin(i * 2) * 1.2, c.z + Math.sin(a) * 2.4), { size: 0.6, dur: 0.5, add: true, tint: 0xff3b6b }); }
        this.fx.burst(c, 0xff2a55, 40, 4.5); this.fx.ring(v.worldPos(0.1), 0xff2a55, 4.5); this.shake(0.3); this.feedback?.number(v.worldPos(4.6), key, "callout", "", "Gigantamax!");
      } else { v.giantT = 1; this.fx.burst(c, 0xff7a9a, 22, 3); this.fx.ring(v.worldPos(0.1), 0xff7a9a, 2.5); }
    }
    else if (kind === "buff" && v) this.fx.burst(v.worldPos(1.0), data.name === "control" ? 0xff6bd6 : 0xffd66b, 16, 2);
  }
  setWeatherFx(name) {
    const weather = WEATHER_FX[name];
    const indicator = document.getElementById("combatWeather");
    const label = weather ? "Weather · " + weather[0] : "";
    if (indicator && indicator.textContent !== label) indicator.textContent = label;
    const tint = document.getElementById("weatherTint");
    if (tint) tint.style.backgroundColor = weather?.[1] ?? "transparent";
  }
  // Showdown-style move art by the attacker's type (art/fx).
  moveFx(v, tg, big) {
    const T = { Fire: ["fireball", "flareball"], Electric: ["electroball", "lightning"], Water: ["waterwisp", "waterwisp"], Grass: ["leaf1", "petal"], Ice: ["iceball", "icicle"], Poison: ["poisonwisp", "poisonwisp"], Ghost: ["shadowball", "shadowball"], Dark: ["shadowball", "stare"], Psychic: ["mistball", "mistball"], Fairy: ["shine", "rainbow"], Dragon: ["bluefireball", "flareball"], Rock: ["rock1", "rock2"], Ground: ["mudwisp", "rock2"], Steel: ["greenmetal1", "sword"], Fighting: ["fist", "foot"], Flying: ["feather", "feather"], Bug: ["web", "leaf2"], Normal: ["impact", "impact"] };
    const ty = v.def?.types?.[0] ?? v.def?.faction ?? "Normal", pair = T[ty] ?? T.Normal, melee = (v.def?.range ?? 1) <= 1;
    const a = v.worldPos(1.5), b = tg.worldPos(1.3);
    if (big) { // ability cast: bigger payload plus an impact stamp at the target
      if (melee) this.fx.stamp(pair[1], b, { size: 1.8, dur: 0.5, grow: 0.4, spin: 0 }); else this.fx.missile(pair[1], a, b, { size: 1.3, dur: 0.32, arc: 0.6, spin: 4 });
      this.fx.stamp(pair[0], b, { size: 1.5, dur: 0.45, grow: 0.5, delay: melee ? 0 : 0.3, add: ty !== "Normal" });
      return;
    }
    this.fx.missile(pair[0], a, b, { size: .70, dur: 0.22, arc: 0.35, spin: pair[0] === "feather" ? 0 : 5 });
  }
  shake(amount = 0.15) { this.shakeT = amount; }
  // ---- camera / resize ----
  resize() {
    const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight;
    this.renderer.setSize(w, h, false); this.camera.aspect = w / h;
    if (this.useTerraceCamera) {
      if (this.arena.frameCamera) this.arena.frameCamera(this.camera, w / h);
      else frameTerrace(this.camera, w / h);
      this.basePos = this.camera.position.clone();
      return;
    }
    // keep the whole battlefield + bench framed on any aspect ratio
    const base = 29.5, need = 16 / 9; this.camera.fov = w / h >= need ? base : (Math.atan(Math.tan((base * Math.PI) / 360) * need / (w / h)) * 360) / Math.PI;
    this.camera.setViewOffset(w, h, 0, h * 0.02, w, h); this.camera.updateProjectionMatrix(); this.applyCamView();
  }
  // camera angle presets (toggle with the camera button or C)
  static CAMS = [{ name: "Classic", pos: [0.4, 13.4, 29.4], look: [0.2, 0, 1.0] }, { name: "High", pos: [0.4, 33, 15.5], look: [0.2, 0, 3.2] }, { name: "Close", pos: [0.4, 9.5, 22.5], look: [0.2, 0, 1.6] }, { name: "Left", pos: [-17, 15, 21], look: [0.4, 0, 1.0] }, { name: "Right", pos: [17.8, 15, 21], look: [0, 0, 1.0] }];
  camIndex = (() => { try { return Math.max(0, Math.min(Scene3D.CAMS.length - 1, Number(localStorage.getItem("ptx.cam")) || 0)); } catch { return 0; } })();
  applyCamView() { const c = Scene3D.CAMS[this.camIndex]; this.camera.position.set(...c.pos); this.basePos = this.camera.position.clone(); this.camLook = new THREE.Vector3(...c.look); this.camera.lookAt(this.camLook); }
  cycleCam() { if (this.useTerraceCamera) return null; this.camIndex = (this.camIndex + 1) % Scene3D.CAMS.length; try { localStorage.setItem("ptx.cam", this.camIndex); } catch {} this.applyCamView(); return Scene3D.CAMS[this.camIndex].name; }
  // ---- picking ----
  ndc(cx, cy) { const r = this.canvas.getBoundingClientRect(); return new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1); }
  groundPoint(cx, cy, y = 0) {
    this.ray.setFromCamera(this.ndc(cx, cy), this.camera); const pl = new THREE.Plane(new THREE.Vector3(0, 1, 0), -y), out = new THREE.Vector3();
    return this.ray.ray.intersectPlane(pl, out) ? out : null;
  }
  pickCell(cx, cy, flip) {
    const p = this.groundPoint(cx, cy, 0.02); if (!p) return null; let best = null, bd = R * 0.98;
    for (let row = 0; row < ROWS; row++) for (let col = 0; col < COLS; col++) {
      const c = this.worldOf({ col, row }, flip), d = Math.hypot(p.x - c.x, p.z - c.z); if (d < bd) { bd = d; best = { col, row }; }
    }
    return best;
  }
  // Commander marks are rings drawn under Pokémon and on the trap cell.
  setMarks(list) {
    this.marks ||= new Map();
    const want = new Set(list.map((mark) => mark.key));
    for (const [key, ring] of this.marks) if (!want.has(key)) {
      this.scene.remove(ring);
      ring.material.dispose();
      this.marks.delete(key);
    }
    for (const it of list) {
      let ring = this.marks.get(it.key);
      if (!ring) {
        this.markGeometry ??= new THREE.TorusGeometry(0.52, 0.07, 8, 32);
        ring = new THREE.Mesh(this.markGeometry, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
        ring.rotation.x = Math.PI / 2;
        this.scene.add(ring);
        this.marks.set(it.key, ring);
      }
      const target = Boolean(it.style);
      ring.material.color.set(it.color);
      ring.material.opacity = it.style === "candidate" ? .8 : .96;
      ring.scale.setScalar(it.style === "selected" ? 1.47 : target ? 1.29 : 1);
      const w = this.worldOf(it.cell, false);
      ring.position.set(w.x, w.y + (target ? .09 : .075), w.z);
    }
  }
  pickBench(cx, cy) {
    const p = this.groundPoint(cx, cy, BENCH_TOP); if (!p) return null;
    for (let i = 0; i < BENCH; i++) { const b = this.benchXZ(i); if (Math.abs(p.x - b.x) < 0.8 && Math.abs(p.z - b.z) < 0.78) return i; }
    return null;
  }
  pickUnit(cx, cy, maxPx = 46) {
    const r = this.canvas.getBoundingClientRect(); let best = null, bd = maxPx * (r.width / 1280);
    const v3 = new THREE.Vector3();
    for (const v of this.units.values()) {
      if (!v.root.visible || v.dead) continue;
      if (v.pickRise !== undefined) {
        v3.setFromMatrixPosition(v.spr.matrixWorld).addScaledVector(this.cameraUp, v.pickRise * v.root.scale.y);
      } else {
        v3.set(v.x, v.y + 0.9 * v.baseScale * v.root.scale.y, v.z);
      }
      v3.project(this.camera);
      const sx = r.left + (v3.x * 0.5 + 0.5) * r.width, sy = r.top + (-v3.y * 0.5 + 0.5) * r.height, d = Math.hypot(sx - cx, sy - cy);
      if (d < bd) { bd = d; best = v; }
    }
    return best;
  }
  cellScreen(cell, lift = 0.9) { const w = this.worldOf(cell, false); return this.screenOf(new THREE.Vector3(w.x, w.y + lift, w.z)); } // used by UI tests
  deploymentGround() {
    const source = this.arena.groundSource?.(this.camera);
    if (!source) return null;
    const view = this.canvas.getBoundingClientRect();
    return { ...source, x: view.left + source.x * view.width, y: view.top + source.y * view.height,
      width: source.width * view.width, height: source.height * view.height };
  }
  screenOf(v3, r = this.canvas.getBoundingClientRect()) { const p = v3.clone().project(this.camera); return { x: r.left + (p.x * 0.5 + 0.5) * r.width, y: r.top + (-p.y * 0.5 + 0.5) * r.height }; }
  // ---- commander on the podium ----
  setCommander(id, def, fcolor) {
    if (this.commanderId === id) return; this.commanderId = id;
    if (this.commanderVisual) { this.commanderVisual.dispose(); this.commanderVisual = null; }
    const keep = this.me ? { x: this.me.x, z: this.me.z, yaw: this.me.yaw } : null;
    if (this.me) { this.me.dispose(); this.me = null; }
    loadTrainer(id).then((m) => { // the real 3D trainer walks the island; fall back to a flat sprite figure if the model can't load
      if (this.commanderId !== id) return;
      if (!m) { const v = new UnitVisual("commander", id, def, styleOf(id, def, fcolor), this.fx, this.spriteFor(id)); v.ui.visible = false; if (v.icons) v.icons.visible = false; v.shadow.visible = false; v.place(this.arena.podium.position.x, this.arena.podium.position.z, 0.95, true); this.scene.add(v.root); this.commanderVisual = v; return; }
      const pp = this.arena.podium.position; this.me = new Walker(this.scene, m); this.meV = { vy: 0, lift: 0, mv: false };
      const st = keep || { x: pp.x, z: pp.z, yaw: 1.25 }; this.me.place(st.x, this.groundY(st.x, st.z), st.z, st.yaw);
    });
  }
  // ---- walking trainers (local player + visitors) ----
  // opponent's podium (mirror of mine, far corner) shown while their commander is on display
  showOppPodium(on) {
    if (!this.oppPod) { this.oppPod = this.arena.podium.clone(true); const P = this.arena.podium.position; this.oppPod.position.set(-P.x, P.y, -P.z); this.oppPod.rotation.y = Math.PI; this.scene.add(this.oppPod); }
    this.oppPod.visible = !!on; if (this.arena.oppBench) this.arena.oppBench.visible = !!on;
  }
  groundY(x, z) { const P = this.arena.podium.position, d = Math.hypot(x - P.x, z - P.z); const base = this.arena.terrainY ? this.arena.terrainY(x, z) : 0; if (d < 1.9) return 0.95; if (d < 2.8) return base + (0.95 - base) * (1 - (d - 1.9) / 0.9); return base; }
  clampWalk(x, z) { const cx = -0.2, cz = 0.6, rx = 11.4, rz = 9.4, nx = (x - cx) / rx, nz = (z - cz) / rz, r = Math.hypot(nx, nz); return r > 1 ? { x: cx + nx / r * rx, z: cz + nz / r * rz } : { x, z }; }
  setInput(ix, iz, jump) { this.input = { ix, iz, jump }; }
  localPose() { const w = this.me; return w ? { x: w.x, y: w.y, z: w.z, yaw: w.yaw, mv: !!this.meV.mv } : null; }
  localEmoteAnchor() {
    if (this.me) {
      const { x, y, z } = this.me;
      return this.screenOf(new THREE.Vector3(x, y + 2.05, z));
    }
    return this.commanderVisual ? this.screenOf(this.commanderVisual.worldPos(3.4)) : null;
  }
  teleportLocal(x, z, yaw) { if (this.me) { this.meV.vy = 0; this.meV.lift = 0; this.me.place(x, this.groundY(x, z), z, yaw ?? this.me.yaw); } }
  setRemote(list) { // [{key, cmd, x, z, y, yaw, mv}] trainers visible on the island being viewed
    this.remote ||= new Map(); const want = new Set(list.map((r) => r.key));
    for (const [k, w] of this.remote) if (!want.has(k)) { if (w.walker) w.walker.dispose(); this.remote.delete(k); }
    for (const r of list) {
      let w = this.remote.get(r.key); if (w && w.cmd !== r.cmd) { if (w.walker) w.walker.dispose(); this.remote.delete(r.key); w = null; }
      if (!w) { w = { cmd: r.cmd, walker: null, loading: true, tgt: r }; this.remote.set(r.key, w); loadTrainer(r.cmd).then((m) => { if (this.remote.get(r.key) !== w || !m) return; w.walker = new Walker(this.scene, m); w.loading = false; w.walker.place(w.tgt.x, w.tgt.y, w.tgt.z, w.tgt.yaw); }); }
      w.tgt = r;
    }
  }
  frame(arenaVisible = true) {
    const elapsed = this.clock.getDelta();
    const dt = Math.min(0.05, elapsed); this.t += dt;
    this.arena.update(this.t, this.useTerraceCamera ? Math.min(elapsed, 1) : dt, arenaVisible); this.fx.update(dt);
    if (this.useTerraceCamera) this.cameraUp.set(0, 1, 0).applyQuaternion(this.camera.quaternion);
    for (const v of this.units.values()) {
      if (v.deploymentPose) v.pop = 0;
      v.update(dt, this.t, this.cameraUp);
      const pose = v.deploymentPose;
      if (pose) {
        v.body.position.y += pose.height;
        v.body.scale.x *= pose.spread;
        v.body.scale.y *= pose.squash;
        v.body.scale.z *= pose.spread;
      }
      if (pose || v.deploymentAnimated) {
        v.deploymentAnimated = Boolean(pose);
        const opacity = pose?.opacity ?? 1;
        if (v.sprMat) v.sprMat.opacity = opacity;
        else v.body.visible = !v.shopArrival && opacity > .04;
        v.ui.visible = !v.dead && !v.shopArrival && !pose?.airborne && opacity >= .6 && !v.srcTex?.userData.loading;
        if (v.icons) v.icons.visible = v.ui.visible;
      }
    }
    if (this.commanderVisual) this.commanderVisual.update(dt, this.t);
    if (this.me) { // local trainer: walk with the joystick/keys, jump with space
      const w = this.me, V = this.meV, inp = this.input || { ix: 0, iz: 0, jump: false }, len = Math.hypot(inp.ix, inp.iz), sp = 4.4;
      let moving = false;
      if (len > 0.08) { const k = Math.min(1, len) / len; const c = this.clampWalk(w.x + inp.ix * k * sp * dt, w.z + inp.iz * k * sp * dt); w.x = c.x; w.z = c.z; w.yaw = angLerp(w.yaw, Math.atan2(inp.ix, inp.iz), dt * 12); moving = true; }
      if (inp.jump && V.lift <= 0.001 && V.vy === 0) V.vy = 6.4;
      V.vy -= 18 * dt; V.lift += V.vy * dt; if (V.lift <= 0) { V.lift = 0; V.vy = 0; }
      V.mv = moving; w.y = this.groundY(w.x, w.z) + V.lift; w.group.position.set(w.x, w.y, w.z); w.group.rotation.y = w.yaw; w.pose(dt, moving && V.lift < 0.05);
    }
    if (this.remote) for (const r of this.remote.values()) { const w = r.walker; if (!w) continue; const t = r.tgt, k = Math.min(1, dt * 10); w.x += (t.x - w.x) * k; w.z += (t.z - w.z) * k; w.y += (t.y - w.y) * k; w.yaw = angLerp(w.yaw, t.yaw, dt * 12); w.group.position.set(w.x, w.y, w.z); w.group.rotation.y = w.yaw; w.pose(dt, !!t.mv); }
    if (this.shakeT > 0) { this.shakeT -= dt; const a = this.shakeT; this.camera.position.set(this.basePos.x + (Math.random() - 0.5) * a, this.basePos.y + (Math.random() - 0.5) * a, this.basePos.z); } else if (this.basePos) this.camera.position.copy(this.basePos);
    this.camera.lookAt(this.camLook || this.cameraTarget);
    this.benchMotion.frame({ arenaId: this.arenaSkinId, visible: arenaVisible, camera: this.camera,
      viewport: this.canvas, benchXZ: this.benchXZ, units: this.units, time: this.t, combat: Boolean(this.combatView) });
    this.renderer.render(this.scene, this.camera);
    if (this.combatView && this.feedback) {
      const rect = this.canvas.getBoundingClientRect();
      this.feedback.draw(this.units, (p) => this.screenOf(p, rect), (v) => this.combatAnchors(v), rect);
    }
    return dt;
  }
}
