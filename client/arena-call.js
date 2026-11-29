import { setTrainerPortrait } from "./finals-cosmetics.js";

const DEFAULT_CAPACITY = 8;
const seatOf = (player, index) => player.seat ?? index;

function element(tag, text = "", cls = "") {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}

export function createArenaCall(root, options) {
  const get = (selector) => root.querySelector(selector);
  const roster = get("#lobbyList");
  const modelStage = get(".arena-call-model"), fallback = get("[data-queue-model]");
  const heading = get("[data-queue-phase]"), detail = get("[data-queue-detail]"), count = get("[data-queue-count]");
  const clock = get("[data-queue-clock]"), seconds = get("[data-queue-seconds]");
  const leave = get("#queueLeave"), announcement = get("[data-queue-live]");
  const canvasHome = options.canvas.parentElement;
  let active = false, commander = null, modelRequest = 0;
  let deadline = 0, duration = 0, serverEndsAt = null, frame = 0;

  function setModel(id) {
    if (!id || id === commander) return;
    commander = id;
    get("[data-queue-commander]").textContent = id;
    const requested = ++modelRequest;
    const key = id.toLowerCase();
    const art = options.art("trainers/podium", key) || options.art("trainers", key + "_head");
    options.canvas.hidden = true;
    fallback.hidden = !art;
    if (art) fallback.src = art;
    else fallback.removeAttribute("src");
    options.model(id).then((ready) => {
      if (!active || requested !== modelRequest || !ready) return;
      fallback.hidden = true;
      options.canvas.hidden = false;
    });
  }

  function drawRoster(players, localSeat, capacity) {
    const bySeat = new Map(players.map((player, index) => [seatOf(player, index), player]));
    let botIndex = 0;
    roster.replaceChildren(...Array.from({ length: capacity }, (_, seat) => {
      const player = bySeat.get(seat), bot = player?.human === false, local = player && seat === localSeat;
      const tile = element("li", "", "arena-call-seat");
      tile.dataset.seat = !player ? "open" : bot ? "bot" : "trainer";
      if (local) tile.dataset.you = "";
      if (bot) tile.style.setProperty("--queue-bot-index", botIndex++);
      const avatar = element("span", player ? "" : "+", "arena-call-avatar trainer-frame");
      avatar.setAttribute("aria-hidden", "true");
      if (player) {
        const image = options.avatar(player.commander);
        setTrainerPortrait(avatar, image, image === "none" ? player.commander?.[0] || "?" : "", player.cosmetics?.frame);
      }
      const name = player?.name || "Open seat";
      const copy = element("span", "", "arena-call-seat-copy");
      copy.append(element("b", local ? name + " · You" : name));
      if (player) {
        const ready = player.ready !== false;
        copy.append(element("small", player.commander),
          element("small", bot ? "Bot" : ready ? "✓ Ready" : "Disconnected", bot ? "queue-bot" : ready ? "queue-ready" : ""));
      }
      tile.append(avatar, copy);
      return tile;
    }));
  }

  function tick(now) {
    frame = 0;
    const remaining = Math.max(0, deadline - now);
    const digit = String(Math.ceil(remaining / 1000));
    if (seconds.textContent !== digit) seconds.textContent = digit;
    clock.style.setProperty("--queue-progress", Math.min(1, remaining / duration));
    if (remaining > 0) frame = requestAnimationFrame(tick);
    else heading.textContent = "Locking roster…";
  }

  function stopClock() {
    cancelAnimationFrame(frame);
    frame = 0;
    serverEndsAt = null;
    clock.hidden = true;
  }

  function syncClock(data) {
    if (!data || !(data.duration > 0) || !Number.isFinite(data.remaining) || !Number.isFinite(data.endsAt)) {
      stopClock();
      return;
    }
    clock.hidden = false;
    if (serverEndsAt !== data.endsAt) {
      cancelAnimationFrame(frame);
      serverEndsAt = data.endsAt;
      duration = data.duration * 1000;
      deadline = performance.now() + Math.min(data.duration, Math.max(0, data.remaining)) * 1000;
      tick(performance.now());
    } else if (deadline <= performance.now()) {
      heading.textContent = "Locking roster…";
    }
  }

  function begin(id) {
    if (active) return;
    active = true;
    modelStage.append(options.canvas);
    root.dataset.queueState = "joining";
    heading.textContent = "Joining queue…";
    detail.textContent = "";
    count.textContent = "";
    announcement.textContent = "";
    leave.hidden = false;
    drawRoster([], null, DEFAULT_CAPACITY);
    setModel(id);
  }

  fallback.addEventListener("error", () => { fallback.hidden = true; });
  leave.addEventListener("click", options.leave);

  return {
    begin,
    update(message) {
      const players = message.players;
      const you = players.find((player, index) => seatOf(player, index) === message.you);
      const capacity = message.capacity ?? DEFAULT_CAPACITY;
      begin(you?.commander);
      setModel(you?.commander);
      const locked = message.phase === "locked";
      const bots = players.filter((player) => player.human === false).length;
      const ready = players.filter((player) => player.human !== false && player.ready !== false).length;
      root.dataset.queueState = locked ? "locked" : "queue";
      heading.textContent = locked ? "Roster locked" : "Finding trainers";
      detail.textContent = locked ? "Opening the arena…" : "Bots fill open seats when the queue ends.";
      count.textContent = locked ? `${ready} ${ready === 1 ? "trainer" : "trainers"}${bots ? ` · ${bots} ${bots === 1 ? "bot" : "bots"}` : ""}` :
        `${ready} / ${capacity} trainers ready`;
      announcement.textContent = locked ? "Roster locked. " + count.textContent + "." : count.textContent + ".";
      leave.hidden = locked;
      drawRoster(players, message.you, capacity);
      syncClock(locked ? null : message.clock);
    },
    clear() {
      if (!active) return;
      active = false;
      modelRequest++;
      commander = null;
      stopClock();
      if (modelStage.contains(options.canvas)) {
        canvasHome.prepend(options.canvas);
        options.canvas.hidden = false;
      }
    },
  };
}
