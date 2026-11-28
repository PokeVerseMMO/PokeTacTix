const STAGES = ["", "I", "II", "III", "IV", "V", "VI"];
const FLIGHT_DURATION = 540;
const FLIGHT_STAGGER = 65;

function rewardKind(entry, unit) {
  switch (entry.kind) {
    case "unit": return unit ? `${unit.tier}-cost recruit` : "Pokémon recruit";
    case "item": return entry.rarity ? entry.rarity + " equipment" : "Equipment";
    case "stone": return "Evolution stone";
    case "bless": return "Blessing";
    case "gold": return "Gold";
    case "mirror": return "Equipment copy";
    case "special": return entry.rarity === "Mega" ? "Mega Stone" : "Special reward";
    default: return "Reward";
  }
}

function picture(img, src) {
  img.hidden = !src;
  if (!src) img.removeAttribute("src");
  else if (img.getAttribute("src") !== src) img.src = src;
}

export function createSpotlightVault(root, options) {
  const $ = (selector) => root.querySelector(selector);
  const heading = $("#vaultHeading");
  const turn = $(".vault-turn");
  const turnAvatar = turn.querySelector(".vault-avatar");
  const turnLabel = $("[data-vault-turn]");
  const turnInfo = $("[data-vault-turn-info]");
  const hero = $(".vault-feature");
  const heroArt = hero.querySelector(".vault-art");
  const name = $("#vaultRewardName");
  const kind = $("[data-vault-kind]");
  const effect = $("[data-vault-effect]");
  const featuredOwner = $(".vault-feature-owner");
  const featuredAvatar = featuredOwner.querySelector(".vault-avatar");
  const ownerLabel = $("[data-vault-owner]");
  const cards = $(".vault-cards");
  const order = $(".vault-rail ol");
  const cardTemplate = $(".vault-card-template");
  const rowTemplate = $(".vault-row-template");
  const feedback = $("[data-vault-feedback]");
  const remaining = $("[data-vault-left]");
  const button = $("[data-vault-claim]");
  const flights = $(".vault-flights");
  const motion = matchMedia("(prefers-reduced-motion: reduce)");

  let snapshot = null;
  let boardKey = "", selected = null, pending = null, priorTurn = null;
  let claims = new Map(), players = new Map();
  const cardViews = new Map();
  const rowViews = new Map();
  const flightAnimations = new Set();

  function rewardArt(entry) {
    if (entry.kind === "unit") {
      return {
        kind: entry.kind,
        identity: options.art("portraits", entry.unitId) || options.art("sprites", entry.unitId),
        illustration: null,
      };
    }
    return {
      kind: entry.kind,
      identity: options.art("items", entry.key) || entry.icon,
      illustration: options.art("supply", entry.key || entry.kind),
    };
  }

  function renderArt(container, { kind, identity, illustration }) {
    container.dataset.kind = kind;
    container.dataset.illustrated = illustration ? "yes" : "no";
    picture(container.querySelector(".vault-identity"), identity);
    picture(container.querySelector(".vault-illustration"), illustration);
  }

  function avatar(el, player) {
    el.hidden = !player;
    el.style.backgroundImage = player ? options.avatar(player.commander) : "none";
  }

  function message(copy, error = false) {
    feedback.textContent = copy;
    feedback.dataset.error = error ? "yes" : "no";
  }

  function clear() {
    snapshot = null;
    boardKey = "";
    selected = pending = priorTurn = null;
    claims = new Map();
    for (const animation of flightAnimations) animation.cancel();
    flightAnimations.clear();
    flights.replaceChildren();
    cards.replaceChildren();
    order.replaceChildren();
    cardViews.clear();
    rowViews.clear();
    root.classList.add("hidden");
    document.body.classList.remove("supplying");
  }

  function mount(supply) {
    for (const entry of supply.entries) {
      const card = cardTemplate.content.firstElementChild.cloneNode(true);
      const art = rewardArt(entry);
      const media = card.querySelector(".vault-art");
      card.dataset.kind = entry.kind;
      card.dataset.rarity = entry.rarity || "";
      card.dataset.reward = String(entry.id);
      if (entry.unitId) card.dataset.unit = entry.unitId;
      card.querySelector("strong").textContent = entry.label;
      renderArt(media, art);
      cards.append(card);
      cardViews.set(entry.id, { card, art, media, status: card.querySelector("small") });
      card.onclick = () => { selected = entry.id; render(); };
    }
    for (const seat of supply.order) {
      const row = rowTemplate.content.firstElementChild.cloneNode(true);
      row.dataset.seat = String(seat);
      order.append(row);
      rowViews.set(seat, {
        row, portrait: row.querySelector(".vault-avatar"), name: row.querySelector("strong"),
        detail: row.querySelector("small"), item: row.querySelector(".vault-row-reward img"),
      });
    }
  }

  function render() {
    const { supply, seat } = snapshot;
    const current = players.get(supply.turn);
    const mine = supply.turn === seat, done = supply.turn === null;
    const untouched = supply.entries.filter((entry) => entry.by == null).length;
    const bySeat = new Map(supply.entries.filter((entry) => entry.by != null).map((entry) => [entry.by, entry]));
    const entry = supply.entries.find((reward) => reward.id === selected);
    heading.textContent = "Stage " + (STAGES[supply.stage] || supply.stage) + " Supply";
    turn.dataset.turn = done ? "done" : mine ? "you" : "rival";
    turnLabel.textContent = done ? "Draft complete" : mine ? "Your Turn" : (current?.name || "Rival") + " is choosing";
    const pickNumber = supply.order.indexOf(supply.turn) + 1;
    turnInfo.textContent = done ? "All rewards claimed" : mine ? "Choose one reward" : `Pick ${pickNumber} of ${supply.order.length}`;
    avatar(turnAvatar, current);
    remaining.textContent = untouched ? `${untouched} ${untouched === 1 ? "reward" : "rewards"} available` : "";
    button.disabled = !mine || !entry || entry.by != null || pending !== null;
    button.textContent = pending === null ? "Claim reward" : "Claiming…";

    for (const reward of supply.entries) {
      const { card, status } = cardViews.get(reward.id);
      const trainer = players.get(reward.by);
      const checked = reward.id === selected;
      card.dataset.claimed = reward.by == null ? "no" : "yes";
      card.setAttribute("aria-pressed", String(checked));
      const claimed = reward.by === seat ? "Claimed by you" : "Claimed by " + (trainer?.name || "a rival");
      const caption = reward.by == null ? "Available" : claimed;
      card.setAttribute("aria-label", reward.label + ", " + caption);
      status.textContent = caption;
      status.title = caption;
    }
    for (const [rowSeat, view] of rowViews) {
      const player = players.get(rowSeat);
      const taken = bySeat.get(rowSeat);
      view.row.dataset.local = rowSeat === seat ? "yes" : "no";
      view.row.dataset.picked = taken ? "yes" : "no";
      if (rowSeat === supply.turn) view.row.setAttribute("aria-current", "step");
      else view.row.removeAttribute("aria-current");
      avatar(view.portrait, player);
      view.name.textContent = rowSeat === seat ? "You" : player?.name || "Rival";
      view.name.title = view.name.textContent;
      view.detail.textContent = taken ? taken.label : rowSeat === supply.turn ? (mine ? "Your turn" : "Choosing") : `${player?.hp ?? 0} HP`;
      view.detail.title = view.detail.textContent;
      const art = taken && cardViews.get(taken.id).art;
      picture(view.item, art && (art.identity || art.illustration));
    }
    if (!entry) return;
    const trainer = players.get(entry.by);
    renderArt(heroArt, cardViews.get(entry.id).art);
    name.textContent = entry.label;
    kind.textContent = rewardKind(entry, entry.unitId && options.unit(entry.unitId));
    effect.textContent = entry.text || "";
    featuredOwner.hidden = entry.by == null;
    avatar(featuredAvatar, trainer);
    ownerLabel.textContent = entry.by === seat ? "Claimed by you" : "Claimed by " + (trainer?.name || "a rival");
  }

  function fly(entry, delay) {
    const from = cardViews.get(entry.id);
    const destination = rowViews.get(entry.by);
    if (!destination || motion.matches) return;
    const source = from.media.getBoundingClientRect();
    const target = destination.item.parentElement.getBoundingClientRect();
    const panel = root.getBoundingClientRect();
    const scale = panel.width / root.offsetWidth;
    if (!(scale > 0) || !source.width || !target.width) return;
    const x = (source.left + source.width / 2 - panel.left) / scale + root.scrollLeft;
    const y = (source.top + source.height / 2 - panel.top) / scale + root.scrollTop;
    const dx = (target.left + target.width / 2 - source.left - source.width / 2) / scale;
    const dy = (target.top + target.height / 2 - source.top - source.height / 2) / scale;
    const token = document.createElement("span");
    token.className = "vault-flight";
    token.dataset.reward = String(entry.id);
    token.dataset.toSeat = String(entry.by);
    token.style.left = x - 31 + "px";
    token.style.top = y - 31 + "px";
    token.append(from.media.cloneNode(true));
    flights.append(token);
    destination.row.dataset.incoming = "yes";
    const animation = token.animate([
      { transform: "translate(0, 0) scale(.84)", opacity: 0 },
      { transform: `translate(${dx * .15}px, ${dy * .12 - 36}px) scale(1.05)`, opacity: 1, offset: .24 },
      { transform: `translate(${dx}px, ${dy}px) scale(.45)`, opacity: .93 },
    ], { duration: FLIGHT_DURATION, delay, fill: "both", easing: "cubic-bezier(.24,.57,.32,1)" });
    flightAnimations.add(animation);
    animation.finished.then(() => {
      delete destination.row.dataset.incoming;
      destination.row.animate([
        { boxShadow: "0 0 0 1px #ffe6b8, 0 0 16px #f7c088ad" },
        { boxShadow: "0 0 0 0 #ffe6b800, 0 0 0 #f7c08800" },
      ], { duration: 290 });
    }, () => {}).finally(() => {
      flightAnimations.delete(animation);
      token.remove();
    });
  }

  button.onclick = () => {
    const entry = snapshot?.supply.entries.find((reward) => reward.id === selected);
    if (!entry || entry.by != null || pending !== null || snapshot.supply.turn !== snapshot.seat) return;
    if (!options.send({ a: "supplypick", id: entry.id })) {
      message("Disconnected. Your claim could not be sent.", true);
      return;
    }
    pending = entry.id;
    message("Confirming your claim…");
    render();
  };

  return {
    clear,
    update(next) {
      const supply = next?.phase === "Supply" && next.supply;
      if (!supply) {
        if (snapshot) clear();
        return;
      }
      const key = `${next.round}/${supply.stage}/${next.seat}`;
      const opening = key !== boardKey;
      if (opening) {
        clear();
        boardKey = key;
        mount(supply);
      }
      snapshot = next;
      players = new Map(next.players.map((player) => [player.seat, player]));
      const newClaims = supply.entries.filter((entry) => entry.by != null && claims.get(entry.id) !== entry.by);
      newClaims.sort((a, b) => supply.order.indexOf(a.by) - supply.order.indexOf(b.by));
      claims = new Map(supply.entries.map((entry) => [entry.id, entry.by]));
      const ownClaim = newClaims.find((entry) => entry.by === next.seat);
      const available = supply.entries.find((entry) => entry.by == null);
      if (ownClaim) selected = ownClaim.id;
      else if (opening || (supply.turn === next.seat && priorTurn !== next.seat && claims.get(selected) != null)) {
        selected = (available || supply.entries[0])?.id ?? null;
      }
      if (pending !== null && (ownClaim || supply.turn !== next.seat || next.message)) pending = null;
      root.classList.remove("hidden");
      document.body.classList.add("supplying");
      render();
      if (ownClaim) message("You claimed " + ownClaim.label + ".");
      else if (next.message) message(next.message, true);
      else if (priorTurn !== supply.turn || opening) {
        const theirs = newClaims.at(-1);
        message(supply.turn === next.seat ? "Your turn. Inspect a reward, then claim it." :
          theirs ? (players.get(theirs.by)?.name || "A rival") + " claimed " + theirs.label + "." : "");
      }
      for (const [i, entry] of newClaims.entries()) fly(entry, i * FLIGHT_STAGGER);
      if (opening && options.canFocus()) cardViews.get(selected)?.card.focus({ preventScroll: true });
      priorTurn = supply.turn;
    },
  };
}
