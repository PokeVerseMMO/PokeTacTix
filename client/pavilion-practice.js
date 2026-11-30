const DEMOS = {
  Blue: { action: "Place trap", hint: "Choose a highlighted hex on your half of the board.", ready: "Trap placed. Run combat to see where Growlithe steps.", color: "#ffe093" },
  Joy: { action: "Protect ally", hint: "Choose Bulbasaur or Squirtle to send Love Energy down its lane.", ready: "Ally assigned. Run combat to see a Stage II pulse.", color: "#ffafd4" },
  Misty: { action: "Assign shield", hint: "Choose Bulbasaur or Squirtle to protect.", ready: "Shield assigned. Run combat to take your target below half health.", color: "#82dcff" },
  Brock: { action: "Open Round 9 draw", hint: "Take two sample Pokémon Card picks to see the XP bonus." },
  Sabrina: { action: "Apply Blessing", hint: "Choose an unblessed Pokémon. Pikachu already has a Blessing.", color: "#d9b8ff" },
};
const TRAPS = { left: 18, center: 50, right: 82 };
const CARD_XP = { Common: 26, Epic: 16 };
const DRAW_ORDER = ["fast_promotion", "payday", "full_throttle", "premium_client_1"];

function make(tag, text = "", cls = "") {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  if (cls) element.className = cls;
  return element;
}

function place(element, x, y) {
  element.style.setProperty("--practice-x", x + "%");
  element.style.setProperty("--practice-y", y + "%");
}

function hexGrid(cols, rows) {
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  const hexes = [];
  const w = 400 / cols, h = 200 / rows;
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col <= cols; col++) {
      const x = (col + (row % 2) * .5) * w, y = (row + .5) * h;
      const vertices = [[0,-2/3],[.5,-1/3],[.5,1/3],[0,2/3],[-.5,1/3],[-.5,-1/3]];
      hexes.push("M" + vertices.map(([dx, dy]) => (x + dx * w) + "," + (y + dy * h)).join("L") + "Z");
    }
  }
  path.setAttribute("d", hexes.join(" "));
  return path;
}

export function createPavilionPractice(root, options) {
  const get = (selector) => root.querySelector(selector);
  const field = get("[data-practice-units]"), effects = get("[data-practice-effects]");
  const draw = get("[data-practice-draw]"), run = get("[data-practice-run]");
  const status = get("[data-practice-status]"), phase = get("[data-practice-phase]");
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
  let trainer, step, selected, timer, cards, picked, rarity, cue;
  get("[data-practice-hexes]").append(hexGrid(options.board.cols, options.board.rows));

  function unitImage(id) {
    const url = options.art("portraits", id) || options.art("sprites", id);
    if (!url) return make("span", options.pokemonName(id)[0]);
    const img = new Image();
    img.src = url;
    img.alt = "";
    return img;
  }

  function unit(id, x, y, { target = false, enemy = false, blessed = false, health } = {}) {
    const node = make(target ? "button" : "div", "", "practice-unit");
    node.dataset.unit = id;
    if (target) {
      node.type = "button";
      node.dataset.practiceTarget = id;
      node.setAttribute("aria-label", "Target " + options.pokemonName(id));
    } else node.setAttribute("aria-hidden", "true");
    if (enemy) node.dataset.enemy = "";
    if (blessed) node.dataset.blessed = "";
    if (health) node.style.setProperty("--practice-health", health + "%");
    node.append(unitImage(id));
    place(node, x, y);
    return node;
  }

  function tile(id, x) {
    const button = make("button", "◇", "practice-tile");
    button.type = "button";
    button.dataset.practiceTarget = id;
    button.setAttribute("aria-label", "Place trap on " + id + " hex");
    place(button, x, 68);
    return button;
  }

  function setupField() {
    if (trainer === "Blue") {
      field.replaceChildren(unit("growlithe", 50, 23, { enemy: true }),
        unit("bulbasaur", 28, 83), unit("squirtle", 72, 83),
        ...Object.entries(TRAPS).map(([id, x]) => tile(id, x)));
    } else if (trainer === "Joy") {
      field.replaceChildren(unit("machop", 30, 21, { enemy: true }), unit("growlithe", 70, 21, { enemy: true }),
        unit("oddish", 30, 47, { health: 72 }), unit("poliwag", 70, 47, { health: 72 }),
        unit("bulbasaur", 30, 77, { target: true }), unit("squirtle", 70, 77, { target: true }));
    } else {
      const target = trainer !== "Brock";
      field.replaceChildren(unit("machop", 32, 23, { enemy: true }), unit("growlithe", 68, 23, { enemy: true }),
        unit("bulbasaur", 24, 72, { target }), unit("squirtle", 76, 72, { target }),
        unit("pikachu", 50, 58, { blessed: trainer === "Sabrina" }));
    }
  }

  function update() {
    root.dataset.step = step;
    phase.textContent = trainer === "Brock" ? "Round 9 · Automatic" :
      trainer === "Sabrina" ? "Round 2 · Preparation" : step === "aim" || step === "ready" ? "Preparation" : "Combat";
    status.textContent = cue;
    run.textContent = ({ ready: "Run combat", running: "Playing…", drawing: "Choose a card", result: "Try again" })[step] || DEMOS[trainer].action;
    run.disabled = step === "running" || step === "drawing" ||
      (step === "aim" && (trainer === "Brock" ? !cards.length : !selected));
    for (const button of field.querySelectorAll("button")) {
      button.disabled = step !== "aim";
      button.setAttribute("aria-pressed", String(button.dataset.practiceTarget === selected));
    }
  }

  function clear() {
    clearTimeout(timer);
    trainer = null;
    effects.replaceChildren();
    field.replaceChildren();
    draw.hidden = true;
    draw.replaceChildren();
  }

  function reset() {
    clearTimeout(timer);
    selected = null;
    picked = [];
    step = "aim";
    cue = DEMOS[trainer].hint;
    effects.replaceChildren();
    draw.hidden = true;
    draw.replaceChildren();
    if (trainer === "Brock") {
      const deck = options.cards();
      rarity = ["Epic", "Common", "Legendary"].find((r) => deck.some((card) => card.rarity === r));
      const pool = deck.filter((card) => card.rarity === rarity);
      const featured = DRAW_ORDER.map((id) => pool.find((card) => card.id === id)).filter(Boolean);
      cards = [...featured, ...pool.filter((card) => !featured.includes(card))];
      if (!cards.length) cue = "There are no Pokémon Cards to preview.";
    }
    setupField();
    update();
  }

  function ring(x, y) {
    const marker = make("div", "", "practice-ring");
    place(marker, x, y);
    marker.style.setProperty("--practice-glow", DEMOS[trainer].color);
    effects.append(marker);
    if (!reduceMotion.matches) marker.animate([{ opacity: 0, scale: .45 }, { opacity: 1, scale: 1.12 }, { opacity: 1, scale: 1 }],
      { duration: 390, easing: "ease-out" });
  }

  function result(message, recruits = []) {
    step = "result";
    cue = message;
    const ribbon = make("div", "", "practice-result");
    ribbon.append(...recruits.map(unitImage), make("span", message));
    effects.append(ribbon);
    draw.hidden = true;
    draw.replaceChildren();
    update();
    run.focus({ preventScroll: true });
  }

  function action() {
    if (step === "result") {
      reset();
      (field.querySelector("button") ?? run).focus({ preventScroll: true });
      return;
    }
    if (trainer === "Brock") { openDraw(); return; }
    if (step === "aim" && trainer !== "Sabrina") {
      step = "ready";
      cue = DEMOS[trainer].ready;
      if (trainer === "Blue") ring(TRAPS[selected], 68);
      update();
      return;
    }
    step = "running";
    cue = trainer === "Sabrina" ? "Rolling a sample Blessing…" : "Combat started.";
    update();
    if (trainer === "Blue" && !reduceMotion.matches) {
      field.querySelector('[data-unit="growlithe"]').animate(
        [{ transform: "translateY(0)" }, { transform: `translateY(${field.clientHeight * .45}px)` }],
        { duration: 610, easing: "ease-in-out" });
    }
    timer = setTimeout(playResult, reduceMotion.matches ? 0 : trainer === "Blue" ? 610 : 350);
  }

  function setHealth(id, health) {
    field.querySelector(`[data-unit="${id}"]`).style.setProperty("--practice-health", health + "%");
  }

  function playResult() {
    if (trainer === "Blue") {
      place(field.querySelector('[data-unit="growlithe"]'), 50, 68);
      if (selected === "center") {
        effects.replaceChildren();
        ring(50, 68);
        result("Growlithe copied at 1★ · +1 gold", ["growlithe"]);
      } else result("Rival missed the trap · +1 gold");
    } else if (trainer === "Misty") {
      setHealth(selected, 45);
      ring(selected === "bulbasaur" ? 24 : 76, 72);
      result("45% HP · Shield for 85% of max HP");
    } else if (trainer === "Joy") {
      const left = selected === "bulbasaur", x = left ? 30 : 70;
      const beam = make("div", "", "practice-beam");
      beam.style.left = x + "%";
      effects.append(beam);
      if (!reduceMotion.matches) beam.animate([{ scale: "1 0", opacity: 0 }, { scale: "1 1", opacity: 1 }], { duration: 380 });
      ring(x, 47);
      ring(x, 21);
      setHealth(left ? "oddish" : "poliwag", 77);
      setHealth(left ? "machop" : "growlithe", 76);
      result("Stage II · +5% max HP heal · 190 base magic damage");
    } else {
      const grass = selected === "bulbasaur";
      field.querySelector(`[data-unit="${selected}"]`).dataset.blessed = "";
      ring(grass ? 24 : 76, 72);
      result(grass ? "Example · Grass Blessing · Oddish + Snover · +2 gold" :
        "Example · Water Blessing · Poliwag + Magikarp · +2 gold", grass ? ["oddish", "snover"] : ["poliwag", "magikarp"]);
    }
  }

  function openDraw() {
    step = "drawing";
    const label = options.rarityName(rarity) || rarity, xp = CARD_XP[rarity] ?? 0;
    cue = picked.length ? `First card claimed · +${xp} XP. Choose the second card.` : `Choose your first ${label} card.`;
    const remaining = cards.filter((card) => !picked.includes(card.id));
    const offers = picked.length && remaining.length >= 3 ? remaining.slice(1, 3) : remaining.slice(0, 2);
    draw.replaceChildren(...(offers.length ? offers : cards.slice(0, 1)).map((card) => {
      const button = make("button", "", "practice-card");
      button.type = "button";
      const art = options.art("bonus-cards", card.id) || card.icon;
      if (art) {
        const image = new Image();
        image.src = art;
        image.alt = "";
        button.append(image);
      }
      button.append(make("b", card.name), make("small", `${label} · +${xp} XP`));
      button.addEventListener("click", () => {
        picked.push(card.id);
        if (picked.length < 2) openDraw();
        else result(`2 ${label} cards claimed · +${xp * picked.length} Commander XP`);
      });
      return button;
    }));
    draw.hidden = false;
    update();
    draw.querySelector("button")?.focus({ preventScroll: true });
  }

  field.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-practice-target]");
    if (!button || step !== "aim") return;
    selected = button.dataset.practiceTarget;
    cue = (trainer === "Blue" ? selected[0].toUpperCase() + selected.slice(1) + " hex" : options.pokemonName(selected)) + " selected.";
    update();
  });
  run.addEventListener("click", action);

  return {
    supports: (id) => Object.hasOwn(DEMOS, id),
    show(id, name) {
      if (trainer === id) return;
      trainer = id;
      get("[data-practice-name]").textContent = name;
      reset();
    },
    clear,
  };
}
