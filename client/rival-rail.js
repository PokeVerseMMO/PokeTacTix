import { setTrainerPortrait } from "./finals-cosmetics.js";

function element(tag, className, text = "") {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

export function createRivalRail(rail, boardBar, announcement, { avatar, scout }) {
  const rows = rail.querySelector("#standingRows"), count = rail.querySelector("[data-rival-active]");
  const owner = boardBar.querySelector("[data-scout-owner]"), meta = boardBar.querySelector("[data-scout-meta]");
  const boardAvatar = boardBar.querySelector("[data-scout-avatar]");
  const back = boardBar.querySelector(".rival-return");
  const entries = new Map();
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let viewed = null;

  function applyAvatar(node, player) {
    const image = avatar(player.commander);
    const initials = image === "none" ? (player.commander || player.name || "?").trim().slice(0, 2).toUpperCase() : "";
    setTrainerPortrait(node, image, initials, player.cosmetics?.frame);
    node.title = player.commander || "";
  }

  function makeRow(seat) {
    const li = element("li", "rival-entry");
    const button = element("button", "pl rival-trainer");
    const rank = element("span", "rival-rank");
    const portrait = element("span", "rival-avatar trainer-frame");
    const name = element("span", "rival-name");
    const hp = element("span", "rival-hp"), shield = element("small", "rival-shield");
    const track = element("span", "rival-health"), fill = element("i", "");
    const badges = element("span", "rival-badges"), next = element("span", "rival-next", "Next opponent");
    const current = element("span", "rival-current");
    button.type = "button";
    button.dataset.rivalSeat = seat;
    portrait.setAttribute("aria-hidden", "true");
    track.setAttribute("aria-hidden", "true");
    track.append(fill);
    badges.append(next, current);
    button.append(rank, portrait, name, hp, shield, track, badges);
    li.append(button);
    const entry = { li, button, rank, portrait, name, hp, shield, fill, next, current, previousHp: null };
    entries.set(seat, entry);
    return entry;
  }

  function render(snapshot, seat, maxHp) {
    const { phase, players, opponent } = snapshot;
    const previousFocus = rows.contains(document.activeElement) ? document.activeElement : null;
    const busy = phase !== "Preparation" && phase !== "Combat";
    const ordered = [...players].sort((a, b) => Number(Boolean(a.eliminated)) - Number(Boolean(b.eliminated)) || b.hp - a.hp || a.seat - b.seat);
    count.textContent = ordered.filter(p => !p.eliminated).length + " / " + ordered.length + " active";

    for (const [oldSeat, entry] of entries) {
      if (!players.some(player => player.seat === oldSeat)) {
        entry.li.remove();
        entries.delete(oldSeat);
      }
    }

    ordered.forEach((player, index) => {
      const entry = entries.get(player.seat) ?? makeRow(player.seat);
      const { li, button, rank, portrait, name, hp, shield, fill, next, current, previousHp } = entry;
      const mine = player.seat === snapshot.seat;
      const nextOpponent = phase === "Preparation" && !snapshot.you.eliminated && !player.eliminated && !mine && player.seat === opponent;
      const selected = player.seat === (seat ?? snapshot.seat);
      const health = Math.max(0, player.hp);
      rank.textContent = index + 1;
      name.textContent = player.name;
      name.title = player.name;
      applyAvatar(portrait, player);
      hp.textContent = health;
      shield.hidden = !player.shield;
      shield.textContent = player.shield ? "◆ " + player.shield : "";
      shield.title = player.shield ? "Commander shield" : "";
      fill.style.width = Math.min(100, health / maxHp * 100) + "%";
      next.hidden = !nextOpponent;
      current.textContent = selected ? mine ? "You · Viewing" : "Viewing" : player.eliminated ? "Eliminated" : mine ? "You" : "";
      current.hidden = !current.textContent;
      button.toggleAttribute("data-next-opponent", nextOpponent);
      button.toggleAttribute("data-home", mine);
      button.classList.toggle("scoutable", !mine && !player.eliminated && !busy);
      button.disabled = Boolean(player.eliminated || busy);
      button.setAttribute("aria-pressed", String(selected));
      const action = mine ? "My board · " : player.eliminated ? "Eliminated · " : "Scout ";
      const parts = ["Rank " + (index + 1), action + player.name, health + " HP"];
      if (player.shield) parts.push(player.shield + " shield");
      if (nextOpponent) parts.push("Next opponent");
      button.setAttribute("aria-label", parts.join(" · "));
      const position = rows.children[index];
      if (position !== li) rows.insertBefore(li, position ?? null);
      if (previousHp !== null && health < previousHp && !reduced.matches) {
        button.animate([{filter:"brightness(1.45)"},{filter:"brightness(1)"}], {duration:400, easing:"ease-out"});
      }
      entry.previousHp = health;
    });
    if (previousFocus && !previousFocus.disabled && previousFocus.isConnected && document.activeElement !== previousFocus) {
      previousFocus.focus({ preventScroll: true });
    }

    const target = players.find(player => player.seat === seat);
    boardBar.classList.toggle("hidden", !target);
    if (target) {
      const deployed = target.board.filter(unit => unit.col !== null).length;
      owner.textContent = "Scouting " + target.name;
      meta.textContent = "Level " + target.level + " · " + deployed + "/" + target.level + " deployed";
      applyAvatar(boardAvatar, target);
    }
    if (viewed !== seat) announcement.textContent = target ? owner.textContent : "Back on your board.";
    viewed = seat;
  }

  rows.addEventListener("click", (event) => {
    const button = event.target.closest("[data-rival-seat]");
    if (button && !button.disabled) scout(button.hasAttribute("data-home") ? null : Number(button.dataset.rivalSeat));
  });
  back.addEventListener("click", () => scout(null, true));

  return {
    render,
    focus(seat) {
      const button = entries.get(seat)?.button;
      if (button && !button.disabled && !rail.classList.contains("hidden")) {
        button.focus({ preventScroll:true });
        return true;
      }
      return false;
    },
    clear() {
      viewed = null;
      entries.clear();
      rows.replaceChildren();
      count.textContent = announcement.textContent = "";
      boardBar.classList.add("hidden");
    },
  };
}
