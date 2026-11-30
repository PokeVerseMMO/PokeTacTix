import { createPavilionPractice } from "./pavilion-practice.js";

const SKILLS = {
  Blue: {
    name: "Copy Trap",
    description: "Set a movable trap. A rival Pokémon that lands on it can be copied into your bench.",
    timing: "Place during Preparation. Triggers once per round when a rival steps on it.",
    target: "A hex on your half of the board",
    effect: "Copy the Pokémon at 1★ and gain 1 gold. A missed trap still earns 1 gold.",
  },
  Joy: {
    name: "Love’s Protection",
    description: "Protect an ally so it sends Love Energy down a line toward its target.",
    timing: "Assign during Preparation. Pulses every 3 seconds in combat.",
    target: "One of your Pokémon",
    effect: "Allies in the line heal 5% of max HP. Enemies take 100 / 190 / 320 / 540 base magic damage by stage.",
  },
  Misty: {
    name: "Water Shield",
    description: "Protect a Pokémon with a shield that activates when it first drops below half health.",
    timing: "Assign during Preparation. Triggers once below 50% HP in combat.",
    target: "One of your Pokémon",
    effect: "Grants a shield equal to 85% of its maximum HP.",
  },
  Brock: {
    name: "Stone Choice",
    description: "Take a second Pokémon Card from the Round 9 draw and earn Commander XP based on card rarity.",
    timing: "Automatic on Round 9 (Stage II-3).",
    target: "The Pokémon Card draw",
    effect: "Two picks. Each Blue card grants 26 extra XP and each Purple card grants 16.",
  },
  Sabrina: {
    name: "Power of Chaos",
    description: "Give an unblessed Pokémon a random Blessing and recruit allies that match the new synergy.",
    timing: "One use per match, available during Preparation from Round 2.",
    target: "One of your Pokémon without a Blessing",
    effect: "Grants one Blessing, up to two matching recruits, and 2 gold.",
  },
};

function element(tag, text, cls) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}

function details(trainer) {
  if (!SKILLS[trainer.id]) return [];
  const { timing, target, effect } = trainer.skill;
  return [["Timing", timing], ["Target", target], ["Effect", effect]].flatMap(([term, value]) =>
    [element("dt", term), element("dd", value)]);
}

function definition(trainer) {
  if (SKILLS[trainer.id]) return SKILLS[trainer.id];
  const [name, ...description] = (trainer.text || "").split(":");
  return { name: name || "Commander Skill", description: description.join(":").trim() };
}

export function createPavilionStage(dialog, options) {
  const get = (selector) => dialog.querySelector(selector);
  const roster = get("#commanders"), compare = get("[data-pavilion-reference]");
  const stage = get(".pavilion-model"), fallback = get("[data-pavilion-art]");
  const confirm = get("[data-pavilion-confirm]"), preview = get("[data-pavilion-preview]");
  const modes = [...dialog.querySelectorAll("[data-pavilion-view]")];
  const practice = createPavilionPractice(get("#pavilionBoard"), options);
  const canvasHome = options.canvas.parentElement;
  let trainers = [], viewed = null, reference = null, view = "skill", modelRequest = 0;

  const copy = (selector, text) => { get(selector).textContent = text; };
  const current = () => trainers.find((trainer) => trainer.id === options.selected()) ?? trainers[0];

  function avatar(id) {
    const portrait = options.art("trainers", id.toLowerCase() + "_head");
    const image = element("span", portrait ? "" : id[0], "pavilion-avatar");
    image.setAttribute("aria-hidden", "true");
    if (portrait) image.style.backgroundImage = `url("${encodeURI(portrait)}")`;
    return image;
  }

  function updateModel(id) {
    const requested = ++modelRequest;
    const art = options.art("trainers/podium", id.toLowerCase()) ?? options.art("trainers", id.toLowerCase() + "_head");
    options.canvas.hidden = true;
    fallback.hidden = !art;
    if (art) fallback.src = art;
    else fallback.removeAttribute("src");
    options.model(id).then((ready) => {
      if (!dialog.open || modelRequest !== requested || !ready) return;
      fallback.hidden = true;
      options.canvas.hidden = false;
    });
  }

  function renderCompare() {
    const partner = trainers.find((trainer) => trainer.id === reference);
    if (!partner) {
      get("[data-pavilion-pair]").replaceChildren();
      return;
    }
    const pair = [viewed, partner].map((trainer) => {
      const card = element("article", "", "pavilion-peer"), head = element("header");
      head.append(avatar(trainer.id), element("h4", trainer.id));
      card.append(head, element("strong", trainer.skill.name));
      const facts = details(trainer);
      if (facts.length) {
        const list = element("dl");
        list.append(...facts);
        card.append(list);
      } else card.append(element("p", trainer.skill.description));
      return card;
    });
    get("[data-pavilion-pair]").replaceChildren(...pair);
  }

  function activate(next) {
    if (!viewed) return;
    if ((next === "board" && !practice.supports(viewed.id)) || (next === "compare" && trainers.length < 2)) next = "skill";
    if (view === "board" && next !== "board") practice.clear();
    view = next;
    if (view === "board") practice.show(viewed.id, viewed.skill.name);
    for (const mode of modes) mode.setAttribute("aria-pressed", String(mode.dataset.pavilionView === view));
    for (const panel of dialog.querySelectorAll("[data-pavilion-panel]")) panel.hidden = panel.dataset.pavilionPanel !== view;
  }

  function inspect(trainer) {
    if (!trainer) return;
    const previous = viewed;
    viewed = trainer;
    const source = current();
    for (const button of roster.children) button.setAttribute("aria-pressed", String(button.dataset.commander === trainer.id));
    copy("[data-pavilion-equipped]", source === trainer ? "Current commander" : "Commander");
    copy("[data-pavilion-name]", trainer.id);
    copy("[data-pavilion-stage-skill]", trainer.skill.name);
    copy("[data-pavilion-skill]", trainer.skill.name);
    copy("[data-pavilion-description]", trainer.skill.description);
    copy("[data-pavilion-current]", source.id);
    get("[data-pavilion-facts]").replaceChildren(...details(trainer));
    confirm.textContent = (source === trainer ? "Keep " : "Select ") + trainer.id;
    const canPractice = practice.supports(trainer.id);
    preview.hidden = !canPractice;
    modes.find((mode) => mode.dataset.pavilionView === "board").hidden = !canPractice;
    modes.find((mode) => mode.dataset.pavilionView === "compare").hidden = trainers.length < 2;
    const alternatives = trainers.filter((candidate) => candidate !== trainer);
    if (reference === trainer.id) reference = previous?.id;
    if (!alternatives.some((candidate) => candidate.id === reference)) reference = alternatives[0]?.id;
    compare.replaceChildren(...alternatives.map(({ id }) => new Option(id, id)));
    compare.value = reference ?? "";
    renderCompare();
    if (previous !== trainer) practice.clear();
    activate(view);
    updateModel(trainer.id);
  }

  function close() {
    if (dialog.open) dialog.close();
  }

  get("#cmdPickerClose").addEventListener("click", close);
  confirm.addEventListener("click", () => {
    if (viewed && viewed !== current()) options.select(viewed.id);
    close();
  });
  dialog.addEventListener("close", () => {
    if (dialog.open) return;
    modelRequest++;
    practice.clear();
    canvasHome.prepend(options.canvas);
    options.canvas.hidden = false;
    const selected = current();
    if (selected) options.model(selected.id);
    options.onOpenChange(false);
  });
  fallback.addEventListener("error", () => { fallback.hidden = true; });
  for (const mode of modes) mode.addEventListener("click", () => activate(mode.dataset.pavilionView));
  preview.addEventListener("click", () => {
    activate("board");
    modes.find((mode) => mode.dataset.pavilionView === "board").focus();
  });
  compare.addEventListener("change", () => { reference = compare.value; renderCompare(); });

  return {
    setRoster(data) {
      trainers = data.map((trainer) => ({ ...trainer, skill: definition(trainer) }));
      roster.replaceChildren(...trainers.map((trainer) => {
        const button = element("button", "", "cmd");
        button.type = "button";
        button.dataset.commander = trainer.id;
        button.append(avatar(trainer.id), element("b", trainer.id));
        button.addEventListener("click", () => { if (viewed !== trainer) inspect(trainer); });
        return button;
      }));
      if (dialog.open) {
        if (trainers.length) inspect(current());
        else close();
      }
    },
    open() {
      if (dialog.open || !trainers.length) return;
      view = "skill";
      viewed = null;
      stage.append(options.canvas);
      dialog.scrollTop = 0;
      dialog.showModal();
      options.onOpenChange(true);
      inspect(current());
      roster.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
    },
    close,
  };
}
