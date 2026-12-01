import { ARENA_SKINS } from "./arena-skin-catalog.js";
import { DEPLOYMENT_STYLES } from "./deployment-painter.js?v=8";
import { PORTRAIT_FRAMES, VICTORY_EFFECTS, setTrainerPortrait } from "./finals-cosmetics.js";
import { TRAINER_EMOTE_STYLES } from "./trainer-emotes.js?v=2";
import { COSMETIC_CATALOG, MATCH_CREDITS, REWARD_MIN_ROUND, TOP_FOUR_CREDITS, WIN_CREDITS } from "./cosmetic-catalog.js";

const descriptions = {
  frame: id => [PORTRAIT_FRAMES[id], "Appears around your trainer portrait in the lobby, player rail and finals.", "◈"],
  effect: id => [VICTORY_EFFECTS[id], "Plays when you are revealed in first place on the final podium.", "✷"],
  arena: id => [ARENA_SKINS[id].name, `${ARENA_SKINS[id].benchName} included. ${ARENA_SKINS[id].prep.ambient}.`, ""],
  emote: id => [...TRAINER_EMOTE_STYLES[id], "✧"],
  deployment: id => [DEPLOYMENT_STYLES[id].name, DEPLOYMENT_STYLES[id].description, ""],
};

export const cosmeticName = (category, id) => descriptions[category](id)[0];

export function createCosmeticShop(dialog, launcher, wallet, onPreview, getTrainer) {
  const get = key => dialog.querySelector(`[data-shop-${key}]`);
  const catalog = get("items"), filters = get("categories"), status = get("status");
  const buy = get("buy"), preview = get("preview"), cancel = get("cancel"), retry = get("retry"), ownedToggle = get("owned");
  let category = "frame", id = "standard", ownedOnly = false, confirming = false;
  const categories = Object.entries(COSMETIC_CATALOG).map(([key, definition]) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = definition.name;
    button.onclick = () => inspect(key, wallet.equipped(key));
    filters.append(button);
    return [key, button];
  });
  const cards = [];
  for (const [key, definition] of Object.entries(COSMETIC_CATALOG)) {
    for (const [item, offer] of Object.entries(definition.items)) {
      const [name, , symbol] = descriptions[key](item);
      const button = document.createElement("button"), art = document.createElement("span");
      const label = document.createElement("strong"), badge = document.createElement("small");
      button.type = "button";
      button.className = "cosmetic-card";
      art.className = "cosmetic-card-art";
      art.setAttribute("aria-hidden", "true");
      art.dataset.style = item;
      if (key === "arena") {
        const img = document.createElement("img");
        img.src = ARENA_SKINS[item].art;
        img.alt = "";
        img.loading = "lazy";
        art.append(img);
      } else if (key === "frame") {
        art.classList.add("trainer-frame");
      } else if (key === "deployment") {
        const swatch = document.createElement("i");
        swatch.dataset.deploySwatch = item;
        art.append(swatch);
      } else if (key === "emote") {
        const swatch = document.createElement("i");
        swatch.className = "trainer-emote-swatch";
        swatch.dataset.emoteSwatch = item;
        art.append(swatch);
      } else art.textContent = symbol;
      label.textContent = name;
      button.append(art, label, badge);
      button.onclick = () => inspect(key, item);
      catalog.append(button);
      cards.push({ key, item, offer, button, art, badge });
    }
  }

  get("rules").textContent = `Earn ${MATCH_CREDITS} credits for finishing a match that reaches round ${REWARD_MIN_ROUND}, plus ${TOP_FOUR_CREDITS} for top four and ${WIN_CREDITS} more for first place.`;

  function render() {
    const data = wallet.data, offer = COSMETIC_CATALOG[category].items[id];
    const owned = wallet.owns(category, id), equipped = wallet.equipped(category) === id;
    get("balance").textContent = data ? data.balance.toLocaleString() : "—";
    get("matches").textContent = data ? `${data.matches} qualifying ${data.matches === 1 ? "match" : "matches"} completed` : "";
    catalog.setAttribute("aria-label", COSMETIC_CATALOG[category].name);
    ownedToggle.setAttribute("aria-pressed", String(ownedOnly));
    for (const [key, button] of categories) button.setAttribute("aria-pressed", String(key === category));
    for (const { key, item, offer, button, badge } of cards) {
      const owned = wallet.owns(key, item);
      button.hidden = key !== category || (ownedOnly && !owned);
      button.setAttribute("aria-pressed", String(key === category && item === id));
      badge.textContent = wallet.equipped(key) === item ? "Equipped" : owned ? "Owned" : offer.matches ? `${offer.matches} match milestone` : `${offer.price} credits`;
    }
    const [name, description] = descriptions[category](id);
    get("name").textContent = name;
    get("description").textContent = description;
    get("requirement").textContent = equipped ? "Equipped" : owned ? "In your collection" : offer.matches
      ? `Complete ${offer.matches} qualifying ${offer.matches === 1 ? "match" : "matches"}${data ? ` (${data.matches}/${offer.matches})` : ""}.`
      : `${offer.price} League Credits${data && data.balance < offer.price ? ` · ${offer.price - data.balance} more needed` : ""}`;
    buy.hidden = owned || offer.matches !== undefined;
    buy.disabled = !data || wallet.busy || data.balance < offer.price;
    buy.textContent = wallet.busy && confirming ? "Saving…" : confirming ? `Confirm · ${offer.price} credits` : "Buy with credits";
    cancel.hidden = !confirming;
    cancel.disabled = wallet.busy;
    preview.disabled = confirming;
    preview.textContent = owned && !equipped ? "Preview & equip" : "Preview";
    retry.hidden = !!data || !wallet.error;
    if (wallet.error) status.textContent = wallet.error;
    else if (!data && wallet.busy) status.textContent = "Loading your wallet…";
    else if (confirming && !wallet.busy) status.textContent = `Spend ${offer.price} credits on ${name}?`;
    else if (status.textContent === "Loading your wallet…") status.textContent = "";
  }

  function inspect(key, item) {
    if (confirming && wallet.busy) return;
    category = key; id = item; confirming = false;
    status.textContent = "";
    render();
  }

  function open(key = category, item = wallet.equipped(key)) {
    if (dialog.open) return;
    if (!wallet.owns(key, item)) ownedOnly = false;
    const trainer = getTrainer();
    for (const { key, item, art } of cards) {
      if (key === "frame") setTrainerPortrait(art, trainer.image, trainer.initials, item);
    }
    inspect(key, item);
    dialog.showModal();
    wallet.refresh();
  }

  ownedToggle.onclick = () => {
    if (confirming && wallet.busy) return;
    ownedOnly = !ownedOnly;
    inspect(category, ownedOnly && !wallet.owns(category, id) ? wallet.equipped(category) : id);
  };
  buy.onclick = async () => {
    if (!confirming) { confirming = true; render(); return; }
    const name = cosmeticName(category, id);
    const result = await wallet.purchase(category, id);
    confirming = false;
    status.textContent = result ? (result.purchased ? `${name} added to your collection.` : `${name} is already in your collection.`) : wallet.error;
    render();
    if (result && dialog.open) preview.focus();
  };
  cancel.onclick = () => inspect(category, id);
  retry.onclick = () => { status.textContent = ""; wallet.refresh(); };
  preview.onclick = () => { dialog.close(); onPreview(category, id); };
  get("close").onclick = () => dialog.close();
  launcher.onclick = () => open();
  wallet.subscribe(() => { if (dialog.open) render(); });
  return { open, close() { if (dialog.open) dialog.close(); } };
}
