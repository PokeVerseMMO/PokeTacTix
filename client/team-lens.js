export function describeSynergyTiers(description = "") {
  const [scope, tierRules = ""] = description.split(/:\s*(?=\d+:)/, 2);
  const bonuses = new Map(tierRules.split("|").flatMap((part) => {
    const row = part.trim().match(/^(\d+):\s*(.+)$/);
    return row ? [[Number(row[1]), row[2]]] : [];
  }));
  return { scope, bonuses };
}

function element(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

function image(node, source) {
  node.hidden = !source;
  if (!source) node.removeAttribute("src");
  else if (node.getAttribute("src") !== source) node.src = source;
}

export function createTeamLens(panel, launcher, options) {
  const $ = (selector) => panel.querySelector(selector);
  const title = $("#teamLensTitle"), subtitle = $("[data-lens-subtitle]");
  const tabs = [...panel.querySelectorAll("[data-lens-view]")];
  const close = $("[data-lens-close]"), confirm = $("[data-lens-confirm]");
  const status = $("[data-lens-status]");
  const equipment = $(".lens-equipment"), blessing = $(".lens-blessing");
  const pair = $(".lens-pair"), feature = $("[data-lens-feature]"), compare = $("[data-lens-compare]");
  const compareSelect = $("[data-lens-reference]"), itemList = $(".lens-items");
  const itemTemplate = $(".lens-item-template"), unitTemplate = $(".lens-unit-template"), typeTemplate = $(".lens-type-template");
  const roster = $(".lens-roster"), deployed = $("[data-lens-board]"), bench = $("[data-lens-bench]");
  const target = $(".lens-target"), prediction = $(".lens-prediction"), typeList = $(".lens-types");
  const back = $("[data-lens-back]");
  const result = $(".lens-result");

  let state = null, mode = null, deferred = false, blocked = false, pending = null, returnFocus = null;
  let selected = null, reference = null, uid = null, type = null;
  let itemKey = "", rosterKey = "", typeKey = "";
  let copy = "", isError = false;
  const itemButtons = new Map(), unitButtons = new Map(), typeButtons = new Map();

  const offers = () => state?.you.picks ?? [];
  const crystal = () => state?.you.bless;
  const players = () => state?.you.units ?? [];
  const name = (key) => options.item(key)?.id ?? options.pretty(key);
  const lockedTarget = () => players().find((unit) => unit.uid === crystal()?.uid && !unit.blessing);
  const selectedUnit = () => lockedTarget() || players().find((unit) => unit.uid === uid && !unit.blessing);
  const active = () => Boolean(mode && !blocked && !deferred);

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
    document.body.classList.toggle("modalpick", open);
    launcher.classList.toggle("hidden", !mode || blocked || open);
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

  function chooseMode(next) {
    if (pending || mode === next) return;
    mode = next;
    message("");
    render();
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
          render();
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
    confirm.disabled = false;
    confirm.textContent = pending ? "Claiming…" : "Claim " + name(selected);
  }

  function renderRoster(unit, locked) {
    const units = players().slice().sort((a, b) => b.stars - a.stars || a.uid - b.uid);
    const key = JSON.stringify(units.map((ally) => [ally.uid, ally.id, ally.stars, ally.col, ally.blessing]));
    if (key !== rosterKey) {
      const focus = document.activeElement?.dataset.lensUnit;
      const scroll = roster.scrollTop;
      rosterKey = key;
      unitButtons.clear();
      deployed.replaceChildren();
      bench.replaceChildren();
      for (const ally of units) {
        const button = unitTemplate.content.firstElementChild.cloneNode(true);
        const symbol = ally.blessing ? ally.blessing + " blessing" : "★".repeat(ally.stars);
        button.dataset.lensUnit = ally.uid;
        button.dataset.blessed = ally.blessing ? "yes" : "no";
        image(button.querySelector("img"), options.portrait(ally));
        button.querySelector("strong").textContent = options.name(ally);
        button.querySelector("small").textContent = symbol;
        button.onclick = () => {
          if (lockedTarget() || pending || ally.blessing) return;
          uid = ally.uid;
          message("");
          render();
        };
        unitButtons.set(ally.uid, button);
        (ally.col == null ? bench : deployed).append(button);
      }
      if (!deployed.childElementCount) deployed.append(element("p", "No Pokémon deployed."));
      if (!bench.childElementCount) bench.append(element("p", "Bench is empty."));
      roster.scrollTop = scroll;
      if (focus) unitButtons.get(Number(focus))?.focus({ preventScroll: true });
    }
    for (const ally of units) {
      const button = unitButtons.get(ally.uid);
      button.setAttribute("aria-pressed", String(unit?.uid === ally.uid));
      button.disabled = Boolean(ally.blessing || pending || (locked && unit.uid !== ally.uid));
    }
  }

  function project(unit, synergy) {
    const { thresholds, team } = options.synergy(synergy);
    const before = state.you.traits[synergy] || 0;
    const after = before + Number(unit.col != null);
    const tier = (count) => thresholds.filter((threshold) => count >= threshold).length;
    const currentTier = tier(before), projectedTier = tier(after);
    const goal = thresholds[currentTier] ?? thresholds.at(-1);
    const describe = (count) => goal ? count + "/" + goal : String(count);
    const { bonuses } = describeSynergyTiers(options.description(synergy));
    const value = (level) => level ? bonuses.get(thresholds[level - 1]) || "Tier " + level + " active" : "Inactive";
    const unlocked = projectedTier > currentTier;
    const impact = unit.col == null ? "Counts once deployed" : unlocked ? "Tier " + projectedTier + " unlocked" : "Same tier";
    return {
      before: describe(before), after: describe(after), unlocked, impact,
      beforeEffect: value(currentTier), afterEffect: value(projectedTier),
      scope: team ? "Team-wide bonus" : "Bonus for " + synergy + " synergy members",
    };
  }

  function renderTypes(unit, types) {
    const key = JSON.stringify(types);
    if (typeKey !== key) {
      typeKey = key;
      typeButtons.clear();
      typeList.replaceChildren();
      for (const name of types) {
        const button = typeTemplate.content.firstElementChild.cloneNode(true);
        button.dataset.lensType = name;
        image(button.querySelector("img"), options.crest(name));
        button.querySelector("strong").textContent = name;
        button.onclick = () => {
          if (pending) return;
          type = name;
          message("");
          render();
        };
        typeButtons.set(name, button);
        typeList.append(button);
      }
    }
    if (!types.includes(type)) type = types[0];
    for (const [name, button] of typeButtons) {
      const change = project(unit, name);
      button.setAttribute("aria-pressed", String(type === name));
      button.disabled = Boolean(pending);
      button.querySelector("small").textContent = change.before + " → " + change.after;
    }
    if (!type) return;
    const change = project(unit, type);
    image(result.querySelector("header img"), options.crest(type));
    $("[data-lens-synergy]").textContent = type + " synergy";
    $("[data-lens-impact]").textContent = change.unlocked ? change.impact + " · " + change.scope : change.impact;
    $("[data-lens-before]").textContent = change.before;
    $("[data-lens-after]").textContent = change.after;
    $("[data-lens-before-effect]").textContent = change.beforeEffect;
    $("[data-lens-after-effect]").textContent = change.afterEffect;
    $("[data-lens-after-box]").dataset.gain = change.unlocked ? "yes" : "no";
  }

  function renderBlessing() {
    const locked = Boolean(lockedTarget());
    const unit = selectedUnit();
    renderRoster(unit, locked);
    const types = locked ? crystal().options || [] : [];
    prediction.hidden = !types.length;
    back.hidden = !locked;
    back.setAttribute("aria-disabled", String(Boolean(pending)));
    image(target.querySelector("img"), unit && options.portrait(unit));
    $("[data-lens-target]").textContent = unit ? options.name(unit) : "Choose a Pokémon";
    $("[data-lens-target-info]").textContent = unit
      ? locked ? (unit.col == null ? "On the bench · adds a count when deployed" : "On the board · preview an offered blessing")
        : "Choose this Pokémon to reveal its blessing types."
      : players().some((ally) => !ally.blessing) ? "Select an unblessed Pokémon from your lineup." : "No unblessed Pokémon available.";
    if (types.length) renderTypes(unit, types);
    confirm.disabled = !unit || (locked && !types.includes(type));
    confirm.textContent = pending?.action.a === "bless" ? "Opening crystal…"
      : pending?.action.a === "blesspick" ? "Applying…"
      : !unit ? "Choose a Pokémon" : locked ? "Apply " + type + " blessing" : "Choose " + options.name(unit);
  }

  function render() {
    if (!mode) return;
    const isEquipment = mode === "equipment";
    equipment.hidden = !isEquipment;
    blessing.hidden = isEquipment;
    tabs[0].parentElement.hidden = !offers().length || !crystal();
    for (const tab of tabs) {
      tab.disabled = Boolean(pending);
      tab.setAttribute("aria-pressed", String(tab.dataset.lensView === mode));
    }
    title.textContent = isEquipment ? "Equipment rewards" : "Blessing Crystal";
    const left = isEquipment ? state.you.picksLeft : crystal().left;
    subtitle.textContent = isEquipment
      ? (left > 1 ? `${left} rewards pending · choose one from each set` : "Choose one reward for your item bag")
      : (left > 1 ? `${left} crystals pending · one bonus count each` : "Add one synergy count");
    if (isEquipment) renderEquipment();
    else renderBlessing();
    confirm.setAttribute("aria-disabled", String(confirm.disabled || Boolean(pending)));
    status.textContent = copy;
    status.dataset.error = isError ? "yes" : "no";
    close.disabled = Boolean(pending);
  }

  function defer() {
    if (!active() || pending) return false;
    deferred = true;
    updateVisibility();
    return true;
  }

  function open(view = mode) {
    if (!mode || blocked) return;
    deferred = false;
    if (mode === view) render();
    else chooseMode(view);
    updateVisibility();
  }
  launcher.onclick = () => open();
  close.onclick = defer;
  for (const tab of tabs) tab.onclick = () => chooseMode(tab.dataset.lensView);
  compareSelect.onchange = () => {
    reference = compareSelect.value;
    render();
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
  function request(action, label = "", previousUid = null) {
    if (!options.send(action)) {
      message("The reward could not be sent. Check your connection.", true);
      render();
      return;
    }
    pending = { action, count: action.a === "pick" ? state.you.picksLeft : crystal().left, label, previousUid };
    message(action.a === "blessback" ? "Returning to your lineup…" : "Confirming your choice…");
    render();
  }

  back.onclick = () => {
    const unit = lockedTarget();
    if (active() && !pending && unit) request({ a: "blessback" }, "", unit.uid);
  };
  confirm.onclick = () => {
    if (!active() || pending || confirm.disabled) return;
    const unit = selectedUnit();
    const action = mode === "equipment" ? { a: "pick", item: selected }
      : lockedTarget() ? { a: "blesspick", type } : { a: "bless", uid: unit.uid };
    const label = action.a === "pick" ? name(selected) + " added to your item bag."
      : action.a === "blesspick" ? type + " blessing applied to " + options.name(unit) + "." : "";
    request(action, label);
  };

  function clear() {
    state = mode = pending = selected = reference = uid = type = null;
    deferred = blocked = false;
    message("");
    updateVisibility();
    returnFocus = null;
  }

  return {
    clear,
    open,
    get active() { return active(); },
    update(next, suspended = false) {
      state = next?.phase === "Preparation" && !next.you.eliminated ? next : null;
      blocked = suspended;
      if (!state) { clear(); return; }
      let landed = "", focusUnit = null;
      if (pending) {
        const { action, count, label, previousUid } = pending;
        const accepted = action.a === "pick" ? state.you.picksLeft < count
          : action.a === "bless" ? crystal()?.uid === action.uid
          : action.a === "blessback" ? crystal()?.uid === null && crystal().left === count
          : (crystal()?.left ?? 0) < count;
        if (accepted) {
          if (action.a === "pick") selected = reference = null;
          if (action.a === "blesspick" || action.a === "blessback") uid = null;
          if (action.a === "blessback") focusUnit = previousUid;
          if (action.a !== "pick") type = null;
          landed = label;
          message(label);
          pending = null;
        } else if (next.message) {
          message(next.message, true);
          pending = null;
        }
      }
      if (!offers().length && !crystal()) {
        clear();
        if (landed) options.notify(landed);
        return;
      }
      if ((mode === "equipment" && !offers().length) || (mode === "blessing" && !crystal()) || mode === null) {
        mode = offers().length ? "equipment" : "blessing";
      }
      const total = (state.you.picksLeft || 0) + (crystal()?.left || 0);
      launcher.textContent = total > 1 ? `Rewards (${total})` : "Reward pending";
      render();
      updateVisibility();
      if (focusUnit !== null && active() && options.canFocus()) (unitButtons.get(focusUnit) ?? title).focus({ preventScroll: true });
    },
  };
}
