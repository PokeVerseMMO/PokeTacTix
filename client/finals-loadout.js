import { normalizeCosmetics, PORTRAIT_FRAMES, VICTORY_EFFECTS } from "./finals-cosmetics.js";

const storageKey = "finalsCosmetics";

function readLoadout() {
  try { return normalizeCosmetics(JSON.parse(localStorage.getItem(storageKey))); }
  catch { return normalizeCosmetics(); }
}

export function createFinalsLoadout(panel, updatePreview) {
  const frame = panel.querySelector("#finalsFrame");
  const effect = panel.querySelector("#finalsEffect");
  const equip = panel.querySelector("#finalsEquip");
  const status = panel.querySelector("[role=status]");
  let equipped = readLoadout();

  for (const [select, options] of [[frame, PORTRAIT_FRAMES], [effect, VICTORY_EFFECTS]]) {
    select.replaceChildren(...Object.entries(options).map(([id, label]) => new Option(label, id)));
  }

  const draft = () => normalizeCosmetics({ frame: frame.value, effect: effect.value });
  function update() {
    const loadout = draft();
    updatePreview(loadout);
    equip.disabled = loadout.frame === equipped.frame && loadout.effect === equipped.effect;
    status.textContent = equip.disabled ? "" : "Previewing changes";
  }

  frame.addEventListener("change", update);
  effect.addEventListener("change", update);
  equip.addEventListener("click", () => {
    equipped = draft();
    let message = "Equipped for your next match.";
    try { localStorage.setItem(storageKey, JSON.stringify(equipped)); }
    catch { message = "Equipped for this session."; }
    equip.disabled = true;
    status.textContent = message;
  });

  return {
    get equipped() { return { ...equipped }; },
    reset() {
      frame.value = equipped.frame;
      effect.value = equipped.effect;
      equip.disabled = true;
      status.textContent = "";
    },
  };
}
