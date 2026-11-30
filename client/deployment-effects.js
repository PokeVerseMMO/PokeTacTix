import { DEFAULT_DEPLOYMENT, DEPLOYMENT_STYLES, deploymentPose, normalizeDeployment, paintDeployment } from "./deployment-painter.js?v=4";
import { ARENA_SKINS } from "./arena-skin-catalog.js";

const STORAGE = "deploymentEffect";
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const clamp = n => Math.max(0, Math.min(1, n));
const spriteCache = new Map();

function trimSprite(image) {
  const source = document.createElement("canvas");
  const width = source.width = image.naturalWidth;
  const height = source.height = image.naturalHeight;
  const ctx = source.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(image, 0, 0);
  let pixels;
  try { pixels = ctx.getImageData(0, 0, width, height).data; } catch { return image; }
  let left = width, right = -1, top = height, bottom = -1;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (pixels[(y*width+x)*4+3] <= 12) continue;
    left = Math.min(left,x); right = Math.max(right,x);
    top = Math.min(top,y); bottom = Math.max(bottom,y);
  }
  if (right < left) return image;
  const cropped = document.createElement("canvas");
  cropped.width = right-left+1; cropped.height = bottom-top+1;
  cropped.getContext("2d").drawImage(source, left, top, cropped.width, cropped.height, 0, 0, cropped.width, cropped.height);
  return cropped;
}

function prepareSprite(url) {
  if (!url) return null;
  if (!spriteCache.has(url)) {
    const image = new Image(), asset = { image: null };
    asset.ready = new Promise(resolve => {
      image.onload = () => { asset.image = trimSprite(image); resolve(asset.image); };
      image.onerror = () => resolve(null);
      image.src = url;
    });
    spriteCache.set(url, asset);
  }
  return spriteCache.get(url);
}

function deploymentProjection(scene, cell) {
  const point = scene.cellScreen(cell, .02);
  const neighbor = scene.cellScreen({ ...cell, col: cell.col === 0 ? 1 : cell.col-1 }, .02);
  const rise = scene.cellScreen(cell, 1.02);
  return { point, radius: Math.max(12, Math.min(76, Math.abs(point.x-neighbor.x)*.55)), pixelsPerLift: Math.max(1, Math.abs(point.y-rise.y)) };
}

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
  const events = new Map();
  let id = DEFAULT_DEPLOYMENT;

  function clear() {
    events.clear();
    if (!canvas.hidden) { layer.clear(); canvas.hidden = true; }
  }

  const sameCell = (unit, event) => unit?.col === event.cell.col && unit?.row === event.cell.row;
  const progress = (event, now) => clamp((now-(event.started ??= now))/DEPLOYMENT_STYLES[id].duration);

  return {
    begin(style) { clear(); id = normalizeDeployment(style); },
    clear,
    cancel(uid) { events.delete(uid); },
    observe(previous, next, onOwnBoard) {
      // Preload held Pokémon so the Prism silhouettes are ready for the first frame of an arrival.
      if (id === "prism" && next.phase === "Preparation" && onOwnBoard && !reducedMotion.matches) {
        for (const unit of next.you.units) if (unit.col === null) prepareSprite(spritePath(unit));
      }
      if (id === DEFAULT_DEPLOYMENT || reducedMotion.matches || !onOwnBoard ||
          previous?.phase !== "Preparation" || next.phase !== "Preparation" || previous.round !== next.round) {
        clear(); return false;
      }
      const before = new Map(previous.you.units.map(unit => [unit.uid, unit]));
      const after = new Map(next.you.units.map(unit => [unit.uid, unit]));
      const bench = previous.you.units.filter(unit => unit.col === null);
      for (const [uid, event] of events) if (!sameCell(after.get(uid), event)) events.delete(uid);
      let deployed = false;
      for (const unit of after.values()) {
        if (unit.col === null || before.get(unit.uid)?.col !== null) continue;
        const slot = bench.findIndex(entry => entry.uid === unit.uid);
        events.set(unit.uid, { cell: { col: unit.col, row: unit.row }, slot, sprite: id === "prism" ? prepareSprite(spritePath(unit)) : null });
        deployed = true;
      }
      return deployed;
    },
    presentation(uid, scene, now) {
      const event = events.get(uid);
      if (!event) return null;
      const t = progress(event, now);
      if (t >= 1) return null;
      const pose = deploymentPose(id, t);
      const { radius, pixelsPerLift } = deploymentProjection(scene, event.cell);
      return { ...pose, height: pose.rise*radius/pixelsPerLift };
    },
    draw(scene, now) {
      if (reducedMotion.matches) { clear(); return; }
      for (const [uid, event] of events) if (progress(event, now) >= 1) events.delete(uid);
      if (!events.size) { if (!canvas.hidden) clear(); return; }
      canvas.hidden = false;
      layer.draw(ctx => {
        for (const [uid, event] of events) {
          const cell = event.cell, { point, radius, pixelsPerLift } = deploymentProjection(scene, cell);
          const origin = scene.cellScreen({ bench: event.slot }, .18);
          const visual = scene.units.get("u"+uid);
          const spriteHeight = Math.max(radius, pixelsPerLift*((visual?.hudRise ?? 2.05)-.15));
          paintDeployment(ctx, id, progress(event, now), { point, origin, radius, sprite: event.sprite?.image, spriteHeight });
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
  let viewed = equipped, frame = 0, replaying = false, sampleImage = null, sampleRequest = 0;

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
    layer.clear();
    unit.style.transform = unit.style.opacity = "";
    unit.hidden = true;
    bench.hidden = !unit.naturalWidth;
    replaying = false;
    preview.textContent = "Play animation";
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

  async function selectSample() {
    stop();
    const request = ++sampleRequest, source = spritePath(sample.value);
    const asset = prepareSprite(source);
    sampleImage = null;
    preview.disabled = true;
    bench.hidden = true;
    const image = await asset?.ready;
    if (request !== sampleRequest || !dialog.open) return;
    sampleImage = image;
    preview.disabled = false;
    if (!sampleImage) { unit.removeAttribute("src"); bench.removeAttribute("src"); return; }
    const visible = sampleImage instanceof HTMLCanvasElement ? sampleImage.toDataURL() : source;
    if (unit.getAttribute("src") === visible) bench.hidden = false;
    else unit.src = bench.src = visible;
  }

  preview.addEventListener("click", () => {
    const replay = replaying;
    stop();
    // The button explicitly requests the animation. The system preference still applies to automatic effects in a match.
    const style = DEPLOYMENT_STYLES[viewed];
    const duration = (style.duration ?? 410)*(replay ? 1.55 : 1);
    let start;
    status.textContent = "";
    bench.hidden = true;
    replaying = true;
    preview.textContent = "Replay animation";
    function draw(now) {
      if (!dialog.open) { stop(); return; }
      start ??= now;
      const t = clamp((now-start)/duration);
      unit.hidden = !unit.naturalWidth;
      if (t === 1) {
        frame = 0;
        layer.clear(); unit.style.transform = unit.style.opacity = "";
        return;
      }
      layer.draw((ctx, w, h) => {
        const point = { x: w*.5, y: h*.65 }, origin = { x: w*.31, y: h*.91 };
        const radius = Math.min(w*.070, h*.19, 41);
        const spriteHeight = Math.min(w*.135, h*.23, 80);
        paintDeployment(ctx, viewed, t, { point, origin, radius, sprite: sampleImage, spriteHeight });
        const pose = deploymentPose(viewed, t);
        unit.style.opacity = String(pose.opacity);
        unit.style.transform = `translateY(${-pose.rise*radius}px) scale(${pose.spread}, ${pose.squash})`;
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
