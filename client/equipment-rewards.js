function image(node, source) {
  node.hidden = !source;
  if (!source) node.removeAttribute("src");
  else if (node.getAttribute("src") !== source) node.src = source;
}


export function createEquipmentRewards(panel, launcher, options) {
  const $ = (selector) => panel.querySelector(selector);
  const title = $("#teamLensTitle"), subtitle = $("[data-lens-subtitle]");
  const close = $("[data-lens-close]"), confirm = $("[data-lens-confirm]"), status = $("[data-lens-status]");
  const pair = $(".lens-pair"), feature = $("[data-lens-feature]"), compare = $("[data-lens-compare]");
  const compareSelect = $("[data-lens-reference]"), itemList = $(".lens-items"), itemTemplate = $(".lens-item-template");

  let state = null, deferred = false, blocked = false, pending = null, returnFocus = null;
  let selected = null, reference = null, itemKey = "", copy = "", isError = false;
  const itemButtons = new Map();
  const offers = () => state?.you.picks ?? [];
  const name = (key) => options.item(key)?.id ?? options.pretty(key);
  const active = () => Boolean(offers().length && !blocked && !deferred);

  function message(text, error = false) {
    copy = text;
    isError = error;
  }

  function updateVisibility() {
    const open = active();
    const wasOpen = !panel.classList.contains("hidden");
    const focused = document.activeElement;
    if (open && !wasOpen) returnFocus = focused;
    panel.classList.toggle("hidden", !open);
    launcher.classList.toggle("hidden", !offers().length || blocked || open);
    launcher.setAttribute("aria-expanded", String(open));
    if (open !== wasOpen) options.onVisibility(open);
    if (!options.canFocus()) return;
    if (open && !wasOpen) title.focus({ preventScroll: true });
    else if (!open && wasOpen && (panel.contains(focused) || focused === document.body)) {
      const fallback = options.fallbackFocus();
      const destination = !launcher.classList.contains("hidden") ? launcher
        : returnFocus?.getClientRects().length && !returnFocus.disabled ? returnFocus : fallback;
      destination?.focus({ preventScroll: true });
    }
  }

  function paintArt(media, key) {
    const def = options.item(key);
    const illustration = options.art("supply", key);
    media.dataset.rarity = def?.rarity || "";
    media.dataset.illustrated = illustration ? "yes" : "no";
    image(media.querySelector(".lens-plate"), illustration);
    image(media.querySelector(".lens-icon"), options.art("items", key) || def?.icon);
  }

  function paintItemDetail(card, key) {
    const def = options.item(key);
    paintArt(card.querySelector(".lens-media"), key);
    card.querySelector("h3").textContent = name(key);
    card.querySelector("[data-lens-effect]").textContent = def?.text || "Effect description unavailable.";
    const kind = card.querySelector("[data-lens-kind]");
    if (kind) kind.textContent = def?.rarity ? def.rarity + " reward" : "Selected reward";
  }

  function renderEquipment() {
    const list = offers();
    const left = state.you.picksLeft;
    subtitle.textContent = left > 1 ? left + " rewards pending · choose one from each set" : "Choose one reward for your item bag";
    const key = JSON.stringify(list);
    if (itemKey !== key) {
      itemKey = key;
      itemButtons.clear();
      itemList.replaceChildren();
      compareSelect.replaceChildren(...list.map((item) => new Option(name(item), item)));
      for (const item of list) {
        const button = itemTemplate.content.firstElementChild.cloneNode(true);
        button.dataset.item = item;
        button.querySelector("strong").textContent = name(item);
        paintArt(button.querySelector(".lens-media"), item);
        button.onclick = () => {
          if (pending || selected === item) return;
          if (reference === item) reference = selected;
          selected = item;
          message("");
          renderEquipment();
        };
        itemButtons.set(item, button);
        itemList.append(button);
      }
    }
    if (!list.includes(selected)) selected = list[0];
    if (!list.includes(reference) || reference === selected) reference = list.find((key) => key !== selected);
    for (const [item, button] of itemButtons) {
      button.disabled = Boolean(pending);
      button.setAttribute("aria-pressed", String(item === selected));
      button.dataset.reference = item === reference ? "yes" : "no";
      button.querySelector("small").textContent = item === reference ? "Comparing" : options.item(item)?.rarity || "";
    }
    compare.hidden = !reference;
    pair.dataset.single = reference ? "no" : "yes";
    paintItemDetail(feature, selected);
    if (reference) {
      for (const option of compareSelect.options) option.disabled = option.value === selected;
      compareSelect.value = reference;
      paintItemDetail(compare, reference);
    }
    compareSelect.disabled = Boolean(pending);
    confirm.setAttribute("aria-disabled", String(Boolean(pending)));
    close.disabled = Boolean(pending);
    status.textContent = copy;
    status.dataset.error = isError ? "yes" : "no";
    confirm.textContent = pending ? "Claiming…" : "Claim " + name(selected);
  }

  function defer() {
    if (!active() || pending) return false;
    deferred = true;
    updateVisibility();
    return true;
  }

  function open() {
    if (!offers().length || blocked) return;
    deferred = false;
    renderEquipment();
    updateVisibility();
  }
  launcher.onclick = () => open();
  close.onclick = defer;
  compareSelect.onchange = () => {
    reference = compareSelect.value;
    renderEquipment();
  };
  panel.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && defer()) event.preventDefault();
    if (event.repeat && (event.key === "Enter" || event.key === " ")) event.preventDefault();
    if (event.key !== "Tab") return;
    const controls = [...panel.querySelectorAll("button:not(:disabled), select:not(:disabled)")].filter((control) => control.getClientRects().length);
    const first = controls[0], last = controls.at(-1);
    if (event.shiftKey ? document.activeElement === first || document.activeElement === title : document.activeElement === last) {
      event.preventDefault();
      (event.shiftKey ? last : first)?.focus({ preventScroll: true });
    }
  });

  confirm.onclick = () => {
    if (!active() || pending) return;
    if (!options.send({ a: "pick", item: selected })) {
      message("The reward could not be sent. Check your connection.", true);
      renderEquipment();
      return;
    }
    pending = { count: state.you.picksLeft, label: name(selected) + " added to your item bag." };
    message("Confirming your choice…");
    renderEquipment();
  };

  function clear() {
    state = pending = selected = reference = null;
    deferred = blocked = false;
    message("");
    updateVisibility();
    returnFocus = null;
  }

  return {
    clear,
    open,
    get active() { return active(); },
    update(next, suspended) {
      state = next?.phase === "Preparation" && !next.you.eliminated ? next : null;
      if (!state) { clear(); return; }
      blocked = suspended;
      let landed = "";
      if (pending && state.you.picksLeft < pending.count) {
        landed = pending.label;
        pending = selected = reference = null;
        message(landed);
      } else if (pending && next.message) {
        message(next.message, true);
        pending = null;
      }
      if (!offers().length) {
        clear();
        if (landed) options.notify(landed);
        return;
      }
      const count = state.you.picksLeft;
      launcher.textContent = count > 1 ? "Rewards (" + count + ")" : "Reward pending";
      renderEquipment();
      updateVisibility();
    },
  };
}
