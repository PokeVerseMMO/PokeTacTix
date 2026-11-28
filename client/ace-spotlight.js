const METRICS = {
  dealt: { lead: "Top damage dealer", total: "Total damage dealt", empty: "No damage dealt" },
  taken: { lead: "Most damage taken", total: "Total damage taken", empty: "No damage taken" },
  heal: { lead: "Top healer", total: "Total healing", empty: "No healing recorded" },
};
const amount = new Intl.NumberFormat();
const percent = new Intl.NumberFormat(undefined, { style: "percent", maximumFractionDigits: 1 });

function node(tag, className) {
  const el = document.createElement(tag);
  el.className = className;
  return el;
}

export function createAceSpotlight(panel, { nameOf, portraitOf, close }) {
  const find = (selector) => panel.querySelector(selector);
  const field = (key) => find("[data-ace-" + key + "]");
  const list = find(".ace-list"), leader = find(".ace-leader"), viewport = find(".ace-body");
  const footer = find(".ace-footer"), announcement = find('[role="status"]'), tabList = find(".ace-tabs");
  const tabs = [...tabList.querySelectorAll("button")];
  const leaderIdentity = { portrait: field("portrait"), name: field("name"), stars: field("stars") };
  const rows = new Map();
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let mode = "dealt", battle = null, live = false, rendered = {};

  function text(el, value) {
    const label = String(value);
    if (el.textContent !== label) el.textContent = label;
  }

  function identity(target, unit) {
    const key = unit.id + "/" + unit.stars + "/" + (unit.formArt || "");
    if (key === target.artKey) return;
    target.artKey = key;
    target.portrait.src = portraitOf(unit);
    text(target.name, nameOf(unit));
    text(target.stars, unit.stars > 1 ? "★".repeat(unit.stars) : "");
    target.stars.setAttribute("aria-label", unit.stars + (unit.stars === 1 ? " star" : " stars"));
  }

  function makeRow(uid) {
    const item = node("li", "ace-row"), rank = node("span", "ace-rank");
    const art = node("div", "ace-portrait"), portrait = new Image();
    portrait.alt = "";
    portrait.draggable = false;
    art.append(portrait);
    const copy = node("div", "ace-copy"), name = node("strong", "ace-name"), stars = node("span", "ace-stars");
    const track = node("span", "ace-track"), fill = node("i", "");
    track.setAttribute("aria-hidden", "true");
    track.append(fill);
    const value = node("strong", "ace-value");
    copy.append(name, stars, track);
    item.append(rank, art, copy, value);
    const row = { item, rank, portrait, name, stars, fill, value };
    rows.set(uid, row);
    return row;
  }

  function render() {
    const { lead, total: totalLabel, empty } = METRICS[mode];
    const ranking = battle ? Object.values(battle.units).filter((u) => u.side === (battle.m.you ?? 0)).map((unit) => ({
      unit, value: Math.round(battle.stats[unit.uid]?.[mode] ?? 0),
    })).sort((a, b) => b.value - a.value) : [];
    const best = ranking[0], max = best?.value ?? 0, total = ranking.reduce((sum, row) => sum + row.value, 0);
    const featured = max > 0;
    panel.dataset.aceMetric = mode;
    const round = field("round");
    round.hidden = !battle?.m.round;
    if (!round.hidden) text(round, "Round " + battle.m.round);
    text(field("context"), live ? "Live combat" : battle ? "Last combat" : "Battle report");
    footer.hidden = !battle;
    text(field("total-label"), totalLabel);
    text(field("total"), amount.format(total));
    leader.hidden = !featured;
    if (featured) {
      identity(leaderIdentity, best.unit);
      text(field("lead"), lead);
      text(field("value"), amount.format(max));
      text(field("share"), percent.format(max / total) + " of team total");
    }
    const note = field("empty");
    note.hidden = featured;
    if (!featured) text(note, !battle ? "Deploy Pokémon and fight a round to see combat stats."
      : !ranking.length ? "No Pokémon deployed this round."
      : empty + (live ? " yet." : " this round."));

    const visible = featured ? ranking.slice(1) : ranking;
    const visibleIds = new Set(visible.map(({ unit }) => unit.uid));
    for (const [uid, row] of rows) {
      if (!visibleIds.has(uid)) row.item.remove();
    }
    list.start = featured ? 2 : 1;
    visible.forEach(({ unit, value }, index) => {
      const row = rows.get(unit.uid) ?? makeRow(unit.uid);
      identity(row, unit);
      const rank = index + list.start;
      text(row.rank, rank);
      text(row.value, amount.format(value));
      row.fill.style.width = (max ? value / max * 100 : 0) + "%";
      if (list.children[index] !== row.item) list.insertBefore(row.item, list.children[index] ?? null);
    });
  }

  function update(nextBattle, isLive) {
    battle = nextBattle;
    live = isLive;
    if (rendered.battle === battle && rendered.idx === battle?.idx && rendered.live === live && rendered.mode === mode) return;
    if (rendered.battle !== battle) {
      list.replaceChildren();
      rows.clear();
      viewport.scrollTop = 0;
    }
    rendered = { battle, idx: battle?.idx, live, mode };
    render();
  }

  function select(tab, focus = false) {
    if (focus) tab.focus();
    if (tab.dataset.aceMode === mode) return;
    mode = tab.dataset.aceMode;
    for (const button of tabs) {
      button.setAttribute("aria-selected", String(button === tab));
      button.tabIndex = button === tab ? 0 : -1;
    }
    viewport.setAttribute("aria-labelledby", tab.id);
    viewport.scrollTop = 0;
    update(battle, live);
    announcement.textContent = METRICS[mode].total + " " + field("total").textContent + ".";
    if (!reduced.matches && battle) {
      viewport.getAnimations().forEach((animation) => animation.cancel());
      viewport.animate([{transform:"translateY(3px)",opacity:.66},{transform:"translateY(0)",opacity:1}], {duration:160,easing:"ease-out"});
    }
  }

  tabList.addEventListener("click", (event) => {
    const tab = event.target.closest("button");
    if (tab) select(tab);
  });
  tabList.addEventListener("keydown", (event) => {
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
    select(tabs[next], true);
  });
  panel.addEventListener("keydown", (event) => {
    if (event.key === "Escape") { event.stopPropagation(); close(); }
  });

  return {
    update,
    clear() {
      viewport.getAnimations().forEach((animation) => animation.cancel());
      announcement.textContent = "";
      update(null, false);
    },
  };
}
