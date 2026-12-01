import { ARENA_SKINS, DEFAULT_ARENA_SKIN, normalizeArenaSkin } from "./arena-skin-catalog.js";
import { BENCH } from "./arena.js";
import { paintArenaAtmosphere } from "./arena-skin-effects.js";
import { arenaBenchBounds } from "./arena-skin-scene.js?v=3";
import { BENCH_LANDING_MS, paintBenchMotion } from "./bench-motion-painter.js?v=2";
import { terraceBenchPreview } from "./verdant-terrace.js?v=2";

export function createArenaSkinPicker(dialog, launcher, wallet, openShop) {
  const get = (selector) => dialog.querySelector(selector);
  const roster = get(".arena-skin-choices");
  const art = get(".arena-skin-art");
  const bench = get(".arena-skin-bench");
  const canvas = get(".arena-skin-motion");
  const ctx = canvas.getContext("2d");
  const benchCanvas = get(".arena-bench-motion");
  const benchCtx = benchCanvas.getContext("2d");
  const benchPlay = get("[data-arena-bench-play]");
  const benchLand = get("[data-arena-bench-land]");
  const stage = get(".arena-skin-stage");
  const play = get("[data-arena-play]");
  const equip = get("[data-arena-equip]");
  const status = get("[role=status]");
  const phases = [...dialog.querySelectorAll("[data-arena-phase]")];
  let viewed = DEFAULT_ARENA_SKIN, phase = "prep", loaded = false, playing = false, benchPlaying = true, benchLayout = null;
  let request = 0, frame = 0, sceneryTime = .8, benchTime = .8, lastPaint = null, landingAt = null;
  const lift = new Float32Array(BENCH);
  const choices = Object.entries(ARENA_SKINS).map(([id, skin]) => {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.arenaChoice = id;
    const thumb = document.createElement("img");
    thumb.src = skin.art;
    thumb.alt = "";
    thumb.loading = "lazy";
    const label = document.createElement("span");
    label.textContent = skin.name;
    const tag = document.createElement("small");
    label.append(tag);
    button.append(thumb, label);
    button.addEventListener("click", () => { if (viewed !== id) inspect(id); });
    return button;
  });
  roster.append(...choices);

  function paintScenery() {
    paintArenaAtmosphere(ctx, viewed, canvas.width, canvas.height, sceneryTime, phase === "combat");
  }

  function paintBench(now = performance.now()) {
    benchCtx.clearRect(0, 0, benchCanvas.width, benchCanvas.height);
    if (!loaded || !benchLayout) return;
    let elapsed = 0;
    if (landingAt !== null) {
      elapsed = Math.max(0, Math.min((now - landingAt) / BENCH_LANDING_MS, 1));
      if (elapsed >= 1) landingAt = null;
    }
    lift[Math.floor(BENCH / 2)] = landingAt === null ? 0 : Math.sin(elapsed * Math.PI);
    const time = benchTime + (!benchPlaying && landingAt !== null ? elapsed * BENCH_LANDING_MS / 1000 : 0);
    paintBenchMotion(benchCtx, viewed, time, benchLayout);
  }

  function update() {
    const equipped = wallet.equipped("arena"), owned = wallet.owns("arena", viewed);
    const skin = ARENA_SKINS[viewed], lighting = skin[phase];
    get(".arena-skin-name").textContent = skin.name;
    get("[data-arena-lighting]").textContent = lighting.lighting;
    get("[data-arena-ambient]").textContent = lighting.ambient;
    get("[data-arena-bench]").textContent = skin.benchName;
    get("[data-arena-equipped]").textContent = ARENA_SKINS[equipped].name;
    stage.style.setProperty("--arena-brightness", lighting.brightness);
    stage.style.setProperty("--arena-saturation", lighting.saturation);
    art.alt = `${skin.name} in ${phase === "combat" ? "Combat" : "Preparation"}`;
    for (const button of choices) {
      button.setAttribute("aria-pressed", String(button.dataset.arenaChoice === viewed));
      const id = button.dataset.arenaChoice;
      button.querySelector("small").textContent = id === equipped ? "Equipped" : wallet.owns("arena", id) ? "" : "Locked";
    }
    for (const button of phases) button.setAttribute("aria-pressed", String(button.dataset.arenaPhase === phase));
    equip.disabled = viewed === equipped || (owned && (!loaded || !wallet.data || wallet.busy));
    equip.textContent = viewed === equipped ? "Equipped" : owned ? "Equip arena" : "View in shop";
    play.disabled = !loaded;
    play.hidden = viewed === DEFAULT_ARENA_SKIN;
    play.textContent = playing ? "Pause scenery" : "Play scenery";
    benchPlay.disabled = benchLand.disabled = !loaded || !benchLayout;
    benchPlay.setAttribute("aria-pressed", String(benchPlaying));
    benchPlay.textContent = benchPlaying ? "Pause bench motion" : "Play bench motion";
    paintScenery();
    paintBench();
    requestFrame();
  }

  function stopFrames() {
    cancelAnimationFrame(frame);
    frame = 0;
    lastPaint = null;
  }

  function requestFrame() {
    const animatingBench = benchLayout && (benchPlaying || landingAt !== null);
    if (frame || !loaded || !dialog.open || (!playing && !animatingBench)) return;
    frame = requestAnimationFrame(tick);
  }

  function tick(now) {
    frame = 0;
    if (!dialog.open || !loaded) return;
    const elapsed = (now - (lastPaint ?? now - 28)) / 1000;
    if (elapsed >= 1 / 36) {
      lastPaint = now;
      if (playing) {
        sceneryTime += elapsed;
        paintScenery();
      }
      if (benchPlaying) benchTime += elapsed;
      if (benchPlaying || landingAt !== null) paintBench(now);
    }
    requestFrame();
    if (!frame) lastPaint = null;
  }

  async function inspect(id) {
    stopFrames();
    playing = false;
    viewed = id;
    loaded = false;
    benchLayout = null;
    sceneryTime = benchTime = .8;
    landingAt = null;
    status.textContent = "";
    art.hidden = bench.hidden = canvas.hidden = benchCanvas.hidden = true;
    const token = ++request;
    stage.setAttribute("aria-busy", "true");
    const skin = ARENA_SKINS[id];
    art.src = skin.art;
    let benchReady = Promise.resolve(false);
    if (skin.benchArt) {
      const { x, y, z, w } = arenaBenchBounds(skin.board);
      Object.assign(bench.style, { left: `${x * 100}%`, top: `${y * 100}%`, width: `${z * 100}%`, height: `${w * 100}%` });
      const spacing = z * canvas.width / BENCH;
      benchLayout = { firstX: x * canvas.width + spacing / 2, y: (y + w * .54) * canvas.height, spacing, count: BENCH, arrivals: lift };
      bench.src = skin.benchArt;
      benchReady = bench.decode().then(() => true, () => false);
    } else {
      bench.removeAttribute("src");
      benchLayout = { ...terraceBenchPreview(canvas.width, canvas.height), count: BENCH, arrivals: lift };
    }
    update();
    try {
      const [, showBench] = await Promise.all([art.decode(), benchReady]);
      if (token !== request || !dialog.open) return;
      loaded = true;
      art.hidden = canvas.hidden = benchCanvas.hidden = false;
      bench.hidden = !showBench;
      if (skin.benchArt && !showBench) benchLayout = null;
    } catch {
      if (token !== request || !dialog.open) return;
      status.textContent = "Arena preview could not be loaded.";
    }
    stage.removeAttribute("aria-busy");
    update();
  }

  for (const button of phases) button.addEventListener("click", () => {
    phase = button.dataset.arenaPhase;
    update();
  });
  play.addEventListener("click", () => {
    playing = !playing;
    update();
  });
  benchPlay.addEventListener("click", () => {
    benchPlaying = !benchPlaying;
    update();
  });
  benchLand.addEventListener("click", () => {
    landingAt = performance.now();
    requestFrame();
  });
  equip.addEventListener("click", async () => {
    const id = viewed;
    if (!wallet.owns("arena", id)) { dialog.close(); openShop("arena", id); return; }
    if (!loaded) return;
    const result = await wallet.equip({ arena: id });
    if (dialog.open) status.textContent = result ? `${ARENA_SKINS[id].name} equipped for your next match.` : wallet.error;
  });
  function open(id = wallet.equipped("arena")) {
    if (dialog.open) return;
    id = normalizeArenaSkin(id);
    phase = "prep";
    benchPlaying = true;
    dialog.showModal();
    inspect(id);
    choices.find((button) => button.dataset.arenaChoice === id)?.focus({ preventScroll: true });
  }
  launcher.addEventListener("click", () => { open(); wallet.refresh(); });
  wallet.subscribe(() => { if (dialog.open) update(); });
  get("[data-arena-close]").addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => {
    if (dialog.open) return;
    request++;
    stopFrames();
  });

  return {
    open,
    get equipped() { return wallet.equipped("arena"); },
    close() { if (dialog.open) dialog.close(); },
  };
}
