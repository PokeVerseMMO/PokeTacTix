// PokéTactix client: menu, lobby, 3D battle screen (Three.js), mockup-style HUD, drag & drop, combat replay.
import { Scene3D } from "./scene.js?v=14";
import { COLS, ROWS } from "./arena.js";
import { initGallery, openGallery } from "./gallery.js";
import { Audio2 } from "./audio.js";
import { portrait, iconSvg, loadArtManifest, artPath } from "./art.js";
import { Lobby3D } from "./lobby3d.js";
import { createCardDraw } from "./card-draw.js";
import { createShopShowcase } from "./shop-showcase.js?v=2";
import { createDuelBanners } from "./duel-banners.js";
import { createFinalsBroadcast } from "./finals-broadcast.js";
import { createFinalsLoadout } from "./finals-loadout.js?v=2";
import { setTrainerPortrait } from "./finals-cosmetics.js";
import { createLoadoutBench } from "./loadout-bench.js";
import { createUnitInspector } from "./unit-inspector.js";
import { createRivalRail } from "./rival-rail.js";
import { createAceSpotlight } from "./ace-spotlight.js";
import { createCommandMedallion } from "./command-medallion.js";
import { createSpotlightVault } from "./spotlight-vault.js";
import { createTeamLens, describeSynergyTiers } from "./team-lens.js?v=3";
import { createArenaRoute } from "./arena-route.js";
import { createPavilionStage } from "./pavilion-stage.js";
import { createArenaCall } from "./arena-call.js";
import { createArenaSkinPicker } from "./arena-skin-picker.js?v=4";
import { benchMotionPreference } from "./bench-motion.js?v=2";
import { createDeploymentEffects, createDeploymentPicker } from "./deployment-effects.js?v=9";
import { ARENA_SKINS } from "./arena-skin-catalog.js";
import { createTrainerEmotes } from "./trainer-emotes.js?v=2";
import { createCosmeticWallet } from "./cosmetic-wallet.js";
import { cosmeticName, createCosmeticShop } from "./cosmetic-shop.js";
const $ = (id) => document.getElementById(id);
const cosmeticWallet = createCosmeticWallet(() => apiBase().http);
const openCosmeticShop = (category, id) => cosmeticShop.open(category, id);
const arenaSkinPicker = createArenaSkinPicker($("arenaSkinPicker"), $("navArenaSkins"), cosmeticWallet, openCosmeticShop);
const deploymentPicker = createDeploymentPicker($("deploymentPicker"), $("navDeploymentFx"), id => artPath("sprites", id), () => arenaSkinPicker.equipped, cosmeticWallet, openCosmeticShop);
const deploymentFx = createDeploymentEffects($("deploymentCanvas"), unit => {
  const id = unit.formArt || formId(unit);
  return artPath("sprites", id + "_back") || artPath("sprites", id);
});
const trainerEmotes = createTrainerEmotes({
  dialog: $("trainerEmotePicker"), launcher: $("navEmotes"), menu: $("emoteMenu"),
  trigger: document.querySelector('[data-tool="emotes"]'), bubble: $("emoteBubble"), announcement: $("emoteAnnouncement"),
  sprite: (id) => artPath("sprites", id),
  wallet: cosmeticWallet, openShop: openCosmeticShop,
  preview() {
    const name = selectedCommander(), id = name.toLowerCase();
    const trainer = artPath("trainers/podium", id) || artPath("trainers", id);
    return { name, trainer, arena: ARENA_SKINS.jade.art };
  },
  anchor() {
    const point = scene?.localEmoteAnchor();
    return point && { x: point.x / stageScale, y: point.y / stageScale, width: innerWidth / stageScale, height: innerHeight / stageScale };
  },
});
const duelCue = $("duelCue");
const duelBanners = createDuelBanners(duelCue, $("duelAnnouncement"));
const finalsBroadcast = createFinalsBroadcast($("over"));
const finalsLoadout = createFinalsLoadout($("over").querySelector(".finals-loadout"), finalsBroadcast.updatePreview, cosmeticWallet, (category, id) => {
  closeCosmetics();
  openCosmeticShop(category, id);
});
const cosmeticShop = createCosmeticShop($("cosmeticShop"), $("navCosmetics"), cosmeticWallet, (category, id) => {
  if (category === "arena") arenaSkinPicker.open(id);
  else if (category === "deployment") deploymentPicker.open(id);
  else if (category === "emote") trainerEmotes.open(id);
  else openFinalsPreview(category, id);
}, () => {
  const commander = selectedCommander(), image = trainerAvatar(commander);
  return { image, initials: image === "none" ? commander.slice(0, 2).toUpperCase() : "" };
});
let matchCosmetics = finalsLoadout.equipped;
const COMBAT_LEAD_IN = .9;
const qs = new URLSearchParams(location.search);
let avatars = new Map(), lastViewed = null, lastAvatarSent = 0, walkKeys = { l: 0, r: 0, u: 0, d: 0, jump: false }, joy = { ix: 0, iz: 0 }, scouting = null, lastCombat = null;
let DATA = null, ws = null, state = null, combat = null, spec = null, watchKey = "", scene = null, lastMode = "solo";
let timerBase = null, selUid = null, drag = null, ptr = { x: 0, y: 0 }, hoverTip = null, phaseAt = 0, lastRound = -1, previousGold = null;
let nextCombatHover = 0;
const TIER_COLORS = ["#9aa3b8", "#59c27a", "#4aa3ff", "#b36bff", "#ffb23e"];
const RARITY_COLORS = { Rare: "#4aa3ff", Epic: "#b36bff", Legendary: "#ffb23e" };
const hexNum = (s) => parseInt(s.slice(1), 16);
const FACTIONS = ["JJK", "AOT", "CSM", "TG", "SAO"], ROLES = ["Fighter", "Assassin", "Ranger", "Caster", "Guardian", "Support"];
const thOf = (k) => DATA.synergies?.[k]?.thresholds || THRESH[k] || [2, 4];
const cryOf = (u) => { const f = formId(u), l = (defOf(u.id) || {}).evolutionLine || [u.id]; for (const k of [u.formArt, f, ...[...l].reverse(), u.id]) if (k && Audio2.CRIES.has(k)) return k; return u.id; };
const formId = (u) => { const l = (defOf(u.id) || {}).evolutionLine || [u.id]; return l[Math.min(u.stars - 1, l.length - 1)]; };
const nameOf = (u) => { const d = defOf(u.id), f = formId(u); return !d ? u.id : f === u.id ? d.name : prettyName(f); }; // evolved form name (Froakie -> Greninja)
const prettyName = (id) => id.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
const THRESH = { Fighter: [2, 4, 6], Guardian: [2, 4, 6], Caster: [2, 4, 6], Support: [2, 4, 6], Ranger: [2, 4, 6], Assassin: [2, 4, 6], JJK: [2, 4], CSM: [2, 4], SAO: [2, 4], AOT: [2, 4], TG: [2, 4] };

let stageScale = 1;
function fitShopAboveBench() {
  const match = $("match");
  const benchBottom = scene?.arena.benchBottom;
  if (benchBottom === undefined || match.classList.contains("hidden") || match.dataset.phase === "combat") {
    match.style.removeProperty("--shop-card-reduction");
    return;
  }
  const view = scene.canvas.getBoundingClientRect();
  const shop = $("shopWrap").getBoundingClientRect();
  const applied = parseFloat(match.style.getPropertyValue("--shop-card-reduction")) || 0;
  // The shop is bottom-aligned, so shortening its cards lowers its top by the same amount.
  const naturalTop = shop.top - applied * stageScale;
  const benchEdge = view.top + benchBottom * view.height;
  const clearance = 10;
  const reduction = Math.max(0, Math.min(33, Math.ceil((benchEdge - naturalTop) / stageScale + clearance)));
  match.style.setProperty("--shop-card-reduction", `${reduction}px`);
}

function fit() {
  // responsive anchors: the stage is the real window divided by one uniform scale, so edge-anchored HUD stays on its edge at any aspect ratio
  stageScale = Math.min(innerWidth / 1280, innerHeight / 720);
  const st = $("stage"); st.style.width = innerWidth / stageScale + "px"; st.style.height = innerHeight / stageScale + "px"; st.style.transform = `scale(${stageScale})`;
  if (scene) {
    scene.resize();
    // Keep standing controls above the reserve sprites as the arena reframes.
    const benchTop = scene.cellScreen({ bench: 0 }, 2.6).y;
    st.style.setProperty("--bench-clearance-top", `${Math.floor(benchTop / stageScale) - 8}px`);
  }
  fitShopAboveBench();
  if (selUid !== null) renderInspector();
}
addEventListener("resize", fit);
const show = (id, { preview = false } = {}) => {
  $("over").toggleAttribute("data-preview", id === "over" && preview);
  if (id !== "lobby") arenaCall.clear();
  if (id !== "over") finalsBroadcast.clear();
  if (id !== "match") {
    cardDraw.update(null);
    spotlightVault.clear();
    teamLens.clear();
    arenaRoute.clear();
    cardsOpen = false;
    commandMedallion.clear();
    shopShowcase.clear();
    duelBanners.clear();
    deploymentFx.clear();
    scene?.benchMotion.clear();
    trainerEmotes.clear();
    $("combatWait").textContent = "";
    scene?.setWeatherFx(null);
    const tool = document.querySelector('[data-tool="equipment"]');
    tool.classList.remove("on");
    tool.setAttribute("aria-expanded", "false");
    $("bagPanel").classList.add("hidden");
    loadoutBench.clear();
    const damageTool = document.querySelector('[data-tool="damage"]');
    damageTool.classList.remove("on");
    damageTool.setAttribute("aria-expanded", "false");
    $("dmgPanel").classList.add("hidden");
    lastCombat = combat = null;
    aceSpotlight.clear();
    selUid = hoverTip = null;
    unitInspector.show(null);
    unitInspector.hideTip();
    scouting = spec = lastViewed = homePose = null;
    watchKey = "";
    document.body.classList.remove("scouting");
    $("scoutPanel").classList.add("hidden");
    rivalRail.clear();
  }
  if (id === "menu") Audio2.music("title");
  else {
    pavilionStage.close();
    arenaSkinPicker.close();
    deploymentPicker.close();
    trainerEmotes.closePicker();
    cosmeticShop.close();
  }
  if (id === "over" && !preview) Audio2.music("victory_trainer");
  for (const screen of document.querySelectorAll(".screen")) {
    if (screen.id !== "settingsPanel") screen.classList.toggle("hidden", screen.id !== id);
  }
  if (id === "match") fitShopAboveBench();
};
const apiBase = () => {
  const v = $("server").value.trim();
  if (!v) return { http: location.origin, ws: location.origin.replace(/^http/, "ws") };
  const w = v.startsWith("ws") ? v : "ws://" + v;
  return { http: w.replace(/^ws/, "http"), ws: w };
};
const factionColor = (f) => { const c = DATA.rules.factionColors[f] || [200, 200, 200]; return `rgb(${c[0]},${c[1]},${c[2]})`; };
const fRGB = (f) => DATA.rules.factionColors[f] || [200, 200, 200];
const defOf = (id) => DATA.byId[id];
const itemList = (keys = []) => keys.map((k) => ({ color: hexNum(RARITY_COLORS[DATA.itemBy[k]?.rarity] || "#ffffff") }));

let lobby3d = null;
function selectedCommander() {
  const saved = localStorage.cmd || "Blue";
  const roster = DATA?.rules.commanders;
  return !roster || roster.some((trainer) => trainer.id === saved) ? saved : roster[0]?.id || "Blue";
}
async function showLobbyModel(id) {
  try {
    lobby3d ??= new Lobby3D($("heroCanvas"));
    return await lobby3d.show(id.toLowerCase());
  } catch (error) {
    console.warn("Lobby trainer model", error);
    return false;
  }
}
const pavilionStage = createPavilionStage($("cmdPicker"), {
  canvas: $("heroCanvas"),
  art: artPath,
  model: showLobbyModel,
  selected: selectedCommander,
  select(id) {
    localStorage.cmd = id;
    setCommanderVisual(id);
  },
  pokemonName: (id) => defOf(id)?.name || prettyName(id),
  board: { cols: COLS, rows: ROWS },
  cards: () => DATA.gogoCards ?? [],
  rarityName: (id) => DATA.rules.gogoNames?.[id],
  onOpenChange(open) {
    $("navPrep").classList.toggle("on", !open);
    $("navCollection").classList.toggle("on", open);
    if (open) $("navPrep").removeAttribute("aria-current");
    else $("navPrep").setAttribute("aria-current", "page");
    for (const id of ["heroPlate", "navCollection"]) $(id).setAttribute("aria-expanded", String(open));
  },
});
const arenaCall = createArenaCall($("lobby"), {
  canvas: $("heroCanvas"),
  art: artPath,
  avatar: trainerAvatar,
  model: showLobbyModel,
  leave() {
    leave();
    $("online").focus();
  },
});
// ---------------- data + menu ----------------
async function loadData() {
  const base = apiBase().http;
  DATA = await (await fetch(base + "/data.json")).json();
  DATA.byId = Object.fromEntries([...DATA.roster, ...(DATA.enemies || [])].map((u) => [u.id, u]));
  DATA.itemBy = Object.fromEntries((DATA.items || []).map((i) => [i.key, i]));
  await loadArtManifest(base);
  pavilionStage.setRoster(DATA.rules.commanders);
  $("navCosmetics").disabled = !DATA.rules.commanders.length;
  $("navDeploymentFx").disabled = false;
  $("navEmotes").disabled = false;
  initGallery({ DATA, show, defOf, emb, ric, portraitOf, roleName, prettyName, TIER_COLORS, TIER_NAME, RARITY_COLORS });
  if (!scene) {
    scene = await Scene3D.create($("view"), localStorage.quality || "High"); scene.setNumberContainer($("numbers")); document.body.classList.toggle("fixedcam", !!scene.useTerraceCamera); scene.onEvolve = (v) => { Audio2.sfx("egg_hatch", 0.9); setTimeout(() => { Audio2.jingle("evolved", 0.9); Audio2.cry(v.cryKey || v.id, 1); }, 1100); }; $("quality").value = scene.qname; fit();
    requestAnimationFrame(loop);
  }
  setCommanderVisual(selectedCommander());
}
function setCommanderVisual(cid) {
  const cm = (DATA.rules.commanders || []).find((c) => c.id === cid); if ($("cmdInfo") && cm) $("cmdInfo").textContent = cm.text; if ($("heroName")) $("heroName").textContent = cid;
  updateLobbyPortrait(cid);
  if (!$("cmdPicker").open) showLobbyModel(cid);
  const id = cid.toLowerCase(), d = defOf(id) || { role: "Caster", faction: "JJK", name: cid };
  scene && scene.setCommander(id, d, fRGB(d.faction));
}
function updateLobbyPortrait(cid) {
  const image = trainerAvatar(cid);
  setTrainerPortrait($("lmAvatar"), image, image === "none" ? cid.slice(0, 2).toUpperCase() : "", finalsLoadout.equipped.frame);
}
cosmeticWallet.subscribe(() => { if (DATA && !$("menu").classList.contains("hidden")) updateLobbyPortrait(selectedCommander()); });
$("name").value = localStorage.name || "Player";
$("helpBtn").onclick = () => $("helpPanel").classList.toggle("hidden");
$("navPrep").onclick = pavilionStage.close;
$("heroPlate").onclick = pavilionStage.open;
$("navCollection").onclick = pavilionStage.open;
function openFinalsPreview(category, id) {
  const commander = selectedCommander();
  const rivals = DATA.rules.commanders.filter(({ id }) => id !== commander).slice(0, 7);
  const standings = [
    { seat: 0, placement: 1, name: $("name").value.trim() || "Player", commander, cosmetics: finalsLoadout.equipped },
    ...rivals.map(({ id }, index) => ({ seat: index + 1, placement: index + 2, name: `Rival ${index + 1}`, commander: id })),
  ];
  showCosmeticReward(null);
  show("over", { preview: true });
  finalsBroadcast.show({ seat: 0, placement: 1, standings }, { preview: true });
  finalsLoadout.preview(category, id);
}
$("navGallery").onclick = () => openGallery("hero"); $("sideGallery").onclick = () => openGallery("hero"); $("navEncy").onclick = () => openGallery("encyclopedia");
$("modeBtn").onclick = () => $("modePanel").classList.toggle("hidden");
for (const v of ["Beginner", "Intermediate", "Hard"]) { const b = document.createElement("button"); b.className = "lm-btn"; b.textContent = v; b.onclick = () => { $("difficulty").value = v; $("modeTxt").textContent = `Practice · ${v}`; $("modePanel").classList.add("hidden"); }; $("diffBtns").appendChild(b); }
$("lbBtn").onclick = () => { $("menuMsg").textContent = "Leaderboards need an online server."; };
if (localStorage.server) $("server").value = localStorage.server;
if (qs.get("server")) $("server").value = qs.get("server");

let loadingArena = false;
async function connect(mode) {
  if (loadingArena || ws && ws.readyState < WebSocket.CLOSING) return;
  if (!scene) { $("menuMsg").textContent = "Game is still loading."; return; }
  loadingArena = true;
  $("menuMsg").textContent = "Connecting…";
  try {
    await cosmeticWallet.refresh();
    const arena = arenaSkinPicker.equipped;
    if (scene.arenaSkinId !== arena) {
      $("menuMsg").textContent = "Loading arena…";
      await scene.setArenaSkin(arena);
      fit();
    }
  } finally { loadingArena = false; }
  scene.setArenaPhase("Preparation");
  lastMode = mode;
  localStorage.name = $("name").value; localStorage.server = $("server").value;
  $("menuMsg").textContent = "Connecting…";
  let socket;
  try { socket = new WebSocket(apiBase().ws); } catch (e) { $("menuMsg").textContent = "Bad server address."; return; }
  ws = socket;
  socket.onopen = () => {
    if (ws !== socket) return;
    const commander = selectedCommander();
    matchCosmetics = finalsLoadout.equipped;
    deploymentFx.begin(deploymentPicker.equipped);
    trainerEmotes.beginMatch();
    socket.send(JSON.stringify({ t: "join", mode, name: $("name").value, commander, cosmetics: matchCosmetics, cosmeticToken: cosmeticWallet.token, difficulty: $("difficulty").value }));
    $("menuMsg").textContent = "";
    show(mode === "solo" ? "match" : "lobby");
    if (mode !== "solo") {
      arenaCall.begin(commander);
      $("queueLeave").focus();
    }
  };
  socket.onerror = () => {
    if (ws !== socket) return;
    $("menuMsg").textContent = "Could not reach the server.";
    show("menu");
  };
  socket.onclose = () => {
    if (ws !== socket) return;
    ws = null;
    if (!$("over").classList.contains("hidden")) return;
    if ($("menu").classList.contains("hidden")) {
      $("menuMsg").textContent = "Disconnected from the server.";
      show("menu");
      state = null;
      combat = null;
    }
  };
  socket.onmessage = (event) => {
    if (ws === socket) onMessage(JSON.parse(event.data));
  };
}
$("solo").onclick = () => connect("solo");
$("online").onclick = () => connect("online");
function closeCosmetics() {
  show("menu");
  updateLobbyPortrait(selectedCommander());
  $("navCosmetics").focus();
}
$("again").onclick = () => $("over").hasAttribute("data-preview") ? closeCosmetics() : leave();
$("over").addEventListener("keydown", (event) => {
  if (!event.defaultPrevented && event.key === "Escape" && $("over").hasAttribute("data-preview")) closeCosmetics();
});
function leave() {
  const socket = ws;
  ws = null;
  try { socket?.close(); } catch {}
  state = null;
  combat = null;
  timerBase = null;
  selUid = null;
  scouting = null;
  closeSynDetail();
  synGridSignature = "";
  lastRound = -1;
  document.body.classList.remove("scouting", "modalpick", "supplying", "carding");
  $("settingsPanel").classList.add("hidden");
  show("menu");
  scene && scene.clearUnits();
}
$("server").addEventListener("change", () => { cosmeticWallet.refresh(); loadData(); });
async function showRank() {
  const name = $("name").value.trim(); if (!name) return;
  try {
    const p = await (await fetch(apiBase().http + "/api/profile?name=" + encodeURIComponent(name))).json();
    if (p.tier) { $("rkName").textContent = p.label; $("rkRP").textContent = p.rp + " RP"; $("rkTitle").textContent = p.title; $("rkNote").textContent = `${p.matches} matches, ${p.wins} wins`; }
    $("rankBox").innerHTML = p.tier ? `Rank: <b>${p.label}</b> · ${p.rp} RP · ${p.title} · ${p.matches} matches, ${p.wins} wins (online matches are ranked)` : "";
  } catch { $("rankBox").textContent = ""; }
}
$("name").addEventListener("change", showRank); setTimeout(showRank, 300);
// settings
const openSettings = () => { $("settingsPanel").classList.remove("hidden"); $("leave").style.display = state ? "" : "none"; syncCommandMedallion(); };
$("settings").onclick = openSettings; $("menuSettings").onclick = openSettings; $("settingsClose").onclick = () => { $("settingsPanel").classList.add("hidden"); syncCommandMedallion(); };
const shopMotion = $("shopMotion");
shopMotion.value = ["on", "off"].includes(localStorage.shopMotion) ? localStorage.shopMotion : "system";
shopMotion.onchange = () => { localStorage.shopMotion = shopMotion.value; };
const benchMotion = $("benchMotion");
benchMotion.value = benchMotionPreference.enabled ? "on" : "off";
benchMotion.onchange = () => { benchMotionPreference.enabled = benchMotion.value === "on"; };
$("quality").onchange = () => { localStorage.quality = $("quality").value; if (!state) location.reload(); else $("msg").textContent = "Graphics change applies when you start the next match."; };
for (const [id, k] of [["volMaster", "master"], ["volMusic", "music"], ["volSfx", "sfx"]]) { $(id).value = Audio2.vol[k]; $(id).oninput = () => { Audio2.vol[k] = +$(id).value; Audio2.save(); Audio2.sfx("click"); }; }
$("fullscreen").onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen());
$("leave").onclick = leave;

function useLocalCosmetics(players, seat) {
  // Older servers do not echo the loadout on the local player's entry.
  const own = players.find((player) => player.seat === seat);
  if (own && !own.cosmetics) own.cosmetics = matchCosmetics;
}

function showCosmeticReward(reward) {
  const panel = $("cosmeticReward");
  panel.hidden = !reward;
  if (!reward) return;
  panel.querySelector("strong").textContent = `+${reward.credits} League Credits`;
  panel.querySelector("small").textContent = reward.unlocked.map(key => {
    const [category, id] = key.split("/");
    return `${cosmeticName(category, id)} unlocked`;
  }).join(" · ");
}

function onMessage(m) {
  if (m.t === "lobby") {
    if (lastMode !== "online") return;
    if ($("lobby").classList.contains("hidden")) show("lobby");
    useLocalCosmetics(m.players, m.you);
    arenaCall.update(m);
  } else if (m.t === "state") {
    if (!$("over").classList.contains("hidden")) return; // the game-over screen stays up; late snapshots must not bring the board back
    if ($("match").classList.contains("hidden")) { show("match"); }
    const now = performance.now();
    const phaseChanged = !state || state.phase !== m.phase;
    if (phaseChanged) {
      phaseAt = now;
      duelBanners.clear();
      if (m.phase === "Combat") $("banner").className = "";
    }
    syncPhaseClock(m, now, phaseChanged);
    useLocalCosmetics(m.players, m.seat);
    scene.benchMotion.observe(state, m, scouting === null);
    if (deploymentFx.observe(state, m, scouting === null) && $("banner").classList.contains("round-intro")) $("banner").className = "";
    state = m;
    scene.setArenaPhase(m.phase);
    if (m.phase === "Preparation") { combat = null; Audio2.music("route101"); } else if (m.phase === "Supply") combat = null;
    setCommanderVisual(m.you.commander);
    refreshHud();
    cardDraw.update(m);
    spotlightVault.update(m);
    teamLens.update(m, cardDraw.active);
    loadoutBench.update(m);
    if (m.phase === "Combat" && combat?.done && scouting === null && !duelCue.hidden) duelBanners.update(duelMatchup(combat.m));
    if (m.phase === "Preparation" && m.round !== lastRound) { lastRound = m.round; banner(`Round ${m.round}`, m.npc ? (m.npc.boss ? `BOSS · ${m.npc.name}` : "Creep encounter") : "Preparation phase", "round-intro"); }
  } else if (m.t === "avatars") {
    avatars = new Map(m.list.map((a) => [a.seat, a]));
  } else if (m.t === "combat") {
    if (m.spectate === undefined) startCombat(m);
    else if (m.spectate === scouting && m.round === state?.round && state.phase === "Combat") spec = makeCombat(m, m.spectate);
    if (state?.phase === "Combat" && m.round === state.round) syncArenaRoute();
  } else if (m.t === "over") {
    useLocalCosmetics(m.standings, m.seat);
    if (m.cosmeticReward) cosmeticWallet.reward(m.cosmeticReward);
    showCosmeticReward(m.cosmeticReward);
    show("over");
    finalsBroadcast.show(m);
    lastRound = -1;
  }
}
function banner(text, sub = "", cls = "") {
  const panel = $("banner"), title = document.createElement("strong");
  panel.className = "";
  title.textContent = text;
  panel.replaceChildren(title);
  if (sub) {
    const subtitle = document.createElement("small");
    subtitle.textContent = sub;
    panel.appendChild(subtitle);
  }
  void panel.offsetWidth;
  panel.className = "show " + cls;
}

// ---------------- actions ----------------
const SFX_ACT = { buy: "shop", sell: "switch", reroll: "click", xp: "exp", equip: "use_item", unequip: "switch", lock: "unlock", ready: "select", move: "click", evolve: "success" };
const send = (action) => (Audio2.sfx(SFX_ACT[action.a] ?? "click", 0.8), 0) || ws && ws.readyState === 1 && ws.send(JSON.stringify({ t: "act", action }));
const sendIfConnected = (action) => {
  if (ws?.readyState !== WebSocket.OPEN) return false;
  send(action);
  return true;
};
const cardDraw = createCardDraw($("cardPanel"), sendIfConnected);
const arenaRoute = createArenaRoute($("roundStrip"), {
  pokemon: (id) => artPath("portraits", id) || artPath("sprites", id) || portraitOf(id),
  name: (id) => defOf(id)?.name || prettyName(id),
});
const spotlightVault = createSpotlightVault($("supplyPanel"), {
  art: artPath,
  unit: defOf,
  avatar: trainerAvatar,
  send: sendIfConnected,
  canFocus: () => $("settingsPanel").classList.contains("hidden"),
});
const teamLens = createTeamLens($("teamLens"), $("teamLensPending"), {
  item: (key) => DATA?.itemBy[key],
  art: artPath,
  pretty: prettyName,
  name: nameOf,
  portrait: (unit) => artPath("portraits", formId(unit)) || artPath("sprites", formId(unit)) || portraitOf(unit.id, unit),
  crest: (type) => typeArt(type),
  synergy: (type) => DATA.synergies?.[type] ?? { thresholds: thOf(type), team: false },
  description: (type) => DATA.rules.traitDescriptions[type],
  send: sendIfConnected,
  canFocus: () => $("settingsPanel").classList.contains("hidden") && !cardDraw.active,
  fallbackFocus: () => $("ready").disabled ? $("settings") : $("ready"),
  notify(text) { $("msg").textContent = text; },
  onVisibility(open) {
    if (open) {
      drag = hoverTip = null;
      unitInspector.hideTip();
    }
    syncCommandMedallion();
  },
});
let cardsOpen = false;
const commandMedallion = createCommandMedallion($("commandMedallion"), $("commandTarget"), {
  definition: (id) => DATA.rules.commanders.find((trainer) => trainer.id === id),
  board: { cols: COLS, rows: ROWS },
  avatar: trainerAvatar,
  unitName: nameOf,
  send: sendIfConnected,
  mark: (marks) => scene?.setMarks(marks),
  inspect() {
    cardsOpen = false;
    renderCardStack();
  },
  startTargeting() {
    drag = null;
    closeInspector();
  },
});

function syncCommandMedallion() {
  const snapshot = $("match").classList.contains("hidden") ? null : state;
  const picking = snapshot?.phase === "Preparation" && (snapshot.you.card || teamLens.active);
  commandMedallion.update(snapshot, scouting !== null || snapshot?.phase === "Supply" || Boolean(picking) ||
    !$("settingsPanel").classList.contains("hidden"));
}

const loadoutBench = createLoadoutBench($("bagPanel"), {
  item: (key) => DATA?.itemBy[key],
  def: defOf,
  name: nameOf,
  pokemon: (u) => artPath("sprites", formId(u)) || portraitOf(u.id, u),
  isLocal: () => scouting === null && !cardDraw.active && !document.body.classList.contains("modalpick") && $("settingsPanel").classList.contains("hidden"),
  send: sendIfConnected,
  close() {
    const tool = document.querySelector('[data-tool="equipment"]');
    if (tool.classList.contains("on")) tool.click();
    tool.focus();
  },
});
$("reroll").onclick = () => { const r = $("reroll"); r.classList.remove("spin"); void r.offsetWidth; r.classList.add("spin"); send({ a: "reroll" }); };
$("xp").onclick = () => send({ a: "xp" });
$("lock").onclick = () => send({ a: "lock" });
function readyReward(you) {
  if (you.picks?.length) return "equipment";
  if (you.bless && you.units.some((unit) => !unit.blessing)) return "blessing";
  return null;
}
function requestReady() {
  if (state?.phase !== "Preparation" || state.you.eliminated || state.you.ready || cardDraw.active || teamLens.active) return;
  const reward = readyReward(state.you);
  if (reward) {
    teamLens.open(reward);
    return;
  }
  send({ a: "ready" });
}
$("ready").onclick = requestReady;
$("ready").addEventListener("keydown", (e) => {
  if (e.repeat && (e.key === "Enter" || e.key === " ")) e.preventDefault();
});
addEventListener("keydown", (e) => {
  if (e.defaultPrevented || $("match").classList.contains("hidden") || cardDraw.active || teamLens.active || state?.phase === "Supply" ||
      e.target.closest?.("#teamLens, #teamLensPending") || e.target.tagName === "INPUT" ||
      !$("settingsPanel").classList.contains("hidden")) return;
  if (e.key === "Escape" && arenaRoute.dismiss(true)) { e.preventDefault(); return; }
  if (e.target.closest?.("#roundStrip")) return;
  if (scouting !== null) {
    if (e.key === "Escape") setScouting(null, true);
    return;
  }
  if (e.key === "Escape" && commandMedallion.escape()) { e.preventDefault(); return; }
  if (commandMedallion.aiming || e.target.closest?.("#commandMedallion, #commandTarget")) return;
  if (e.key === "r" || e.key === "R") send({ a: "reroll" }); // D is for walking (WASD)
  if (e.key === "f" || e.key === "F") send({ a: "xp" });
  if (e.key === "l" || e.key === "L") send({ a: "lock" });
  if (e.key === "Enter" && !e.repeat && !e.target.closest?.("button, select, #inspector, #dmgPanel")) requestReady();
  if (e.key === "Escape" && e.target.closest?.("#inspector")) { closeInspector(); return; }
  if (e.key === "Escape" && synOpen) {
    const detail = $("synDetail");
    if (detail.offsetWidth && getComputedStyle(detail).visibility === "visible") {
      closeSynDetail(true);
      return;
    }
  }
  if (e.key === "Escape" && !$("bagPanel").classList.contains("hidden")) {
    const tool = document.querySelector('[data-tool="equipment"]');
    tool.click();
    tool.focus();
    return;
  }
  if (e.key === "Escape") closeInspector();
});

// ---------------- HUD ----------------
const UI = "art/ui/";
const COIN = `<img src="${UI}icons/gold.png" alt="">`;
const TIER_NAME = ["Common", "Uncommon", "Rare", "Epic", "Legendary"];
const crestPath = (k) => artPath("ui/synergies", k.toLowerCase());
const typeArt = (type) => crestPath(type) || artPath("types", type);
const emb = (f) => {
  const icon = typeArt(f);
  if (icon) return `<i class="emb ti" style="background-image:url(${icon})" title="${f}" aria-hidden="true"></i>`;
  const c = DATA.rules.factionColors[f] || [150, 150, 150];
  return `<i class="emb tb" style="--tc:rgb(${c[0]},${c[1]},${c[2]})" title="${f}" aria-hidden="true">${f.slice(0, 2)}</i>`;
};
const ROLE_LABEL = { Fighter: "Striker" }, roleName = (r) => ROLE_LABEL[r] || r;
const unitInspector = createUnitInspector($("inspector"), $("tip"), {
  name: (u) => u.formArt ? prettyName(u.formArt) : nameOf(u),
  portrait: (u) => portraitOf(u.id, u),
  typeArt,
  typeColor: factionColor,
  role: roleName,
  abilityArt: (u, type) => {
    const id = [formId(u), u.id].find((key) => DATA.abilityIcons?.includes(key));
    return id ? UI + "abilities/" + id + ".png" : typeArt(type);
  },
  item: (key) => DATA.itemBy[key],
  close: closeInspector,
  send: sendIfConnected,
});
const ric = (r) => `<i class="ric" style="background-image:url(${crestPath(r) || UI + "roles/" + r.toLowerCase() + ".png"})" title="${roleName(r)}" aria-hidden="true"></i>`;
const shopShowcase = createShopShowcase({
  grid: $("shop"), effects: $("shopEffects"), count: $("shopBenchCount"), receipt: $("shopReceipt"),
  sendBuy(slot) {
    if (ws?.readyState !== WebSocket.OPEN) return false;
    send({ a: "buy", slot });
    return true;
  },
  getDef: defOf, unitName: nameOf, portrait: (id, unit) => portraitOf(id, unit),
  crest: emb, roleCrest: ric, roleName, color: factionColor, coin: COIN,
  benchSize: () => DATA.rules.benchSize || 10,
  project: (cell, lift) => scene?.cellScreen(cell, lift),
  isLocalBoard: () => scouting === null && !cardDraw.active,
  motionEnabled: () => shopMotion.value === "on" || (shopMotion.value === "system" && !reduceHudMotion.matches),
  onHover(id) {
    if (id) hoverTip = { id, shop: true };
    else if (hoverTip?.shop) hoverTip = null;
  },
  onUpgrade: () => Audio2.sfx("success", .72),
  onUnaffordable() {
    const chip = $("goldChip");
    chip.classList.add("nogold");
    setTimeout(() => chip.classList.remove("nogold"), 320);
  }
});
function trainerAvatar(commander) {
  const id = commander?.toLowerCase();
  const url = id && artPath("trainers", `${id}_head`);
  return url ? `url(${encodeURI(url)})` : "none";
}
const rivalRail = createRivalRail($("standings2"), $("scoutBar"), $("scoutAnnouncement"), {
  avatar: trainerAvatar,
  scout: setScouting,
});
const aceSpotlight = createAceSpotlight($("dmgPanel"), {
  nameOf: (unit) => unit.formArt ? prettyName(unit.formArt) : nameOf(unit),
  portraitOf: (unit) => (unit.formArt && artPath("portraits", unit.formArt)) || portraitOf(unit.id, unit),
  close() {
    const tool = document.querySelector('[data-tool="damage"]');
    if (tool.classList.contains("on")) tool.click();
    tool.focus();
  },
});
function traitInfo(counts) {
  const rows = [];
  for (const [k, n] of Object.entries(counts)) {
    const th = thOf(k); const tier = th.filter((t) => n >= t).length;
    rows.push({ k, n, th, tier, active: tier > 0, next: th.find((t) => n < t) });
  }
  return rows.sort((a, b) => b.tier - a.tier || b.n - a.n);
}
function renderMatchProgress() {
  const { phase, round, you } = state;
  const waiting = phase === "Combat" && !you.eliminated && scouting === null &&
    combat?.done && combat.m.round === round;
  const status = $("combatWait");
  const message = waiting ? "Waiting for other battles" : "";
  if (status.textContent !== message) status.textContent = message;

  const ready = $("ready");
  const reward = phase === "Preparation" ? readyReward(you) : null;
  ready.disabled = phase !== "Preparation" || you.eliminated || you.ready;
  ready.firstElementChild.textContent = you.eliminated ? "Eliminated"
    : phase === "Combat" ? (waiting ? "Battle ended" : "In battle")
    : phase === "Supply" ? "Drafting"
    : you.ready ? "Waiting…"
    : reward === "equipment" ? "Choose reward"
    : reward === "blessing" ? "Choose blessing" : "Ready";
  ready.classList.toggle("sel", !!you.ready);
}
function refreshHud() {
  if (!state) return;
  const y = state.you, live = state.phase !== "Finished" && !y.eliminated;
  const match = $("match");
  const phase = state.phase.toLowerCase();
  if (match.dataset.phase !== phase) {
    match.dataset.phase = phase;
    fitShopAboveBench();
  }
  $("round").textContent = `Round ${state.round}` + (state.npc ? (state.npc.boss ? " · Boss" : " · Wild") : "");
  $("phase").textContent = state.phase;
  $("level").textContent = y.level; $("fielded").textContent = `${y.units.filter((u) => u.col !== null).length}/${y.level}`;
  $("xpbar").style.width = y.level >= DATA.rules.maxLevel ? "100%" : `${(y.xp / Math.max(1, y.xpNeed)) * 100}%`;
  if (previousGold !== null && previousGold !== y.gold) { const g = $("goldChip"); g.classList.remove("pop"); void g.offsetWidth; g.classList.add("pop"); }
  previousGold = y.gold; $("gold").textContent = y.gold;
  $("rerollCost").textContent = y.rerollCost; $("reroll").disabled = !live || y.shopLocked;
  $("xp").disabled = !live || y.level >= DATA.rules.maxLevel;
  $("lock").querySelector("span").innerHTML = y.shopLocked ? "&#128274;" : "&#128275;"; $("lock").classList.toggle("sel", y.shopLocked);
  $("lock").setAttribute("aria-pressed", String(y.shopLocked));
  $("lock").classList.toggle("goldr", y.shopLocked); $("lock").classList.toggle("dark", !y.shopLocked);
  shopShowcase.update(state);
  renderSynergyGrid(y.traits || {});
  syncScoutView();
  renderMatchProgress();
  syncArenaRoute();
  syncCommandMedallion();
  { const c = $("xpCost"); if (c) { c.textContent = DATA.rules.xpBuyGold ?? 1; $("xp").title = `Buy ${DATA.rules.xpBuyAmount ?? 1} XP (F)`; } }
  renderInspector();
  if (synOpen) renderSynDetail();
  $("msg").textContent = state.message || (y.eliminated ? "You were eliminated — waiting for the match to end." : "");
}
function syncArenaRoute() {
  const opponent = scouting === null && state.players.find((player) => player.seat === state.opponent)?.name;
  const replay = viewCombat()?.m;
  arenaRoute.update(state, DATA.rules, {
    preparationOpponent: opponent,
    combatOpponent: (replay?.round === state.round && replay.vs) || opponent,
  });
}
function closeInspector() {
  selUid = null;
  hoverTip = null;
  unitInspector.hideTip();
  renderInspector();
}

function renderInspector() {
  const phase = state?.phase, you = state?.you;
  const unit = selUid !== null && you?.units.find((u) => u.uid === selUid);
  if (!unit || scouting !== null || (phase !== "Preparation" && (phase !== "Combat" || unit.col !== null))) {
    unitInspector.show(null);
    return;
  }
  const def = defOf(unit.id);
  const stones = Object.entries(def?.stoneEvolutions ?? {}).filter(([key]) => you.items.includes(key)).map(([key, target]) => [key, prettyName(target)]);
  unitInspector.show(unit, def, {
    editable: phase === "Preparation" && !you.eliminated,
    canSell: !you.eliminated,
    sellValue: def ? def.tier * 3 ** (unit.stars - 1) : 0,
    stones,
  });
  if (!def) return;
  const box = $("inspector"), visual = scene?.units.get("u" + unit.uid);
  const pos = scene && unit.col !== null ? scene.cellScreen({ col: unit.col, row: unit.row }) : visual ? scene.screenOf(visual.worldPos(0.8)) : null;
  const rail = $("standings2");
  const railWidth = rail.classList.contains("hidden") ? 0 : rail.offsetWidth + 8;
  const leftThreshold = railWidth ? (78 + box.offsetWidth + 8) * stageScale : innerWidth - (box.offsetWidth + 68) * stageScale;
  const dockLeft = pos && pos.x > leftThreshold && $("bagPanel").classList.contains("hidden");
  box.classList.toggle("dockL", Boolean(dockLeft));
  if (dockLeft) {
    const sidePanel = railWidth ? null : !$("synergies").classList.contains("off") ? $("synergies") : !$("dmgPanel").classList.contains("hidden") ? $("dmgPanel") : null;
    box.style.setProperty("--dossier-dock", (sidePanel ? sidePanel.offsetLeft + sidePanel.offsetWidth + 12 : 78) + "px");
  }
}

// ---------------- combat replay ----------------
function makeCombat(m, spectate) {
  const units = {};
  for (const u of m.start) units[u.uid] = { ...u, formArt: null, maxHp: u.hp, alive: true, tc: u.col, tr: u.row, mana: u.mana ?? 0, maxMana: u.maxMana ?? 0, statuses: new Map() };
  const c = { m, units, idx: 0, t0: performance.now() - (m.elapsed || 0) * 1000, done: false, openerShown: false, stats: {}, spectate, weather: null };
  if (spectate !== undefined && m.elapsed > 1) stepCombat(performance.now(), c, true); // late joiner: catch up silently
  return c;
}
// the battle on screen: mine, or (while scouting) the scouted player's live battle
function viewCombat() { if (!state || state.phase !== "Combat") return null; return scouting === null ? combat : (spec && spec.spectate === scouting ? spec : null); }
function startCombat(m) {
  Audio2.music(m.npc ? (/Mewtwo|Rayquaza/.test(m.vs || "") ? "vs_rayquaza" : "vs_wild") : "vs_trainer");
  combat = makeCombat(m); lastCombat = combat;
  selUid = null; renderInspector(); phaseAt = performance.now();
}
function duelMatchup(m) {
  const own = m.duel?.[m.you], other = m.duel?.[1 - m.you];
  const opponent = state.players.find((p) => p.seat === (other?.seat ?? state.opponent));
  const left = {
    name: own?.name || state.you.name || "You",
    portrait: trainerAvatar(own?.commander ?? state.you.commander),
    hp: Math.max(0, state.you.hp ?? own?.hp), loss: own?.loss,
  };
  if (m.npc) {
    const enemy = m.start.find((u) => u.side !== m.you && u.boss) || m.start.find((u) => u.side !== m.you);
    return [left, {
      name: m.vs || "Wild Pokémon",
      portrait: enemy ? `url("${portraitOf(enemy.id, enemy)}")` : "none",
      label: state.npc?.boss || enemy?.boss ? "Boss encounter" : "Wild encounter",
    }];
  }
  return [left, {
    name: m.vs || other?.name || opponent?.name || "Rival",
    portrait: trainerAvatar(other?.commander ?? opponent?.commander),
    hp: opponent?.hp ?? other?.hp, loss: other?.loss,
    label: other?.ghost ? "Ghost team" : "",
  }];
}
function stepCombat(now, c, silent) {
  if (silent) { const sv = [scene.fxEvent, Audio2.sfx, Audio2.cry, Audio2.music]; scene.fxEvent = () => {}; Audio2.sfx = () => {}; Audio2.cry = () => {}; Audio2.music = () => {}; try { return stepCombat2(now, c, true); } finally { [scene.fxEvent, Audio2.sfx, Audio2.cry, Audio2.music] = sv; } }
  return stepCombat2(now, c, false);
}
function stepCombat2(now, c, silent) {
  const t = (now - c.t0) / 1000 - COMBAT_LEAD_IN;
  while (c.idx < c.m.events.length && c.m.events[c.idx].t <= t) {
    const e = c.m.events[c.idx++], u = c.units[e.u], tg = e.tg && c.units[e.tg], K = (id) => "c" + id;
    if (e.k === "move") { u.tc = e.col; u.tr = e.row; }
    else if (e.k === "atk") { if (u) Audio2.sfx("click", 0.25, 120); scene.fxEvent("atk", K(e.u), K(e.tg)); }
    else if (e.k === "dmg") {
      const S = (id) => (c.stats[id] ||= { dealt: 0, taken: 0, heal: 0 });
      S(e.u).dealt += e.v; S(e.tg).taken += e.v;
      Audio2.sfx(e.crit ? "super_effective" : "effective", e.crit ? 0.8 : 0.45, 90);
      tg.hp = Math.max(0, tg.hp - e.v);
      const legacyCast = !e.damageKind && e.name === "magic" && u?.lastCast && e.t - u.lastCast.t < 2;
      scene.fxEvent("dmg", K(e.u), K(e.tg), { v: e.v, crit: e.crit, kind: e.damageKind ?? (legacyCast ? "ability" : "basic"), ability: e.ability ?? (legacyCast ? u.lastCast.name : undefined) });
    }
    else if (e.k === "mana") u.mana = e.v;
    else if (e.k === "heal") { (c.stats[e.u] ||= { dealt: 0, taken: 0, heal: 0 }).heal += e.v; Audio2.sfx("eb_heal", 0.5, 200); tg.hp = Math.min(tg.maxHp, tg.hp + e.v); scene.fxEvent("heal", K(e.u), K(e.tg), { v: e.v }); }
    else if (e.k === "shield") scene.fxEvent("shield", K(e.u), K(e.tg));
    else if (e.k === "die") { Audio2.sfx("faint", 0.7, 100); u.alive = false; u.statuses.clear(); scene.fxEvent("die", K(e.u)); }
    else if (e.k === "cast") { if (u) { u.lastCast = e; Audio2.cry(cryOf(u), 0.7); } scene.fxEvent("cast", K(e.u), e.tg ? K(e.tg) : undefined, { name: e.name }); }
    else if (e.k === "form") { if (e.name === "mega") { Audio2.sfx("mega_flash", 1); setTimeout(() => Audio2.sfx("mega_refresh", 0.9), 350); Audio2.cry(cryOf(u), 1); } else if (e.x === 1) { Audio2.sfx("mega_harden", 1); Audio2.cry(cryOf(u), 1); } u.formArt = e.art || null; if (e.v) { if (e.v > u.maxHp) u.hp += e.v - u.maxHp; u.maxHp = e.v; u.hp = Math.min(u.hp, u.maxHp); } scene.fxEvent(e.name === "mega" ? "mega" : e.name === "gmax" ? "gmax" : "buff", K(e.u), undefined, { name: "control", on: e.x === 1 }); }
    else if (e.k === "status" && u?.alive) {
      if (e.on) {
        const stacks = e.v || 1, previous = u.statuses.get(e.name);
        u.statuses.set(e.name, { stacks, time: e.t });
        Audio2.sfx({ burn: "eb_burn", poison: "eb_poison", paralysis: "eb_paralysis", freeze: "eb_frozen", sleep: "eb_sleep", confusion: "eb_confused", slow: "eb_stat_down", flinch: "bang" }[e.name] ?? "eb_stat_down", 0.6, 150);
        if (!previous || stacks !== previous.stacks || e.t - previous.time >= .6) scene.fxEvent("status", K(e.u), undefined, { name: e.name });
      } else u.statuses.delete(e.name);
    }
    else if (e.k === "weather") {
      c.weather = e.name;
      if (!silent) scene.setWeatherFx(c.weather);
    }
    else if (e.k === "buff") scene.fxEvent("buff", K(e.u), undefined, { name: e.name });
  }
  if (!c.done && t > c.m.duration + 0.5) {
    c.done = true;
    c.weather = null;
    if (silent) return;
    scene.setWeatherFx(c.weather);
    if (c.spectate !== undefined) return;
    renderMatchProgress();
    const won = c.m.winner === c.m.you, drew = c.m.winner === -1;
    Audio2.music(won ? "victory_trainer" : "too_bad");
    duelBanners.show(drew ? "draw" : won ? "win" : "loss", c.m.round, duelMatchup(c.m), 2300);
    if (!won && !drew && !reduceHudMotion.matches) scene.shake(0.3);
  }
}

// ---------------- scene sync + frame loop ----------------
const MENU_SHOW = [["charmander", 2, 3], ["squirtle", 3, 3], ["pikachu", 4, 3], ["eevee", 3, 2], ["gastly", 4, 2]];
function shopUnitVisual(entry, unit, now) {
  const effect = entry.cell && shopShowcase.presentation(unit.uid, now, entry.cell);
  if (effect) {
    entry.shopArrival = effect.hide;
    entry.noEvo = entry.noPop = entry.noUpgradeFx = true;
    entry.spawnFx = false;
  }
  return entry;
}

function buildList(now, cv) {
  const inMatch = state && !$("match").classList.contains("hidden");
  if (!inMatch) {
    if (!DATA) return [];
    return MENU_SHOW.map(([id, col, row]) => { const d = defOf(id); return { key: "m" + id, id, def: d, fcolor: fRGB(d.faction), stars: 1 + (col % 3), cell: { col, row }, hp: 1 }; });
  }
  const list = [], fresh = now - phaseAt < 450;
  if (cv) {
    const c0 = cv, flip = cv.m.you === 1;
    for (const u of Object.values(cv.units)) {
      const d = defOf(u.id);
      list.push({ key: "c" + u.uid, id: u.id, art: u.formArt || formId(u), def: u.npc ? { ...d, npc: true, boss: !!u.boss } : d, fcolor: fRGB(d.faction), stars: u.stars, items: itemList(u.items), cell: { col: u.tc, row: u.tr }, flip, mine: u.side === c0.m.you, hp: u.hp / u.maxHp, mana: u.maxMana ? u.mana / u.maxMana : 0, showMana: u.maxMana > 0, noPop: true, noEvo: true, statuses: u.statuses, fainted: !u.alive });
    }
    if (cv.spectate === undefined) {
      const bench = state.you.units.filter((u) => u.col === null);
      bench.forEach((u, i) => {
        const d = defOf(u.id);
        const entry = { key: "u" + u.uid, id: u.id, art: formId(u), def: d, fcolor: fRGB(d.faction), stars: u.stars, items: itemList(u.items), hp: 1, mine: true, selected: u.uid === selUid, spawnFx: false, noPop: true, cell: { bench: i } };
        list.push(shopUnitVisual(entry, u, now));
      });
    }
    return list;
  }
  if (scouting !== null) { // view-only scouting of another player's board
    const o = state.players.find((q) => q.seat === scouting), ob = o && o.board ? o.board : [], benchO = ob.filter((u) => u.col === null);
    return ob.map((u) => ({ key: "u" + u.uid, id: u.id, art: formId(u), def: defOf(u.id), fcolor: fRGB(defOf(u.id).faction), stars: u.stars, items: itemList(u.items), hp: 1, mine: false, spawnFx: false, noPop: true, cell: u.col !== null ? { col: u.col, row: u.row } : { bench: benchO.indexOf(u) } }));
  }
  const y = state.you, bench = y.units.filter((u) => u.col === null);
  if (state.phase === "Preparation" && state.opponent != null) { // next opponent's backrow (bench) along the far edge
    const o = state.players.find((q) => q.seat === state.opponent && !q.eliminated), ob = o && o.board ? o.board.filter((u) => u.col === null) : [];
    ob.forEach((u, i) => { const d = defOf(u.id); if (!d) return;
      list.push({ key: "o" + u.uid + "_" + o.seat, id: u.id, art: formId(u), def: d, fcolor: fRGB(d.faction), stars: u.stars, items: itemList(u.items), hp: 1, mine: false, spawnFx: false, noPop: true, opponentReserve: true, world: scene.opponentBenchPosition(i) }); });
  }
  for (const u of y.units) {
    const d = defOf(u.id), isDrag = drag && drag.moved && drag.uid === u.uid;
    const e = { key: "u" + u.uid, id: u.id, art: formId(u), def: d, fcolor: fRGB(d.faction), stars: u.stars, items: itemList(u.items), hp: 1, mine: true, selected: u.uid === selUid, spawnFx: !fresh, noPop: fresh };
    if (isDrag) { const p = scene.groundPoint(ptr.x, ptr.y, 0.9); if (p) { e.world = { x: p.x, z: p.z, y: 0.9 }; e.instant = true; } else e.cell = { col: u.col ?? 0, row: u.row ?? 0 }; }
    else e.cell = u.col !== null ? { col: u.col, row: u.row } : { bench: bench.indexOf(u) };
    shopUnitVisual(e, u, now);
    if (isDrag) deploymentFx.cancel(u.uid);
    const arrival = !isDrag && deploymentFx.presentation(u.uid, scene, now);
    if (arrival) {
      e.instant = true;
      e.shopArrival = e.spawnFx = false;
      e.noPop = true;
      e.deploymentPose = arrival;
    }
    list.push(e);
  }
  return list;
}
const typing = (e) => /^(INPUT|TEXTAREA|SELECT)$/.test((e.target && e.target.tagName) || "");
const KEYMAP = { ArrowLeft: "l", a: "l", A: "l", ArrowRight: "r", d: "r", D: "r", ArrowUp: "u", w: "u", W: "u", ArrowDown: "d", s: "d", S: "d" };
addEventListener("keydown", (e) => {
  if (typing(e) || !state || state.phase === "Supply" || cardDraw.active || teamLens.active ||
      e.target.closest?.("#teamLens, #teamLensPending, #roundStrip") || $("match").classList.contains("hidden")) return;
  if (commandMedallion.aiming || e.target.closest?.("#commandMedallion, #commandTarget")) return;
  const k = KEYMAP[e.key];
  if (k) { walkKeys[k] = 1; e.preventDefault(); }
  if (e.key === " " || e.code === "Space") {
    if (e.target.closest?.('#shop button, #standings2 button, #scoutBar button, #scoutPanel summary, #inspector, #dmgPanel, #synergies button, #synDetail button, #emoteMenu button, [data-tool="synergies"], [data-tool="damage"], [data-tool="emotes"]')) return;
    walkKeys.jump = true;
    e.preventDefault();
  }
});
addEventListener("keyup", (e) => { const k = KEYMAP[e.key]; if (k) walkKeys[k] = 0; if (e.key === " " || e.code === "Space") walkKeys.jump = false; });
addEventListener("blur", () => { walkKeys = { l: 0, r: 0, u: 0, d: 0, jump: false }; });
// viewed island: my own, or the opponent being scouted; trainers standing there are drawn (visitors included)
function updateWalkers(now) {
  const mySeat = state.seat, viewed = scouting !== null ? scouting : mySeat;
  if (viewed !== lastViewed) { // entering / leaving another island moves my trainer there (and back home on return)
    if (lastViewed === null || lastViewed === mySeat) homePose = scene.localPose() || homePose;
    if (viewed === mySeat) { if (homePose) scene.teleportLocal(homePose.x, homePose.z, homePose.yaw); } else scene.teleportLocal(-9.2, 7.7 - 0.0, 1.25);
    lastViewed = viewed;
  }
  let ix = (walkKeys.r - walkKeys.l) + joy.ix, iz = (walkKeys.d - walkKeys.u) + joy.iz; const l = Math.hypot(ix, iz); if (l > 1) { ix /= l; iz /= l; }
  scene.setInput(ix, iz, walkKeys.jump || joy.jump);
  const list = [];
  for (const q of state.players) {
    if (q.seat === mySeat || q.eliminated) continue; const a = avatars.get(q.seat);
    if (a ? a.island === viewed : q.seat === viewed) list.push({ key: "p" + q.seat, cmd: (q.commander || "Blue").toLowerCase(), x: a ? a.x : -9.2, y: a ? a.y : 0.95, z: a ? a.z : 7.7, yaw: a ? a.yaw : 1.25, mv: a ? a.mv : 0 });
  }
  { const opp = state.opponent != null && viewed === mySeat && state.phase === "Preparation" ? state.players.find((q) => q.seat === state.opponent && !q.eliminated) : null; // next opponent stands on their podium across the board
    scene.showOppPodium(!!opp);
    if (opp) list.push({ key: "opp" + opp.seat, cmd: (opp.commander || "Blue").toLowerCase(), x: 9.2, y: 0.95, z: -7.7, yaw: 1.25 + Math.PI, mv: 0 }); }
  scene.setRemote(list);
  const lp = scene.localPose();
  if (lp && now - lastAvatarSent > 100 && ws && ws.readyState === 1) { lastAvatarSent = now; ws.send(JSON.stringify({ t: "avatar", island: viewed, x: lp.x, y: lp.y, z: lp.z, yaw: lp.yaw, mv: lp.mv })); }
}
let homePose = null;
const halo = $("timerWrap"), timer = $("timer"), timerPrevious = $("timerPrevious");
const reduceHudMotion = matchMedia("(prefers-reduced-motion: reduce)");
let previousClock = null, digitAnimations = [];

function syncPhaseClock(message, now, phaseChanged) {
  if (message.phase !== "Preparation" && message.phase !== "Supply") {
    timerBase = null;
    return;
  }
  const serverClock = message.phaseClock;
  const key = `${message.phase}/${message.round}/${message.supply?.turn ?? ""}/${serverClock?.endsAt ?? ""}`;
  if (!phaseChanged && timerBase?.key === key) return;
  // Keep the same monotonic deadline when a shop action sends another snapshot.
  const remaining = serverClock?.remaining ?? message.timeLeft;
  timerBase = {
    key, remaining, at: now,
    duration: Math.max(.001, serverClock?.duration ?? remaining),
    rate: serverClock?.rate ?? 1,
  };
}

function renderPhaseClock(now) {
  const replay = state.phase === "Combat" ? viewCombat() : null;
  const supplyDone = state.phase === "Supply" && state.supply?.turn === null;
  const source = supplyDone ? null : timerBase || replay;
  let left = 0, duration = 1, display = "…";
  if (supplyDone) {
    display = "✓";
  } else if (timerBase) {
    duration = timerBase.duration;
    left = Math.max(0, timerBase.remaining - (now - timerBase.at) * timerBase.rate / 1000);
    display = String(Math.ceil(left));
  } else if (replay) {
    duration = Math.max(1, replay.m.duration + COMBAT_LEAD_IN);
    left = Math.max(0, duration - (now - replay.t0) / 1000);
    display = replay.done ? "✓" : String(Math.ceil(left));
  }
  halo.style.setProperty("--halo-progress", String(Math.min(1, left / duration)));
  const warning = source && !replay?.done ? Math.min(1, Math.max(0, (5 - left) / 1.4)) : 0;
  const tint = `${warning * 100}%`;
  if (halo.style.getPropertyValue("--halo-warning") !== tint) halo.style.setProperty("--halo-warning", tint);

  const old = timer.textContent;
  const sameClock = source === previousClock;
  previousClock = source;
  if (sameClock && old === display) return;
  for (const animation of digitAnimations) animation.cancel();
  digitAnimations = [];
  timer.textContent = display;
  if (sameClock && !reduceHudMotion.matches && /^\d+$/.test(old) && /^\d+$/.test(display)) {
    timerPrevious.textContent = old;
    const timing = { duration: 185, easing: "ease-in-out" };
    digitAnimations = [
      timer.animate([{ opacity: 0 }, { opacity: 1 }], timing),
      timerPrevious.animate([{ opacity: 1, visibility: "visible" }, { opacity: 0, visibility: "visible" }], timing),
    ];
  }
}
function loop(now) {
  requestAnimationFrame(loop);
  if (!scene || !$("over").classList.contains("hidden")) return;
  const inMatch = state && !$("match").classList.contains("hidden");
  if (inMatch && state.players) updateWalkers(now);
  const cv = inMatch ? viewCombat() : null;
  if (scene.setCombatView(cv)) {
    duelBanners.clear();
    scene.setWeatherFx(cv?.weather);
    if (cv) scene.sync(buildList(now, cv));
    if (cv && cv === combat && !cv.openerShown) {
      cv.openerShown = true;
      const remaining = COMBAT_LEAD_IN * 1000 - (now - cv.t0);
      if (remaining > 180) duelBanners.show("start", cv.m.round, duelMatchup(cv.m), remaining);
    }
  }
  if (inMatch && state.phase === "Combat") { if (combat && combat !== cv) stepCombat(now, combat, true); if (spec && spec !== cv) stepCombat(now, spec, true); if (cv) stepCombat(now, cv, false); }
  scene.sync(buildList(now, cv));
  const dragging = drag && drag.moved;
  const placing = !dragging && inMatch && state.phase === "Preparation" && selUid != null && document.elementFromPoint(ptr.x, ptr.y) === view; // click-to-place preview
  const hc = dragging ? drag.hoverCell : placing ? scene.pickCell(ptr.x, ptr.y, false) : null, hb = dragging ? drag.hoverBench : placing ? scene.pickBench(ptr.x, ptr.y) : null;
  scene.setGrid({
    mode: cv ? "combat" : dragging || placing ? "drag" : inMatch ? "prep" : "combat",
    hoverCell: hc, hoverBench: hb,
    shop: inMatch && scouting === null && !cardDraw.active ? shopShowcase.marks : null,
    commander: commandMedallion.grid,
  });
  scene.frame(Boolean(inMatch));
  if (inMatch && scouting === null) deploymentFx.draw(scene, now);
  if (inMatch) trainerEmotes.update();
  if (inMatch) { renderDmg(); renderCardStack(); }
  if (inMatch) {
    renderPhaseClock(now);
    $("sellZone").classList.toggle("hidden", !dragging);
  }
  updateTip(now);
}

// ---------------- pointer interaction ----------------
const view = $("view");
const uidOfVisual = (v) => (v && v.key.startsWith("u") ? Number(v.key.slice(1)) : null);
view.addEventListener("pointerdown", (e) => {
  ptr = { x: e.clientX, y: e.clientY };
  if (e.button !== 0 || !state || state.you.eliminated || scouting !== null) return;
  hoverTip = null;
  if (commandMedallion.aiming) {
    const tile = commandMedallion.mode === "tile";
    commandMedallion.pick(tile ? scene.pickCell(e.clientX, e.clientY, false) : null,
      tile ? null : uidOfVisual(scene.pickUnit(e.clientX, e.clientY)));
    return;
  }
  const uid = uidOfVisual(scene.pickUnit(e.clientX, e.clientY));
  if (state.phase !== "Preparation") { // mid-battle: only bench Pokémon can be picked up (to sell them)
    const bu = uid != null && state.you.units.find((x) => x.uid === uid && x.col === null);
    if (bu) drag = { uid, sx: e.clientX, sy: e.clientY, moved: false };
    return;
  }
  if (uid != null && loadoutBench.equipFromBoard(uid)) return;
  if (uid != null && selUid != null && uid !== selUid) { // click-to-place: a selected fighter swaps with the fighter you click on the board
    const other = state.you.units.find((x) => x.uid === uid);
    if (other && other.col !== null) { send({ a: "move", uid: selUid, col: other.col, row: other.row }); selUid = null; renderInspector(); return; }
  }
  if (uid != null) drag = { uid, sx: e.clientX, sy: e.clientY, moved: false };
  else if (selUid != null && placeSelected(e.clientX, e.clientY)) return;
  else { selUid = null; renderInspector(); }
});
// click-to-place: select a fighter (click it), then click a free hex or the bench instead of dragging
function placeSelected(cx, cy) {
  const cell = scene.pickCell(cx, cy, false);
  if (cell && cell.row < 4) { send({ a: "move", uid: selUid, col: cell.col, row: cell.row }); selUid = null; renderInspector(); return true; }
  if (scene.pickBench(cx, cy) !== null) { send({ a: "move", uid: selUid, col: null, row: null }); selUid = null; renderInspector(); return true; }
  return false;
}
addEventListener("pointermove", (e) => {
  ptr = { x: e.clientX, y: e.clientY };
  if (drag) {
    if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 7) { drag.moved = true; selUid = null; renderInspector(); }
    if (drag.moved) { drag.hoverCell = scene.pickCell(e.clientX, e.clientY, false); const hb = scene.pickBench(e.clientX, e.clientY); drag.hoverBench = hb; }
    return;
  }
  if (!state) return;
  if (e.target === view && e.pointerType !== "touch") {
    const visual = scene.pickUnit(e.clientX, e.clientY);
    hoverTip = visual?.id ? { key: visual.key } : null;
  }
});
view.addEventListener("pointerleave", () => { if (hoverTip?.key) hoverTip = null; });
addEventListener("pointerup", (e) => {
  if (!drag) return;
  const d = drag; drag = null;
  if (!d.moved) { selUid = selUid === d.uid ? null : d.uid; renderInspector(); return; }
  const overSell = document.elementFromPoint(e.clientX, e.clientY)?.closest?.("#sellZone");
  if (overSell) return send({ a: "sell", uid: d.uid });
  if (state.phase !== "Preparation") return;
  const cell = scene.pickCell(e.clientX, e.clientY, false);
  if (cell && cell.row < 4) return send({ a: "move", uid: d.uid, col: cell.col, row: cell.row });
  if (scene.pickBench(e.clientX, e.clientY) !== null) return send({ a: "move", uid: d.uid, col: null, row: null });
});
view.addEventListener("contextmenu", (e) => {
  e.preventDefault();
  if (!state || state.phase !== "Preparation" || scouting !== null || commandMedallion.aiming) return;
  const uid = uidOfVisual(scene.pickUnit(e.clientX, e.clientY)); const u = uid != null && state.you.units.find((x) => x.uid === uid);
  if (u && u.items.length) send({ a: "unequip", uid, index: u.items.length - 1 });
});
function hoverUnit(key) {
  const visual = scene.units.get(key);
  if (!visual?.root.visible || visual.dead) return null;
  if (key.startsWith("c")) return viewCombat()?.units[Number(key.slice(1))];
  if (key.startsWith("o")) {
    const [uid, seat] = key.slice(1).split("_").map(Number);
    return state.players.find((p) => p.seat === seat)?.board?.find((unit) => unit.uid === uid);
  }
  const units = scouting === null ? state.you.units : state.players.find((p) => p.seat === scouting)?.board;
  return units?.find((unit) => unit.uid === Number(key.slice(1)));
}

function updateTip(now) {
  if (!hoverTip || !state || drag || commandMedallion.aiming || $("match").classList.contains("hidden") || !$("settingsPanel").classList.contains("hidden") ||
      cardDraw.active || state.phase === "Supply" || document.body.classList.contains("modalpick")) {
    unitInspector.hideTip();
    return;
  }
  if (hoverTip.key && state.phase === "Combat" && now >= nextCombatHover) {
    nextCombatHover = now + 90;
    const visual = scene.pickUnit(ptr.x, ptr.y);
    if (!visual?.id) {
      hoverTip = null;
      unitInspector.hideTip();
      return;
    }
    hoverTip.key = visual.key;
  }
  const unit = hoverTip.shop ? { id: hoverTip.id, stars: 1 } : hoverUnit(hoverTip.key);
  const battle = hoverTip.key?.startsWith("c");
  unitInspector.hover(unit, unit && defOf(unit.id), battle, ptr, stageScale);
}

Object.defineProperty(window, "__scene", { get: () => scene });
{ let camT = 0; const camCycle = () => { if (!scene) return; const n = scene.cycleCam(); if (!n) return; const el = $("camName"); el.textContent = "Camera: " + n; el.classList.add("on"); clearTimeout(camT); camT = setTimeout(() => el.classList.remove("on"), 1400); };
  $("camBtn").addEventListener("click", camCycle);
  addEventListener("keydown", (e) => { if ((e.key === "c" || e.key === "C") && !e.ctrlKey && !e.metaKey && !typing(e) && state && !$("match").classList.contains("hidden")) camCycle(); }); }
window.__ui = { send: (a) => send(a), info: () => ({ calls: scene.renderer.info.render.calls, tris: scene.renderer.info.render.triangles, geos: scene.renderer.info.memory.geometries, tex: scene.renderer.info.memory.textures }), banner, ids: () => DATA.roster.map((u) => u.id), refresh: () => refreshHud(), at: (uid) => { const v = scene.units.get("u" + uid); return v && scene.screenOf(v.worldPos(0.8)); }, cell: (c, lift) => scene.cellScreen(c, lift), get state() { return state; }, get combat() { return combat; } };
cosmeticWallet.refresh();
loadData().then(fit).catch((e) => { console.error(e); $("menuMsg").textContent = "Cannot reach the game server."; });
fit();


// ---------------- left panels: damage meter and bag (heroes + their items) ----------------
const portraitOf = (id, u) => { const d = defOf(id) || {}; return artPath("portraits", u ? formId(u) : id) || artPath("portraits", id) || portrait(id, d, fRGB(d.faction)); };
let synOpen = null, synGridSignature = "";
const synergyTile = (k) => $("synergies").querySelector(`button[data-trait="${CSS.escape(k)}"]`);
function renderSynergyGrid(counts) {
  const signature = JSON.stringify(counts);
  if (synGridSignature === signature) return;
  const previouslyFocused = document.activeElement.closest(".synergy-tile")?.dataset.trait;
  const previousTiers = new Map([...$("synergies").querySelectorAll(".synergy-tile")].map((el) => [el.dataset.trait, Number(el.dataset.tier)]));
  let active = 0, visible = 0;
  for (const [id, keys, icon] of [["facGrid", DATA.rules.factions, emb], ["roleGrid", ROLES, ric]]) {
    const entries = keys.filter((k) => counts[k] > 0).map((k) => {
      const n = counts[k], thresholds = thOf(k);
      return { k, n, thresholds, tier: thresholds.filter((t) => n >= t).length };
    }).sort((a, b) => b.tier - a.tier || b.n - a.n);
    const grid = $(id);
    grid.replaceChildren();
    grid.parentElement.hidden = entries.length === 0;
    visible += entries.length;
    for (const { k, n, thresholds, tier } of entries) {
      const next = thresholds[tier];
      const el = document.createElement("button");
      el.type = "button";
      el.className = "synergy-tile";
      el.dataset.trait = k;
      el.dataset.tier = tier;
      el.classList.toggle("active", tier > 0);
      el.classList.toggle("flash", synGridSignature !== "" && tier > (previousTiers.get(k) || 0));
      el.setAttribute("aria-controls", "synDetail");
      el.setAttribute("aria-expanded", String(synOpen === k));
      el.setAttribute("aria-label", `${roleName(k)}, ${n} deployed${tier ? `, tier ${tier} active` : ""}, ${next ? `next tier at ${next}` : "maximum tier"}`);
      el.innerHTML = `${icon(k)}<span class="synergy-copy"><span class="synergy-name">${roleName(k)}</span>
        <span class="synergy-progress"><span>${n}/${next ?? thresholds.at(-1)}</span>
        <span class="synergy-pips">${thresholds.map((t) => `<i class="${n >= t ? "on" : ""}"></i>`).join("")}</span></span></span>`;
      el.onclick = () => showSynDetail(k);
      grid.appendChild(el);
      active += Number(tier > 0);
    }
  }
  synGridSignature = signature;
  $("synActive").textContent = `${active} active`;
  $("synEmpty").classList.toggle("hidden", visible > 0);
  if (synOpen && !counts[synOpen]) closeSynDetail($("synDetail").contains(document.activeElement));
  if (previouslyFocused) (synergyTile(previouslyFocused) || document.querySelector('[data-tool="synergies"]')).focus({ preventScroll: true });
}
function closeSynDetail(restoreFocus = false) {
  const tile = synOpen && synergyTile(synOpen);
  tile?.setAttribute("aria-expanded", "false");
  synOpen = null;
  $("synDetail").classList.add("hidden");
  if (restoreFocus) (tile || document.querySelector('[data-tool="synergies"]')).focus({ preventScroll: true });
}
function showSynDetail(k) {
  if (synOpen === k) {
    closeSynDetail();
    return;
  }
  closeSynDetail();
  synOpen = k;
  synergyTile(k)?.setAttribute("aria-expanded", "true");
  renderSynDetail();
}
function renderSynDetail() {
  const el = $("synDetail"), k = synOpen;
  if (!k || !state) return;
  const y = state.you, n = y.traits[k] || 0, th = thOf(k), isRole = ROLES.includes(k);
  const tier = th.filter((t) => n >= t).length;
  const owned = new Set(y.units.map((u) => (defOf(u.id)?.evolutionLine || [u.id])[0]));
  el.classList.remove("hidden");
  const signature = [k, n, ...Array.from(owned).sort()].join("|");
  if (el._sig === signature) return;
  el._sig = signature;
  const wasFocused = el.contains(document.activeElement);
  const members = DATA.roster.filter((d) => isRole ? d.role === k : (d.types || [d.faction]).includes(k)).sort((a, b) => a.tier - b.tier);
  const description = DATA.rules.traitDescriptions[k] || "";
  const { scope, bonuses } = describeSynergyTiers(description);
  const hasTierDescriptions = !isRole && th.every((t) => bonuses.has(t));
  el.innerHTML = `<header class="hd">${isRole ? ric(k) : emb(k)}<div><h3 id="synDetailTitle">${roleName(k)}</h3>
    <p>${tier ? `Tier ${tier} active` : "Inactive"} · ${n} deployed</p></div><button type="button" aria-label="Close synergy details">×</button></header>
    <p class="ds"></p>`
    + `<ul class="th">${th.map((t) => `<li class="${n >= t ? "on" : ""}"><b>${t}</b><span></span></li>`).join("")}</ul>`
    + (members.length ? '<p class="synergy-members-label">Pokémon</p>' : "")
    + `<div class="mem">${members.map((d) => `<div class="${owned.has((d.evolutionLine || [d.id])[0]) ? "own" : ""}" title="${d.name}" style="background-image:url(${artPath("portraits", d.id) || portrait(d.id, d, fRGB(d.faction))})"><b>${d.tier}</b></div>`).join("")}</div>`;
  const summary = el.querySelector(".ds");
  summary.textContent = hasTierDescriptions ? scope : description;
  summary.hidden = !summary.textContent;
  el.querySelectorAll(".th li").forEach((row, i) => {
    const t = th[i];
    row.querySelector("span").textContent = hasTierDescriptions ? bonuses.get(t) : n >= t ? "Active" : `${n}/${t} deployed`;
  });
  const close = el.querySelector("button");
  close.onclick = () => closeSynDetail(true);
  if (wasFocused) close.focus({ preventScroll: true });
}
function renderCardStack() {
  const st = $("cardStack"), det = $("cardDetails"), taken = state ? state.you.cardsTaken || [] : [];
  const sig = JSON.stringify([taken.map((c) => c.id), cardsOpen, state && state.phase]); if (st._sig === sig) return; st._sig = sig;
  const slots = (DATA.rules.gogoRounds || [2, 9, 15]).map((_, i) => taken[i]);
  st.innerHTML = slots.map((c, i) => `<i class="gc ${c ? c.rarity : ""}" style="--i:${i}">${c ? "" : "?"}</i>`).join("");
  det.classList.toggle("hidden", !cardsOpen);
  if (cardsOpen) det.innerHTML = `<div class="ttl">Details</div>` + (taken.length ? taken.map((c) => `<div class="it"><div class="gi ${c.rarity}">${c.icon ? `<img src="${c.icon}" alt="">` : ""}</div><div><b>${c.name}</b><span>${c.text}</span></div></div>`).join("") : `<div class="none">No Pokémon Cards selected yet.<br>You choose one at I-2, II-3 and III-3.</div>`);
}
function scoutTarget(seat) {
  if (seat === null || !state || (state.phase !== "Preparation" && state.phase !== "Combat")) return null;
  return state.players.find((player) => player.seat === seat && player.seat !== state.seat && !player.eliminated);
}

function setScouting(seat, restoreFocus = false) {
  if (seat === scouting || (seat !== null && (!scoutTarget(seat) || cardDraw.active ||
      !$("settingsPanel").classList.contains("hidden") || document.body.classList.contains("modalpick")))) return;
  const previousSeat = scouting;
  scouting = seat;
  deploymentFx.clear();
  scene?.benchMotion.clear();
  selUid = hoverTip = drag = null;
  unitInspector.hideTip();
  refreshHud();
  if (restoreFocus && !rivalRail.focus(previousSeat)) document.querySelector('[data-tool="statistics"]').focus();
}

function syncScoutView() {
  const target = scoutTarget(scouting);
  if (!target) scouting = null;
  if (target && state.phase === "Combat") {
    const key = state.round + ":" + target.seat;
    if (watchKey !== key && ws?.readyState === WebSocket.OPEN) {
      spec = null;
      watchKey = key;
      ws.send(JSON.stringify({ t: "watch", seat: target.seat }));
    }
  } else {
    watchKey = "";
    spec = null;
  }
  document.body.classList.toggle("scouting", Boolean(target));
  rivalRail.render(state, scouting, DATA.rules.startHealth || 100);
  renderScoutTeam(target);
}

function renderScoutTeam(player) {
  const panel = $("scoutPanel");
  panel.classList.toggle("hidden", !player);
  if (!player) {
    if (panel._sig) panel.querySelector("details").open = false;
    panel._sig = "";
    return;
  }
  const signature = JSON.stringify([player.seat, player.name, player.board, player.traits]);
  if (panel._sig === signature) return;
  panel._sig = signature;
  $("scoutTeamTitle").textContent = player.name + "’s team";
  const deployed = player.board.filter((unit) => unit.col !== null);
  const bench = player.board.filter((unit) => unit.col === null);
  const units = (group) => group.length ? group.map((unit) => {
    const def = defOf(unit.id);
    const types = (def.types || [def.faction]).join(" / ");
    const items = unit.items.map((key) => {
      const item = DATA.itemBy[key];
      return item?.icon ? `<img src="${item.icon}" title="${item.id}: ${item.text}" alt="">` : "";
    }).join("");
    return `<div class="so"><i style="background-image:url(${portraitOf(unit.id, unit)})"></i><div><b>${nameOf(unit)} <em>${"★".repeat(unit.stars)}</em></b><span>${types} · ${roleName(def.role)}${unit.blessing ? " · ✦" + unit.blessing : ""}</span></div><div class="it">${items}</div></div>`;
  }).join("") : '<div class="none">None</div>';
  const symbols = traitInfo(player.traits || {}).filter(({ n }) => n > 0).map(({ k, n, th, active }) =>
    `<div class="sy${active ? " on" : ""}" title="${k} ${n}/${th.join("/")}">${ROLES.includes(k) ? ric(k) : emb(k)}<b>${n}</b></div>`).join("");
  panel.querySelector(".rival-scout-team").innerHTML = `<div class="sys">${symbols || '<span class="none">No synergies</span>'}</div><h3>Deployed (${deployed.length})</h3>${units(deployed)}<h3>Bench (${bench.length})</h3>${units(bench)}`;
}
function renderDmg() {
  if ($("dmgPanel").classList.contains("hidden") || scouting !== null) return;
  const battle = combat || lastCombat;
  aceSpotlight.update(battle, state?.phase === "Combat" && Boolean(battle && !battle.done));
}
// ---- left toolbar ----
{ const tool = (n) => document.querySelector(`[data-tool="${n}"]`), toggle = (n, el, off) => { const on = tool(n).classList.toggle("on"); el.classList.toggle(off, !on); };
  const TABS = { synergies: ["synergies", "off"], damage: ["dmgPanel", "hidden"], equipment: ["bagPanel", "hidden"] }; // one left panel at a time
  const openTab = (n) => {
    for (const [k, [id, cls]] of Object.entries(TABS)) {
      const on = k === n && !tool(k).classList.contains("on");
      tool(k).classList.toggle("on", on);
      $(id).classList.toggle(cls, !on);
      if (k === "synergies") {
        $(id).inert = !on;
        tool(k).setAttribute("aria-expanded", String(on));
        if (!on) closeSynDetail();
      }
    }
    tool("damage").setAttribute("aria-expanded", String(tool("damage").classList.contains("on")));
    if (n === "damage") renderDmg();
    const equipmentOpen = tool("equipment").classList.contains("on");
    tool("equipment").setAttribute("aria-expanded", String(equipmentOpen));
    loadoutBench.setOpen(equipmentOpen, selUid);
    if (selUid !== null) {
      const leftDossier = $("inspector").classList.contains("dockL") && !$("standings2").classList.contains("hidden");
      if (leftDossier && n !== "equipment" && tool(n).classList.contains("on")) closeInspector();
      else renderInspector();
    }
  };
  $("cardStack").onclick = () => { cardsOpen = !cardsOpen; commandMedallion.close(); renderCardStack(); };
  tool("synergies").onclick = () => openTab("synergies"); tool("damage").onclick = () => openTab("damage"); tool("equipment").onclick = () => openTab("equipment");
  tool("statistics").onclick = () => {
    toggle("statistics", $("standings2"), "hidden");
    tool("statistics").setAttribute("aria-expanded", String(!$("standings2").classList.contains("hidden")));
    if (selUid !== null) renderInspector();
  };
}

// on-screen joystick + jump button for walking the trainer
{ const base = $("joy"), knob = $("joyKnob"); let id = null;
  const upd = (e) => { const r = base.getBoundingClientRect(), R = r.width / 2, cx = r.left + R, cy = r.top + R; let dx = e.clientX - cx, dy = e.clientY - cy; const d = Math.hypot(dx, dy), m = Math.min(1, d / R); if (d > 0) { dx = dx / d * m; dy = dy / d * m; } joy.ix = dx; joy.iz = dy; knob.style.transform = `translate(${dx * R * 0.55}px,${dy * R * 0.55}px)`; };
  base.addEventListener("pointerdown", (e) => { id = e.pointerId; base.setPointerCapture(id); upd(e); e.preventDefault(); });
  base.addEventListener("pointermove", (e) => { if (e.pointerId === id) upd(e); });
  const end = (e) => { if (e.pointerId !== id) return; id = null; joy.ix = joy.iz = 0; knob.style.transform = ""; };
  base.addEventListener("pointerup", end); base.addEventListener("pointercancel", end);
  const jb = $("jumpBtn"); jb.addEventListener("pointerdown", (e) => { joy.jump = true; e.preventDefault(); }); const jend = () => { joy.jump = false; }; jb.addEventListener("pointerup", jend); jb.addEventListener("pointerleave", jend); jb.addEventListener("pointercancel", jend); }
