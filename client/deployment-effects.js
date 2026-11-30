import { DEFAULT_DEPLOYMENT, DEPLOYMENT_STYLES, landingPose, normalizeDeployment, paintDeployment } from "./deployment-painter.js";
import { ARENA_SKINS } from "./arena-skin-catalog.js";

const STORAGE = "deploymentEffect";
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const clamp = n => Math.max(0, Math.min(1, n));

function canvasLayer(canvas) {
  const ctx = canvas.getContext("2d");
  return {
    clear() {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    },
    draw(paint) {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      const density = Math.min(2, devicePixelRatio || 1);
      const width = Math.round(w*density), height = Math.round(h*density);
      if (!width || !height) return;
      if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
      this.clear();
      ctx.setTransform(density, 0, 0, density, 0, 0);
      paint(ctx, w, h);
    },
  };
}

export function createDeploymentEffects(canvas, spritePath) {
  const layer = canvasLayer(canvas);
  const events = new Map(), images = new Map();
  let id = DEFAULT_DEPLOYMENT;

  function clear() {
    events.clear();
    if (!canvas.hidden) { layer.clear(); canvas.hidden = true; }
  }

  function spriteFor(unit) {
    const source = spritePath(unit);
    if (!source) return null;
    if (!images.has(source)) {
      const sprite = new Image();
      sprite.src = source;
      images.set(source, sprite);
    }
    return images.get(source);
  }

  const sameCell = (unit, event) => unit?.col === event.cell.col && unit?.row === event.cell.row;
  const progress = (event, now) => clamp((now-event.started)/DEPLOYMENT_STYLES[id].duration);

  return {
    begin(style) { clear(); id = normalizeDeployment(style); },
    clear,
    cancel(uid) { events.delete(uid); },
    observe(previous, next, now, onOwnBoard) {
      if (id === DEFAULT_DEPLOYMENT || reducedMotion.matches || !onOwnBoard ||
          previous?.phase !== "Preparation" || next.phase !== "Preparation" || previous.round !== next.round) {
        clear(); return;
      }
      const before = new Map(previous.you.units.map(unit => [unit.uid, unit]));
      const after = new Map(next.you.units.map(unit => [unit.uid, unit]));
      const bench = previous.you.units.filter(unit => unit.col === null);
      for (const [uid, event] of events) if (!sameCell(after.get(uid), event)) events.delete(uid);
      for (const unit of after.values()) {
        if (unit.col === null || before.get(unit.uid)?.col !== null) continue;
        const slot = bench.findIndex(entry => entry.uid === unit.uid);
        events.set(unit.uid, { started: now, cell: { col: unit.col, row: unit.row }, slot, sprite: id === "prism" ? spriteFor(unit) : null });
      }
    },
    presentation(uid, now) {
      const event = events.get(uid);
      if (!event) return null;
      const t = progress(event, now);
      if (t >= 1) return null;
      const style = DEPLOYMENT_STYLES[id];
      return { hide: t < style.reveal, pose: id === "embers" ? landingPose(t) : null };
    },
    draw(scene, now) {
      if (reducedMotion.matches) { clear(); return; }
      for (const [uid, event] of events) if (progress(event, now) >= 1) events.delete(uid);
      if (!events.size) { if (!canvas.hidden) clear(); return; }
      canvas.hidden = false;
      layer.draw(ctx => {
        for (const event of events.values()) {
          const cell = event.cell, point = scene.cellScreen(cell, .02);
          const neighbor = scene.cellScreen({ ...cell, col: cell.col === 0 ? 1 : cell.col-1 }, .02);
          const origin = scene.cellScreen({ bench: event.slot }, .18);
          const radius = Math.max(12, Math.min(76, Math.abs(point.x-neighbor.x)*.51));
          const spriteHeight = Math.abs(point.y-scene.cellScreen(cell, 1.9).y);
          paintDeployment(ctx, id, progress(event, now), { point, origin, radius, sprite: event.sprite, spriteHeight });
        }
      });
    },
  };
}

const PREVIEW_UNITS = { pikachu: "Pikachu", eevee: "Eevee", scyther: "Scyther" };

export function createDeploymentPicker(dialog, launcher, spritePath) {
  const get = selector => dialog.querySelector(selector);
  const canvas = get("canvas"), layer = canvasLayer(canvas);
  const unit = get("[data-deploy-unit]"), bench = get("[data-deploy-bench-unit]");
  const art = get("[data-deploy-arena]"), preview = get("[data-deploy-play]");
  const equip = get("[data-deploy-equip]"), status = get("[data-deploy-status]");
  const sample = get("[data-deploy-sample]");
  let equipped = DEFAULT_DEPLOYMENT;
  try { equipped = normalizeDeployment(localStorage.getItem(STORAGE)); } catch {}
  let viewed = equipped, frame = 0;

  sample.replaceChildren(...Object.entries(PREVIEW_UNITS).map(([id, name]) => new Option(name, id)));
  const choices = Object.entries(DEPLOYMENT_STYLES).map(([id, style]) => {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.deployChoice = id;
    const swatch = document.createElement("i"), tag = document.createElement("small");
    swatch.setAttribute("aria-hidden", "true");
    tag.textContent = "Equipped";
    button.append(swatch, style.name, tag);
    button.addEventListener("click", () => inspect(id));
    return button;
  });
  get("[data-deploy-choices]").append(...choices);
  unit.onerror = () => { unit.hidden = bench.hidden = true; };
  unit.onload = () => { if (dialog.open && !frame) bench.hidden = false; };

  function stop() {
    cancelAnimationFrame(frame); frame = 0;
    layer.clear(); canvas.style.opacity = "";
    unit.style.transform = "";
    unit.hidden = true;
    bench.hidden = !unit.naturalWidth;
    preview.textContent = "Preview effect";
  }

  function update() {
    const style = DEPLOYMENT_STYLES[viewed];
    get("[data-deploy-name]").textContent = style.name;
    get("[data-deploy-description]").textContent = style.description;
    get("[data-deploy-equipped]").textContent = DEPLOYMENT_STYLES[equipped].name;
    equip.disabled = viewed === equipped;
    equip.textContent = equip.disabled ? "Equipped" : "Equip effect";
    for (const button of choices) {
      button.setAttribute("aria-pressed", String(button.dataset.deployChoice === viewed));
      button.querySelector("small").hidden = button.dataset.deployChoice !== equipped;
    }
  }

  function inspect(id) {
    stop(); viewed = id; status.textContent = ""; update();
  }

  function selectSample() {
    stop();
    const source = spritePath(sample.value);
    if (!source) { unit.removeAttribute("src"); bench.removeAttribute("src"); bench.hidden = true; return; }
    if (unit.getAttribute("src") !== source) {
      bench.hidden = true;
      unit.src = bench.src = source;
    }
  }

  preview.addEventListener("click", () => {
    stop();
    const style = DEPLOYMENT_STYLES[viewed], gentle = reducedMotion.matches;
    const duration = gentle ? 1220 : (style.duration ?? 410)*1.55;
    let start;
    status.textContent = "";
    bench.hidden = true;
    preview.textContent = "Replay effect";
    function draw(now) {
      if (!dialog.open) { stop(); return; }
      start ??= now;
      const t = clamp((now-start)/duration);
      const minimum = style.reveal ?? .18;
      unit.hidden = !unit.naturalWidth || (!gentle && t < minimum);
      if (t === 1) {
        frame = 0;
        canvas.style.opacity = "";
        layer.clear(); unit.style.transform = "";
        return;
      }
      layer.draw((ctx, w, h) => {
        const point = { x: w*.5, y: h*.65 }, origin = { x: w*.5, y: h*.91 };
        const radius = Math.min(w*.079, h*.18, 57);
        const spriteHeight = Math.min(w*.135, h*.23, 80);
        paintDeployment(ctx, viewed, gentle ? style.still : t, { point, origin, radius, sprite: unit, spriteHeight });
        if (gentle) canvas.style.opacity = String(Math.sin(Math.PI*t)**.65);
        else if (viewed === "embers") {
          const pose = landingPose(t);
          unit.style.transform = `translateY(${-pose.height*radius*.86}px) scale(${pose.spread}, ${pose.squash})`;
        }
      });
      frame = requestAnimationFrame(draw);
    }
    frame = requestAnimationFrame(draw);
  });
  sample.addEventListener("change", selectSample);
  launcher.addEventListener("click", () => {
    if (dialog.open) return;
    dialog.showModal(); art.src = ARENA_SKINS.jade.art;
    inspect(equipped); selectSample();
    choices.find(button => button.dataset.deployChoice === equipped)?.focus({ preventScroll: true });
  });
  get("[data-deploy-close]").addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => { if (!dialog.open) stop(); });
  equip.addEventListener("click", () => {
    equipped = viewed;
    let message = `${DEPLOYMENT_STYLES[equipped].name} equipped for your next match.`;
    try { localStorage.setItem(STORAGE, equipped); }
    catch { message = `${DEPLOYMENT_STYLES[equipped].name} equipped for this session.`; }
    update(); status.textContent = message;
    choices.find(button => button.dataset.deployChoice === equipped)?.focus({ preventScroll: true });
  });
  return { get equipped() { return equipped; }, close() { if (dialog.open) dialog.close(); } };
}
