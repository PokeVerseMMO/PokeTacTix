const ACTIONS = {
  Blue: {
    target: "tile",
    action: "Place trap",
    assignment: "trap",
    status: "Trap placed",
    color: 0xffa23a,
    instruction: "Choose a tile on your half of the board.",
  },
  Misty: {
    target: "unit",
    action: "Assign shield",
    assignment: "water",
    status: "Shield assigned",
    color: 0x5ab4ff,
    instruction: "Choose one of your Pokémon on the board or bench.",
  },
  Joy: {
    target: "unit",
    action: "Protect an ally",
    assignment: "love",
    status: "Ally protected",
    color: 0xff7ab8,
    instruction: "Choose one of your Pokémon on the board or bench.",
  },
  Sabrina: {
    target: "unit",
    action: "Use Power of Chaos",
    singleUse: true,
    instruction: "Choose one of your Pokémon without a Blessing. This skill has one use.",
  },
};

const tileKey = ({ col, row }) => `${col},${row}`;
const tileLabel = ({ col, row }) => `Column ${col + 1}, row ${row + 1}`;
const sameCell = (a, b) => a && b && a.col === b.col && a.row === b.row;

export function createCommandMedallion(root, targetBox, options) {
  const button = root.querySelector("#cmdSkill");
  const details = root.querySelector("#cmdDetails");
  const portrait = root.querySelector(".command-portrait");
  const trainer = root.querySelector("[data-command-trainer]");
  const name = root.querySelector("[data-command-name]");
  const statusText = root.querySelector("[data-command-status]");
  const title = root.querySelector("[data-command-title]");
  const description = root.querySelector("[data-command-description]");
  const note = root.querySelector("[data-command-note]");
  const aim = root.querySelector("[data-command-aim]");
  const announce = root.querySelector("[data-command-announce]");
  const targetTitle = targetBox.querySelector("h2");
  const hint = targetBox.querySelector("[data-command-hint]");
  const choice = targetBox.querySelector("select");
  const confirm = targetBox.querySelector("[data-command-confirm]");
  const cancel = targetBox.querySelector("[data-command-cancel]");

  let state = null, blocked = false, inspected = false, targeting = false;
  let selected = "", choiceSignature = "", error = "", pending = null, timeout;
  let targets = new Map();
  const commander = () => state?.you.commander;
  const skill = () => ACTIONS[commander()];
  const performed = () => state?.you.cmd ?? {};
  const canPrepare = () => state?.phase === "Preparation" && !state.you.eliminated;
  const findUnit = (uid) => state.you.units.find((unit) => unit.uid === uid);
  const eligible = () => state.you.units.filter((unit) => !skill().singleUse || !unit.blessing);
  const cellOf = (unit) => unit.col === null
    ? { bench: state.you.units.filter((ally) => ally.col === null).indexOf(unit) }
    : { col: unit.col, row: unit.row };

  function isAvailable() {
    const action = skill();
    if (!action || !canPrepare() || blocked) return false;
    if (action.singleUse && (state.round < 2 || performed().used)) return false;
    return action.target === "tile" || eligible().length > 0;
  }

  function appliedTarget() {
    const action = skill(), assignment = performed()[action?.assignment];
    if (assignment == null) return null;
    if (action.target === "tile") return { cell: assignment, label: tileLabel(assignment) };
    const unit = findUnit(assignment);
    return unit ? { cell: cellOf(unit), label: options.unitName(unit) } : null;
  }

  function availability(applied) {
    const action = skill();
    if (state.you.eliminated) return ["locked", "Eliminated", "Your commander can no longer use skills in this match."];
    if (!action) {
      if (commander() === "Brock" && (state.round > 9 || (state.round === 9 && !state.you.card))) {
        return ["used", "Used", "Stone Choice was applied during the Round II-3 card draw."];
      }
      return ["locked", "Automatic", commander() === "Brock" ? "Activates in the Round II-3 card draw." : "This skill has no board target."];
    }
    if (action.singleUse) {
      if (performed().used) return ["used", "Used", "Power of Chaos has no uses left this match."];
      if (state.round < 2) return ["locked", "Round 2 unlock", "Unlocks in Round 2 (Stage I-2)."];
    }
    if (applied) {
      const next = canPrepare() ? (action.target === "tile" ? " You can move it during preparation." : " You can change the target during preparation.") : "";
      return ["assigned", action.status, applied.label + "." + next];
    }
    if (!canPrepare()) return ["locked", "Preparation only", "This skill can be used during preparation."];
    if (!isAvailable()) return ["locked", "No eligible target", action.singleUse ? "You need an unblessed Pokémon." : "You need an allied Pokémon."];
    return ["ready", "Ready", action.singleUse ? "1 use remaining this match." : action.instruction];
  }

  function listTargets() {
    const list = new Map();
    if (skill().target === "tile") {
      const { cols, rows } = options.board;
      for (let row = 0; row < rows / 2; row++) for (let col = 0; col < cols; col++) {
        const cell = { col, row };
        list.set(tileKey(cell), { label: tileLabel(cell), cell, action: cell });
      }
    } else {
      for (const unit of eligible()) {
        const cell = cellOf(unit);
        const location = unit.col === null ? `Bench ${cell.bench + 1}` : tileLabel(cell);
        list.set(String(unit.uid), { label: `${options.unitName(unit)} · ${location}`, cell, action: { uid: unit.uid } });
      }
    }
    return list;
  }

  function renderTarget() {
    targets = targeting ? listTargets() : new Map();
    if (selected && !targets.has(selected)) {
      selected = "";
      error = "That target is no longer available. Choose another.";
    }
    targetBox.hidden = blocked || !targeting;
    if (!targeting) return;
    const signature = JSON.stringify([...targets].map(([key, target]) => [key, target.label]));
    if (signature !== choiceSignature) {
      choiceSignature = signature;
      choice.replaceChildren(new Option(skill().target === "tile" ? "Choose a tile" : "Choose a Pokémon", ""));
      for (const [key, target] of targets) choice.add(new Option(target.label, key));
    }
    if (choice.value !== selected) choice.value = selected;
    const target = targets.get(selected);
    targetTitle.textContent = skill().assignment === "trap" && appliedTarget() ? "Move trap" : skill().action;
    const message = pending ? "Applying skill…" : error || (target ? `${target.label} selected. Confirm to use the skill.` : skill().instruction);
    if (hint.textContent !== message) hint.textContent = message;
    confirm.disabled = !target || Boolean(pending);
    choice.disabled = cancel.disabled = Boolean(pending);
  }

  function render() {
    root.hidden = !state || blocked;
    if (!state || blocked) {
      targetBox.hidden = true;
      options.mark([]);
      return;
    }
    renderTarget();
    const id = commander(), action = skill();
    const text = options.definition(id)?.text ?? "";
    const colon = text.indexOf(":");
    const heading = (colon < 0 ? text : text.slice(0, colon)).split(" (")[0] || "Commander skill";
    const body = colon < 0 ? text : text.slice(colon + 1).trim();
    const applied = appliedTarget();
    const [kind, label, detail] = availability(applied);
    const shown = pending ? ["targeting", "Applying…"] : targeting ? ["targeting", selected ? "Target selected" : "Targeting"] : [kind, label];
    const open = inspected && !targeting;
    root.dataset.state = shown[0];
    button.setAttribute("aria-expanded", String(open));
    button.title = targeting ? "Cancel targeting" : open ? "Hide skill details" : "Inspect skill";
    button.setAttribute("aria-label", `${button.title}, ${heading}. ${shown[1]}`);
    portrait.style.backgroundImage = options.avatar(id);
    trainer.textContent = id;
    name.textContent = title.textContent = heading;
    statusText.textContent = shown[1];
    details.hidden = !open;
    description.textContent = (body.charAt(0).toUpperCase() + body.slice(1)).replace(/\bHero(?:es)?\b/g, "Pokémon");
    note.textContent = detail;
    aim.hidden = !action || kind === "used";
    aim.disabled = !isAvailable();
    if (action) aim.textContent = applied ? (action.target === "tile" ? "Move trap" : "Change target") : action.action;

    const marks = [];
    if (applied && canPrepare()) marks.push({ key: action.assignment, cell: applied.cell, color: action.color });
    if (targeting && action.target === "unit") {
      for (const [key, target] of targets) {
        const chosen = key === selected;
        marks.push({ key: "target-" + key, cell: target.cell, color: chosen ? 0xffd08e : 0xdac0ff, style: chosen ? "selected" : "candidate" });
      }
    }
    options.mark(marks);
  }

  function close(focus = false) {
    inspected = false;
    if (!pending) {
      targeting = false;
      selected = error = "";
    }
    render();
    if (focus && !root.hidden) button.focus({ preventScroll: true });
  }

  function select(key) {
    selected = targets.has(key) ? key : "";
    error = "";
    render();
  }

  function received(action) {
    if (skill()?.singleUse) return Boolean(performed().used);
    const assigned = performed()[skill()?.assignment];
    return action.uid == null ? sameCell(action, assigned) : action.uid === assigned;
  }

  button.onclick = () => {
    if (targeting) {
      if (!pending) close(true);
      return;
    }
    inspected = !inspected;
    if (inspected) options.inspect();
    render();
  };
  root.querySelector("[data-command-close]").onclick = () => close(true);
  aim.onclick = () => {
    if (!isAvailable()) return;
    options.startTargeting();
    targeting = true;
    selected = error = "";
    render();
    choice.focus({ preventScroll: true });
  };
  choice.onchange = () => select(choice.value);
  cancel.onclick = () => close(true);
  confirm.onclick = () => {
    const target = targets.get(selected);
    if (!targeting || pending || !target || !isAvailable()) return;
    const action = { a: "cmd", ...target.action };
    if (!options.send(action)) {
      error = "The game is disconnected. The skill was not sent.";
      render();
      return;
    }
    pending = { action, state, restoreFocus: targetBox.contains(document.activeElement) };
    render();
    timeout = setTimeout(() => {
      pending = null;
      error = "The game did not confirm the skill. Check the commander status before trying again.";
      render();
      if (!targetBox.hidden) choice.focus({ preventScroll: true });
    }, 5000);
  };

  return {
    get aiming() { return targeting; },
    get mode() { return targeting ? skill().target : null; },
    get grid() {
      if (!targeting || skill().target !== "tile") return null;
      return { selectedCell: targets.get(selected)?.cell };
    },
    pick(cell, uid) {
      if (!targeting || pending || !isAvailable()) return;
      const key = skill().target === "tile" ? cell && tileKey(cell) : String(uid);
      if (targets.has(key)) {
        select(key);
      } else {
        error = skill().target === "tile" ? "Choose a highlighted tile on your side." : skill().instruction;
        render();
      }
    },
    update(snapshot, hidden) {
      state = snapshot;
      blocked = hidden || !state;
      if (pending && state !== pending.state) {
        const accepted = state && received(pending.action);
        if (accepted || !isAvailable() || state.message) {
          const restoreFocus = pending.restoreFocus &&
            (document.activeElement === document.body || targetBox.contains(document.activeElement));
          clearTimeout(timeout);
          pending = null;
          if (accepted) {
            close();
            announce.textContent = availability(appliedTarget())[1];
            if (!root.hidden && restoreFocus) button.focus({ preventScroll: true });
            return;
          }
          error = state?.message || "";
        }
      }
      if (!isAvailable()) {
        targeting = false;
        selected = error = "";
      }
      if (blocked) inspected = false;
      render();
    },
    close,
    escape() {
      if (!inspected && !targeting) return false;
      if (!pending) close(true);
      return true;
    },
    clear() {
      clearTimeout(timeout);
      pending = null;
      state = null;
      announce.textContent = "";
      close();
    },
  };
}
