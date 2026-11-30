export const STARTING_CREDITS = 120;
export const MATCH_CREDITS = 25;
export const TOP_FOUR_CREDITS = 10;
export const WIN_CREDITS = 15;
export const REWARD_MIN_ROUND = 3;

function category(name, defaultId, price, ids, milestoneId, matches) {
  const items = { [defaultId]: { price: 0 } };
  for (const id of ids) items[id] = { price };
  items[milestoneId] = { matches };
  return { name, defaultId, items };
}

export const COSMETIC_CATALOG = {
  frame: category("Portrait frames", "standard", 80, ["gilded", "prism", "ember", "opal", "astral"], "blossom", 1),
  effect: category("Victory effects", "standard", 120, ["encore", "prism", "ascension", "veil", "oath"], "waltz", 8),
  arena: category("Arena skins", "verdant", 200, ["ember", "moon", "frost", "dune", "rail", "rose"], "jade", 10),
  emote: category("Trainer emotes", "classic", 80, ["sticker", "signal", "pennant", "capsule", "lantern", "lettering"], "pin", 3),
  deployment: category("Deployment effects", "classic", 120, ["release", "ripples", "petals", "prism", "embers", "stars"], "crest", 5),
};

export function cosmeticOffer(categoryId, id) {
  if (!Object.hasOwn(COSMETIC_CATALOG, categoryId)) return undefined;
  const items = COSMETIC_CATALOG[categoryId].items;
  return Object.hasOwn(items, id) ? items[id] : undefined;
}

export function ownsCosmetic(wallet, categoryId, id) {
  const offer = cosmeticOffer(categoryId, id);
  return !!offer && (offer.price === 0 || !!wallet?.owned.includes(`${categoryId}/${id}`));
}
