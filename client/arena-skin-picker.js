import { ARENA_SKINS, DEFAULT_ARENA_SKIN, normalizeArenaSkin } from "./arena-skin-catalog.js";
import { paintArenaAtmosphere } from "./arena-skin-effects.js";

const STORAGE = "arenaSkin";

export function createArenaSkinPicker(dialog, launcher) {
  const get = (selector) => dialog.querySelector(selector);
  const roster = get(".arena-skin-choices");
  const art = get(".arena-skin-art");
  const canvas = get(".arena-skin-motion");
  const ctx = canvas.getContext("2d");
  const stage = get(".arena-skin-stage");
  const play = get("[data-arena-play]");
  const equip = get("[data-arena-equip]");
  const status = get("[role=status]");
  const phases = [...dialog.querySelectorAll("[data-arena-phase]")];
  let equipped = DEFAULT_ARENA_SKIN;
  try { equipped = normalizeArenaSkin(localStorage.getItem(STORAGE)); } catch {}

  let viewed = equipped, phase = "prep", loaded = false, playing = false;
  let request = 0, frame = 0, time = .8, start = 0, lastPaint = -Infinity;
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
    tag.textContent = "Equipped";
    tag.hidden = true;
    label.append(tag);
    button.append(thumb, label);
    button.addEventListener("click", () => { if (viewed !== id) inspect(id); });
    return button;
  });
  roster.append(...choices);

  function paint() {
    paintArenaAtmosphere(ctx, viewed, canvas.width, canvas.height, time, phase === "combat");
  }

  function update() {
    const skin = ARENA_SKINS[viewed], lighting = skin[phase];
    get(".arena-skin-name").textContent = skin.name;
    get("[data-arena-lighting]").textContent = lighting.lighting;
    get("[data-arena-ambient]").textContent = lighting.ambient;
    get("[data-arena-equipped]").textContent = ARENA_SKINS[equipped].name;
    stage.style.setProperty("--arena-brightness", lighting.brightness);
    stage.style.setProperty("--arena-saturation", lighting.saturation);
    art.alt = `${skin.name} in ${phase === "combat" ? "Combat" : "Preparation"}`;
    for (const button of choices) {
      button.setAttribute("aria-pressed", String(button.dataset.arenaChoice === viewed));
      button.querySelector("small").hidden = button.dataset.arenaChoice !== equipped;
    }
    for (const button of phases) button.setAttribute("aria-pressed", String(button.dataset.arenaPhase === phase));
    equip.disabled = !loaded || viewed === equipped;
    equip.textContent = viewed === equipped ? "Equipped" : "Equip arena";
    play.hidden = viewed === DEFAULT_ARENA_SKIN;
    play.disabled = !loaded;
    play.textContent = playing ? "Pause motion" : "Play motion";
    paint();
  }

  function pause() {
    playing = false;
    cancelAnimationFrame(frame);
    frame = 0;
    play.textContent = "Play motion";
  }

  function tick(now) {
    if (!playing || !dialog.open) return;
    time = (now - start) / 1000;
    if (time - lastPaint >= 1 / 36) {
      paint();
      lastPaint = time;
    }
    frame = requestAnimationFrame(tick);
  }

  async function inspect(id) {
    pause();
    viewed = id;
    loaded = false;
    time = .8;
    status.textContent = "";
    art.hidden = true;
    canvas.hidden = true;
    const token = ++request;
    stage.setAttribute("aria-busy", "true");
    art.src = ARENA_SKINS[id].art;
    update();
    try {
      await art.decode();
      if (token !== request || !dialog.open) return;
      loaded = true;
      art.hidden = canvas.hidden = false;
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
    if (playing) { pause(); return; }
    playing = true;
    play.textContent = "Pause motion";
    start = performance.now() - time * 1000;
    lastPaint = -Infinity;
    frame = requestAnimationFrame(tick);
  });
  equip.addEventListener("click", () => {
    if (!loaded) return;
    equipped = viewed;
    let message = `${ARENA_SKINS[equipped].name} equipped for your next match.`;
    try { localStorage.setItem(STORAGE, equipped); }
    catch { message = `${ARENA_SKINS[equipped].name} equipped for this session.`; }
    update();
    status.textContent = message;
  });
  launcher.addEventListener("click", () => {
    if (dialog.open) return;
    phase = "prep";
    dialog.showModal();
    inspect(equipped);
    choices.find((button) => button.dataset.arenaChoice === equipped)?.focus({ preventScroll: true });
  });
  get("[data-arena-close]").addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => {
    if (dialog.open) return;
    request++;
    pause();
  });

  return {
    get equipped() { return equipped; },
    close() { if (dialog.open) dialog.close(); },
  };
}
