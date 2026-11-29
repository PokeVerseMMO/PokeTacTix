export const DEFAULT_COSMETIC = "standard";

export const PORTRAIT_FRAMES = Object.freeze({
  standard: "Classic frame",
  gilded: "Gilded Crest",
  blossom: "Moonlit Blossom",
  prism: "Prism Circuit",
  ember: "Ember Seal",
  opal: "Aurora Opal",
  astral: "Astral Signet",
});

export const VICTORY_EFFECTS = Object.freeze({
  standard: "Finals sparks",
  encore: "Champagne Encore",
  waltz: "Petal Waltz",
  prism: "Prism Crown",
  ascension: "Ember Ascension",
  veil: "Aurora Veil",
  oath: "Starlight Oath",
});

function knownId(list, id) {
  return typeof id === "string" && Object.hasOwn(list, id) ? id : DEFAULT_COSMETIC;
}

export function normalizeCosmetics(loadout) {
  return {
    frame: knownId(PORTRAIT_FRAMES, loadout?.frame),
    effect: knownId(VICTORY_EFFECTS, loadout?.effect),
  };
}

export function setTrainerPortrait(node, image, initials, frame) {
  const frameId = knownId(PORTRAIT_FRAMES, frame);
  const hasFrame = frameId !== DEFAULT_COSMETIC;
  let portrait = node.firstElementChild;
  if (hasFrame) {
    node.dataset.frame = frameId;
    node.style.removeProperty("background-image");
    if (!portrait) {
      portrait = document.createElement("span");
      portrait.className = "trainer-frame-portrait";
      node.replaceChildren(portrait);
    }
  } else {
    delete node.dataset.frame;
    if (portrait) node.replaceChildren();
    portrait = node;
  }
  if (hasFrame) portrait.style.setProperty("--trainer-image", image || "none");
  else portrait.style.backgroundImage = image;
  if (portrait.textContent !== initials) portrait.textContent = initials;
}
