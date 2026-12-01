const DISPLAY_MS = 2650;

export const TRAINER_EMOTE_STYLES = {
  classic: ["Classic", "The original trainer reactions."],
  pin: ["League Pins", "Gold-rimmed enamel pins with a glint on arrival."],
  sticker: ["Field Stickers", "Pokémon stickers bounce into view."],
  signal: ["Arena Signals", "A holographic reaction scans into place."],
  pennant: ["Battle Pennants", "A woven league banner unfurls above your trainer."],
  capsule: ["Capsule Pop", "A Poké Ball opens to reveal a Pokémon for each reaction."],
  lantern: ["Wish Lanterns", "A glowing paper lantern floats up and sheds sparks."],
  lettering: ["Impact Lettering", "Bold lettering snaps into view with a burst of speed lines."],
};
const STYLES = TRAINER_EMOTE_STYLES;

const REACTIONS = {
  luck: { label: "Good luck", sticker: "bulbasaur", capsule: "togepi" },
  play: { label: "Nice play", sticker: "pikachu", capsule: "charmander" },
  gg: { label: "GG", sticker: "eevee", capsule: "squirtle" },
  happy: { label: "Happy", emoji: "😀" },
  like: { label: "Thumbs up", emoji: "👍" },
  sad: { label: "Sad", emoji: "😢" },
  fire: { label: "Fire", emoji: "🔥" },
  heart: { label: "Heart", emoji: "❤️" },
};

const reactionsFor = (style) => style === "classic" ? ["happy", "like", "sad", "fire", "heart"] : ["luck", "play", "gg"];
const normalizeStyle = (id) => Object.hasOwn(STYLES, id) ? id : "classic";

function applyArt(image, url) {
  image.hidden = true;
  if (!url) image.removeAttribute("src");
  else if (image.getAttribute("src") !== url) image.src = url;
  else if (image.complete && image.naturalWidth) image.hidden = false;
}

function createEffect(container, announcement, sprite) {
  const effect = document.createElement("div");
  effect.className = "em-fx";
  effect.innerHTML = `<div class="em-beam"></div>
    <div class="em-disc"><span class="em-glyph"></span><img class="em-mascot" alt=""><span class="em-emoji"></span><span class="em-capsule"><i></i><i></i><i></i></span></div>
    <span class="em-caption"></span><div class="em-glints"><i></i><i></i><i></i></div>`;
  container.append(effect);
  const caption = effect.querySelector(".em-caption"), image = effect.querySelector(".em-mascot"), emoji = effect.querySelector(".em-emoji");
  image.onload = () => { image.hidden = false; effect.removeAttribute("data-missing"); };
  image.onerror = () => { image.hidden = true; effect.setAttribute("data-missing", ""); };
  let timer;

  function stop() {
    clearTimeout(timer);
    container.hidden = true;
    effect.classList.remove("em-playing");
    announcement.textContent = "";
  }

  function show(style, id, animated) {
    stop();
    const reaction = REACTIONS[id];
    effect.dataset.emoteStyle = style;
    effect.dataset.emotion = id;
    caption.textContent = reaction.label;
    emoji.textContent = reaction.emoji || "";
    const mascot = reaction[style];
    const url = mascot && sprite(mascot);
    if (url !== image.getAttribute("src")) applyArt(image, url);
    effect.toggleAttribute("data-missing", Boolean(mascot && image.hidden));
    container.hidden = false;
    if (animated) {
      void effect.offsetWidth;
      effect.classList.add("em-playing");
      announcement.textContent = reaction.label;
      timer = setTimeout(stop, DISPLAY_MS);
    }
  }

  return { stop, show, get visible() { return !container.hidden; } };
}

function renderReactions(root, style, sprite, play) {
  root.dataset.emoteStyle = style;
  root.replaceChildren(...reactionsFor(style).map((id) => {
    const reaction = REACTIONS[id];
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.emotion = id;
    const icon = document.createElement("span");
    icon.className = reaction.emoji ? "em-emoji-key" : "em-key-icon";
    icon.setAttribute("aria-hidden", "true");
    if (reaction.emoji) icon.textContent = reaction.emoji;
    else {
      const glyph = document.createElement("span");
      glyph.className = "em-glyph";
      icon.append(glyph);
      const url = style === "sticker" && sprite(reaction.sticker);
      if (url) {
        const image = document.createElement("img");
        image.alt = "";
        image.onload = () => { glyph.hidden = true; image.hidden = false; };
        image.onerror = () => { image.hidden = true; glyph.hidden = false; };
        applyArt(image, url);
        icon.append(image);
      }
    }
    button.append(icon, reaction.label);
    button.addEventListener("click", (event) => play(id, event.detail === 0));
    return button;
  }));
}

export function createTrainerEmotes({ dialog, launcher, menu, trigger, bubble, announcement, sprite, preview, anchor, wallet, openShop }) {
  const get = (selector) => dialog.querySelector(selector);
  const equippedName = get("[data-emote-equipped]"), equip = get("[data-emote-equip]"), status = get("[data-emote-status]");
  const choices = get("[data-emote-choices]"), previewKeys = get("[data-emote-preview]");
  const arenaArt = get("[data-emote-arena]"), trainerArt = get("[data-emote-trainer]"), trainerInitials = get("[data-emote-initials]");
  const demo = createEffect(get(".trainer-emote-demo"), get("[data-emote-preview-announcement]"), sprite);
  const live = createEffect(bubble, announcement, sprite);
  let viewed = "classic";

  arenaArt.onload = () => { arenaArt.hidden = false; };
  trainerArt.onload = () => { trainerArt.hidden = false; trainerInitials.hidden = true; };

  const styleButtons = Object.entries(STYLES).map(([id, [name]]) => {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.emoteChoice = id;
    const swatch = document.createElement("span");
    swatch.className = "trainer-emote-swatch";
    swatch.dataset.emoteSwatch = id;
    swatch.setAttribute("aria-hidden", "true");
    const tag = document.createElement("small");
    button.append(swatch, name, tag);
    button.addEventListener("click", () => inspect(id));
    return button;
  });
  choices.append(...styleButtons);

  function syncPicker() {
    const equipped = wallet.equipped("emote"), owned = wallet.owns("emote", viewed);
    equippedName.textContent = STYLES[equipped][0];
    equip.disabled = viewed === equipped || (owned && (!wallet.data || wallet.busy));
    equip.textContent = viewed === equipped ? "Equipped" : owned ? "Equip style" : "View in shop";
    for (const button of styleButtons) {
      const id = button.dataset.emoteChoice;
      button.setAttribute("aria-pressed", String(id === viewed));
      button.querySelector("small").textContent = id === equipped ? "Equipped" : wallet.owns("emote", id) ? "" : "Locked";
    }
  }

  function inspect(id) {
    viewed = id;
    const [name, description] = STYLES[id];
    get("[data-emote-name]").textContent = name;
    get("[data-emote-summary]").textContent = description;
    status.textContent = "";
    renderReactions(previewKeys, id, sprite, (reaction) => demo.show(id, reaction, true));
    demo.show(id, reactionsFor(id)[0], false);
    syncPicker();
  }

  function open(id = wallet.equipped("emote")) {
    if (dialog.open) return;
    id = normalizeStyle(id);
    const { arena, trainer, name } = preview();
    trainerInitials.textContent = name.slice(0, 2).toUpperCase();
    applyArt(arenaArt, arena);
    applyArt(trainerArt, trainer);
    trainerInitials.hidden = !trainerArt.hidden;
    inspect(id);
    dialog.showModal();
    styleButtons.find((button) => button.dataset.emoteChoice === id).focus({ preventScroll: true });
  }
  launcher.addEventListener("click", () => { open(); wallet.refresh(); });
  wallet.subscribe(() => { if (dialog.open) syncPicker(); });
  get("[data-emote-close]").addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => { if (!dialog.open) demo.stop(); });
  equip.addEventListener("click", async () => {
    const id = viewed;
    if (!wallet.owns("emote", id)) { dialog.close(); openShop("emote", id); return; }
    const result = await wallet.equip({ emote: id });
    if (dialog.open) status.textContent = result ? `${STYLES[id][0]} equipped for your next match.` : wallet.error;
  });

  function setMenu(open, focus) {
    menu.hidden = !open;
    trigger.setAttribute("aria-expanded", String(open));
    trigger.classList.toggle("on", open);
    if (open && focus) menu.querySelector("button")?.focus();
    else if (!open && focus) trigger.focus();
  }

  function placeBubble() {
    const point = anchor();
    if (!point) return false;
    bubble.style.left = `${Math.max(85, Math.min(point.width - 85, point.x))}px`;
    bubble.style.top = `${Math.max(151, Math.min(point.height - 30, point.y))}px`;
    return true;
  }

  function beginMatch() {
    const style = wallet.equipped("emote");
    menu.querySelector("[data-match-emote-style]").textContent = STYLES[style][0];
    renderReactions(menu.querySelector("[data-match-emote-buttons]"), style, sprite, (id, keyboard) => {
      setMenu(false, keyboard);
      if (placeBubble()) live.show(style, id, true);
    });
  }

  trigger.addEventListener("click", (event) => setMenu(menu.hidden, event.detail === 0));
  menu.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    setMenu(false, true);
  });
  document.addEventListener("pointerdown", (event) => {
    if (!menu.hidden && !menu.contains(event.target) && !trigger.contains(event.target)) setMenu(false);
  });

  return {
    open,
    beginMatch,
    update() { if (live.visible && !placeBubble()) live.stop(); },
    clear() { setMenu(false); live.stop(); },
    closePicker() { if (dialog.open) dialog.close(); },
  };
}
