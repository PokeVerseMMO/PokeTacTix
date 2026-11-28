import { heldItemIndices } from "./loadout-bench.js";

const STAT_FIELDS = [
  ["Health", "health", "health"],
  ["Attack", "attack", "attack"],
  ["Armor", "armor", "defense"],
  ["Magic resist", "mr", "mr"],
  ["Attack speed", "speed", "attack_speed"],
  ["Range", "range", "range"],
];

function node(tag, text = "") {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
}

function art(src) {
  const img = new Image();
  img.src = src;
  img.alt = "";
  img.draggable = false;
  return img;
}

function starStat(base, stars) {
  return Math.round(base * 1.8 ** (stars - 1));
}

export function createUnitInspector(root, tip, options) {
  const $ = (selector) => root.querySelector(selector);
  const field = (name) => $("[data-dossier-" + name + "]");
  const label = (name, value) => { field(name).textContent = value; };
  const tipField = (name) => tip.querySelector("[data-dossier-tip-" + name + "]");
  const tabs = [...root.querySelectorAll('[role="tab"]')];
  const pages = tabs.map(tab => document.getElementById(tab.getAttribute("aria-controls")));
  const slots = [...root.querySelectorAll("[data-dossier-slot]")];
  const removeButton = $('[data-dossier-action="unequip"]');
  const sellButton = $('[data-dossier-action="sell"]');
  let current, selectedSlot = 0, signature = "", tooltipSignature = "", removeTimer;

  function selectTab(index, focus = false) {
    tabs.forEach((tab, i) => {
      tab.setAttribute("aria-selected", String(i === index));
      tab.tabIndex = i === index ? 0 : -1;
      pages[i].hidden = i !== index;
    });
    if (focus) tabs[index].focus();
  }

  function makeTag(type, small = false) {
    const tag = node("span", type);
    tag.className = small ? "dossier-tip-type" : "dossier-type";
    const src = options.typeArt(type);
    if (src) tag.prepend(art(src));
    return tag;
  }

  function renderSlots() {
    const { unit, editable } = current;
    const indices = heldItemIndices(unit);
    slots.forEach((button, position) => {
      const index = indices[position], key = unit.items[index], item = options.item(key);
      const occupied = index !== null;
      button.replaceChildren(item?.icon ? art(item.icon) : node("span", occupied ? (item?.id ?? key).slice(0, 2) : "+"));
      button.toggleAttribute("data-empty", !occupied);
      button.setAttribute("aria-pressed", String(position === selectedSlot));
      button.setAttribute("aria-label", "Slot " + (position + 1) + " · " + (occupied ? item?.id ?? key : "Empty"));
    });
    label("count", unit.items.length + " / " + slots.length);
    const index = indices[selectedSlot], key = unit.items[index], item = options.item(key);
    label("item", index === null ? "Empty slot " + (selectedSlot + 1) : item?.id ?? key);
    label("rarity", item?.rarity ?? "");
    field("rarity").dataset.rarity = item?.rarity ?? "";
    label("item-effect", item?.text ?? (index === null ? "Equip an item from the bag during preparation." : ""));
    removeButton.hidden = !editable || index === null;
    removeButton.disabled = Boolean(removeTimer);
  }

  function clearRemoval() {
    clearTimeout(removeTimer);
    removeTimer = null;
    removeButton.disabled = false;
  }

  function show(unit, def, details = {}) {
    if (!unit || !def) {
      root.classList.add("closed");
      current = null;
      signature = "";
      clearRemoval();
      return;
    }
    const nextUnit = current?.unit.uid !== unit.uid;
    const nextSignature = JSON.stringify([unit.uid, unit.id, unit.stars, unit.col, unit.blessing, unit.items, unit.itemSlots, details]);
    if (nextSignature === signature) return;
    if (nextUnit) {
      selectTab(0);
      selectedSlot = heldItemIndices(unit).findIndex(index => index !== null);
      if (selectedSlot < 0) selectedSlot = 0;
    }
    clearRemoval();
    signature = nextSignature;
    current = { unit, ...details };
    root.classList.remove("closed");

    const types = def.types?.length ? def.types : [def.faction];
    root.style.setProperty("--dossier-type", options.typeColor(types[0]));
    field("portrait").src = options.portrait(unit);
    $("#dossierName").textContent = options.name(unit);
    label("stars", "★".repeat(unit.stars));
    field("stars").setAttribute("aria-label", unit.stars + (unit.stars === 1 ? " star" : " stars"));
    field("tags").replaceChildren(...types.map(type => makeTag(type)), node("span", options.role(def.role)), node("span", "Tier " + def.tier));
    field("blessing").hidden = !unit.blessing;
    if (unit.blessing) field("blessing").replaceChildren(makeTag(unit.blessing), node("span", "+1 synergy"));

    field("stats").replaceChildren(...STAT_FIELDS.map(([name, key, icon], i) => {
      const pair = node("div"), term = node("dt", name);
      term.prepend(art("art/ui/icons/" + icon + ".png"));
      const value = i < 2 ? starStat(def[key], unit.stars) : key === "speed" ? def[key].toFixed(2) : def[key];
      pair.append(term, node("dd", value));
      return pair;
    }));

    const move = options.abilityArt(unit, types[0]);
    field("move-icon").replaceChildren(move ? art(move) : node("span", (def.ability ?? "?").slice(0, 2)));
    label("ability", def.ability || "No ability");
    const prefix = def.ability + ":";
    const description = def.description ?? "";
    label("description", description.startsWith(prefix) ? description.slice(prefix.length).trimStart() : description);
    field("mana").hidden = !def.maxMana;
    if (def.maxMana) {
      label("mana-value", (def.startMana ?? 0) + " / " + def.maxMana);
      field("mana").style.setProperty("--starting-mana", ((def.startMana ?? 0) / def.maxMana * 100) + "%");
    }

    const evolution = field("evolution");
    evolution.hidden = !def.stoneEvolutions;
    evolution.replaceChildren();
    if (def.stoneEvolutions) {
      evolution.append(node("h4", "Evolution"));
      if (!details.stones.length) evolution.append(node("p", "Use a compatible Evolution Stone during preparation."));
      for (const [stone, target] of details.stones) {
        const button = node("button", (options.item(stone)?.id ?? stone) + " → " + target);
        button.type = "button";
        button.dataset.dossierStone = stone;
        button.disabled = !details.editable;
        evolution.append(button);
      }
    }

    label("location", unit.col === null ? "Bench" : "Deployed");
    label("value", details.sellValue);
    sellButton.disabled = !details.canSell;
    renderSlots();
  }

  tabs.forEach((tab, index) => tab.addEventListener("click", () => selectTab(index)));
  $(".dossier-tabs").addEventListener("keydown", (event) => {
    const index = tabs.indexOf(event.target);
    if (index < 0) return;
    let next;
    if (event.key === "ArrowLeft") next = (index + tabs.length - 1) % tabs.length;
    else if (event.key === "ArrowRight") next = (index + 1) % tabs.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = tabs.length - 1;
    else return;
    event.preventDefault();
    event.stopPropagation();
    selectTab(next, true);
  });

  root.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button || !current) return;
    const { unit, editable, canSell } = current;
    if (button.dataset.dossierSlot !== undefined) {
      selectedSlot = Number(button.dataset.dossierSlot);
      renderSlots();
    } else if (button.dataset.dossierAction === "close") {
      options.close();
    } else if (button.dataset.dossierAction === "sell" && canSell) {
      if (options.send({ a: "sell", uid: unit.uid })) options.close();
    } else if (button === removeButton && editable && !removeTimer) {
      const index = heldItemIndices(unit)[selectedSlot];
      if (index !== null && options.send({ a: "unequip", uid: unit.uid, index })) {
        if (document.activeElement === removeButton) slots[selectedSlot].focus();
        removeButton.disabled = true;
        removeTimer = setTimeout(clearRemoval, 3500);
      }
    } else if (button.dataset.dossierStone && editable) {
      options.send({ a: "evolve", uid: unit.uid, stone: button.dataset.dossierStone });
    }
  });

  function hideTip() {
    tip.hidden = true;
  }

  function hover(unit, def, battle, ptr, scale) {
    if (!unit || !def) { hideTip(); return; }
    const types = def.types?.length ? def.types : [def.faction];
    const hp = battle ? Math.ceil(unit.hp) + " / " + Math.ceil(unit.maxHp) : starStat(def.health, unit.stars);
    const values = [hp + " HP"];
    if (battle && unit.maxMana) values.push(Math.round(unit.mana) + " / " + unit.maxMana + " mana");
    else if (!battle) values.push(starStat(def.attack, unit.stars) + " ATK");
    values.push("Range " + def.range);
    const name = options.name(unit);
    const key = JSON.stringify([name, unit.stars, def.id, values]);
    if (tooltipSignature !== key) {
      tooltipSignature = key;
      const icon = options.typeArt(types[0]), gold = "★".repeat(unit.stars);
      tipField("icon").replaceChildren(...(icon ? [art(icon)] : []));
      tipField("name").textContent = name;
      tipField("stars").textContent = gold;
      tipField("stars").setAttribute("aria-label", unit.stars + (unit.stars === 1 ? " star" : " stars"));
      tipField("tags").textContent = types.join(" / ") + " · " + options.role(def.role) + " · Tier " + def.tier;
      tipField("values").replaceChildren(...values.map(value => node("span", value)));
      tipField("ability").textContent = def.ability || "";
      tip.style.setProperty("--dossier-type", options.typeColor(types[0]));
    }
    tip.hidden = false;
    const viewport = tip.parentElement;
    const width = tip.offsetWidth, height = tip.offsetHeight, margin = 8;
    const gap = 14 / scale, x = ptr.x / scale, y = ptr.y / scale;
    const maxX = Math.max(margin, viewport.clientWidth - width - margin), maxY = Math.max(margin, viewport.clientHeight - height - margin);
    const clamp = (value, max) => Math.max(margin, Math.min(max, value));
    const right = x + gap, left = x - gap - width, below = y + gap, above = y - gap - height;
    const positions = [[right, below], [left, below], [right, above], [left, above]];
    const free = ([cx, cy]) => cx >= margin && cy >= margin && cx <= maxX && cy <= maxY;
    const panel = current && root.getBoundingClientRect();
    const clear = ([cx, cy]) => !panel || (cx + width) * scale <= panel.left || cx * scale >= panel.right ||
      (cy + height) * scale <= panel.top || cy * scale >= panel.bottom;
    const [cx, cy] = positions.find(p => free(p) && clear(p)) ?? positions.find(free) ?? [right <= maxX ? right : left, below <= maxY ? below : above];
    tip.style.left = clamp(cx, maxX) + "px";
    tip.style.top = clamp(cy, maxY) + "px";
  }

  return { show, hover, hideTip };
}
