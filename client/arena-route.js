const ICONS = {
  rival: "art/ui/toolbar/combat.png",
  bonus: "art/bonus-cards/allys_call.webp",
  supply: "art/ui/toolbar/equipment.png",
};
const stageName = (stage) => ["", "I", "II", "III", "IV", "V"][stage] ?? stage;
const joinList = new Intl.ListFormat("en", { style: "long", type: "conjunction" });
const eventKey = (round, kind) => round + "-" + kind;
const roundLabel = (entry) => ({ wild: "Wild encounter", boss: "Boss", rival: "Rival battle" })[entry.encounter.kind];
const rewardLabel = (kind) => kind === "supply" ? "Stage Supply" : "Bonus draw";
const node = (tag, text) => Object.assign(document.createElement(tag), { textContent: text });

// Older online servers still send the round cadence, but do not advertise encounter details.
function legacySchedule(state, rules) {
  const length = rules.stageLen || 6, interval = rules.npcInterval || 4;
  const current = Math.floor((state.round - 1) / length) + 1;
  return [current, current + 1].map((stage) => ({
    stage,
    rounds: Array.from({ length }, (_, index) => {
      const round = (stage - 1) * length + index + 1;
      const npc = round % interval === 0, boss = npc && round % (2 * interval) === 0;
      const damage = rules.dmgTable?.[stageName(Math.min(stage, 5))]?.[Math.min(index, 5)];
      return {
        round,
        encounter: npc ? { kind: boss ? "boss" : "wild", name: (round === state.round && state.npc?.name) || (boss ? "Boss encounter" : "Wild encounter") } : { kind: "rival", damage },
        bonusDraw: rules.gogoRounds?.includes(round) ? {} : null,
        supply: index === length - 1 ? {} : null,
      };
    }),
  }));
}

function equipmentReward({ count, rarity, stones, transformation, blessingTransfer }) {
  const drops = [count + " " + rarity + " equipment " + (count === 1 ? "pick" : "picks")];
  if (transformation) drops.push("a transformation item");
  if (stones) drops.push(stones + " Evolution " + (stones === 1 ? "Stone" : "Stones"));
  if (blessingTransfer) drops.push("a Blessing Transfer");
  return joinList.format(drops) + ".";
}

export function createArenaRoute(root, { pokemon, name }) {
  const get = (selector) => root.querySelector(selector);
  const prep = get(".route-prep"), combat = get(".route-combat");
  const line = get(".route-line"), switchStage = get(".route-switch"), details = get(".route-details");
  const title = get("#routeTitle"), art = get(".route-art"), rewards = get(".route-rewards"), loss = get(".route-loss");
  let snapshot, opponent, schedule = [], activeRound, page = 0, selected = null, compactKey = "";

  const images = (entry, kind) => {
    if (kind !== "encounter") return [ICONS[kind]];
    const species = entry.encounter.species?.map(pokemon).filter(Boolean);
    return species?.length ? species : [ICONS.rival];
  };

  function icon(src) {
    const img = new Image();
    img.alt = "";
    img.src = src || ICONS.rival;
    img.addEventListener("error", () => { img.src = ICONS.rival; }, { once: true });
    return img;
  }

  function dismiss(restoreFocus = false) {
    if (!selected) return false;
    const trigger = selected;
    selected = null;
    trigger.setAttribute("aria-expanded", "false");
    details.hidden = true;
    if (restoreFocus) trigger.focus({ preventScroll: true });
    return true;
  }

  function inspect(trigger) {
    const reopen = selected === trigger;
    dismiss();
    if (reopen) return;
    const entry = schedule[page].rounds.find(({ round }) => round === Number(trigger.dataset.round));
    const { kind } = trigger.dataset;
    const encounter = entry.encounter;
    const rows = [];
    let label, description;
    if (kind === "bonus") {
      label = rewardLabel(kind);
      description = "Choose one Pokémon Card during Preparation for this round.";
      if (entry.bonusDraw.rerolls) rows.push(["Rerolls", "Each card can be refreshed " + entry.bonusDraw.rerolls + " times."]);
    } else if (kind === "supply") {
      label = rewardLabel(kind);
      description = "If at least two trainers remain, each drafts one reward after the round. Lowest HP picks first.";
      if (entry.supply.rewards?.length) rows.push(["Possible rewards", entry.supply.rewards.join(" · ")]);
    } else if (encounter.kind === "rival") {
      const known = entry.round === snapshot.round && opponent;
      label = known ? "vs. " + opponent : "Rival battle";
      description = known ? "Your scheduled matchup for this round." : "Battle another trainer. The opponent is shown when this round begins.";
      if (encounter.damage != null) rows.push(["Base loss damage", encounter.damage + " + enemy survivor stars. Draws damage both trainers."]);
    } else {
      label = encounter.name;
      description = encounter.kind === "boss" ? "Battle the Stage " + stageName(schedule[page].stage) + " boss." : "Battle a group of wild Pokémon.";
      if (encounter.kind === "wild" && encounter.species?.length) rows.push(["Lineup", encounter.species.map(name).join(" · ")]);
      if (encounter.victory) rows.push(["On victory", equipmentReward(encounter.victory)]);
      if (encounter.consolation) rows.push(["Loss or draw", equipmentReward(encounter.consolation)]);
    }
    get(".route-when").textContent = (kind === "supply" ? "After round " : "Round ") + entry.round;
    title.textContent = label;
    get(".route-description").textContent = description;
    art.dataset.tone = kind === "encounter" ? encounter.kind : kind;
    const artwork = kind === "supply" ? [schedule[page].stage === 1 ? "art/supply/gold.webp" : "art/supply/bless.webp"] : images(entry, kind);
    art.replaceChildren(...artwork.map(icon));
    rewards.replaceChildren(...rows.flatMap(([term, value]) => [node("dt", term), node("dd", value)]));
    selected = trigger;
    selected.setAttribute("aria-expanded", "true");
    details.hidden = false;
    title.focus({ preventScroll: true });
  }

  function marker(entry, kind) {
    const isEncounter = kind === "encounter", current = isEncounter && entry.round === snapshot.round;
    const button = document.createElement("button");
    button.type = "button";
    button.className = isEncounter ? "route-marker" : "route-reward";
    button.dataset.kind = kind;
    button.dataset.round = String(entry.round);
    button.dataset.event = eventKey(entry.round, kind);
    button.dataset.tone = isEncounter ? entry.encounter.kind : kind;
    if (entry.round < snapshot.round) button.dataset.past = "";
    button.setAttribute("aria-controls", "routeDetails");
    button.setAttribute("aria-expanded", "false");
    const round = "Round " + entry.round;
    const label = isEncounter ? roundLabel(entry) : rewardLabel(kind);
    button.setAttribute("aria-label", round + " · " + (isEncounter ? entry.encounter.name || label : label));
    if (current) button.setAttribute("aria-current", "step");
    const copy = document.createElement("span");
    if (isEncounter) copy.append(node("small", (current ? "Now · R" : "R") + entry.round));
    copy.append(node("b", label));
    button.append(icon(images(entry, kind)[0]), copy);
    return button;
  }

  function renderStage() {
    dismiss();
    const { stage, rounds } = schedule[page];
    get(".route-stage").textContent = "Stage " + stageName(stage);
    loss.hidden = page !== 0;
    switchStage.textContent = page ? "‹ Stage " + stageName(schedule[0].stage) : "Stage " + stageName(schedule[1].stage) + " ›";
    switchStage.setAttribute("aria-label", (page ? "Back to Stage " : "Preview Stage ") + stageName(schedule[1 - page].stage));
    const columns = rounds.map((entry) => {
      const column = document.createElement("div");
      column.className = "route-stop";
      column.append(marker(entry, "encounter"));
      if (entry.bonusDraw) column.append(marker(entry, "bonus"));
      if (entry.supply) column.append(marker(entry, "supply"));
      return column;
    });
    line.style.setProperty("--route-stops", String(rounds.length));
    line.replaceChildren(...columns);
  }

  function renderCompact(current, next, context) {
    let upcoming = current.supply ? [current, "supply"] : null;
    for (const entry of next) {
      if (upcoming) break;
      if (entry.bonusDraw) upcoming = [entry, "bonus"];
      else if (entry.encounter.kind !== "rival") upcoming = [entry, "encounter"];
      else if (entry.supply) upcoming = [entry, "supply"];
    }
    const [entry, kind] = upcoming || [next[0], "encounter"];
    const now = current.encounter.kind === "rival" ?
      (context ? "vs. " + context : snapshot.you.eliminated ? "Spectating" : "Rival battle") : current.encounter.name;
    const label = kind === "encounter" ? entry.encounter.name || roundLabel(entry) : rewardLabel(kind);
    const nextLabel = (kind === "supply" ? "After round " : "Round ") + entry.round;
    const key = JSON.stringify([snapshot.round, now, nextLabel, label]);
    if (key === compactKey) return;
    compactKey = key;
    const segment = (kicker, text, src) => {
      const box = document.createElement("div"), copy = document.createElement("span");
      copy.append(node("small", kicker), node("b", text));
      box.append(icon(src), copy);
      return box;
    };
    combat.replaceChildren(segment("Now", now, images(current, "encounter")[0]),
      segment(nextLabel, label, images(entry, kind)[0]));
  }

  line.addEventListener("click", (event) => {
    const trigger = event.target.closest("button[data-event]");
    if (trigger) inspect(trigger);
  });
  switchStage.addEventListener("click", () => { page = 1 - page; renderStage(); });
  get(".route-close").addEventListener("click", () => dismiss(true));
  document.addEventListener("pointerdown", (event) => {
    if (selected && !root.contains(event.target)) dismiss();
  });

  return {
    dismiss,
    clear() {
      dismiss();
      snapshot = null;
      activeRound = null;
      page = 0;
      compactKey = "";
      root.hidden = true;
    },
    update(state, rules, { preparationOpponent, combatOpponent }) {
      const isPrep = state.phase === "Preparation", isCombat = state.phase === "Combat";
      snapshot = state;
      opponent = preparationOpponent;
      root.hidden = !isPrep && !isCombat;
      prep.hidden = !isPrep;
      combat.hidden = !isCombat;
      if (!isPrep) dismiss();
      if (root.hidden) return;
      schedule = state.timeline ?? legacySchedule(state, rules);
      const rounds = schedule.flatMap(({ rounds }) => rounds);
      const current = rounds.find(({ round }) => round === state.round);
      if (!current) return;
      if (isCombat) {
        activeRound = null;
        renderCompact(current, rounds.filter(({ round }) => round > state.round), combatOpponent);
      } else if (activeRound !== state.round) {
        activeRound = state.round;
        page = 0;
        const damage = current.encounter.damage;
        loss.textContent = damage == null ? "" : "Loss " + damage + " + enemy ★";
        loss.title = damage == null ? "" : "Base commander damage plus the star levels of surviving enemy units.";
        renderStage();
      }
    },
  };
}
