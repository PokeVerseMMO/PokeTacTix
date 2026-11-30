import { normalizeCosmetics, PORTRAIT_FRAMES, VICTORY_EFFECTS } from "./finals-cosmetics.js";

export function createFinalsLoadout(panel, updatePreview, wallet, openShop) {
  const frame = panel.querySelector("#finalsFrame");
  const effect = panel.querySelector("#finalsEffect");
  const equip = panel.querySelector("#finalsEquip");
  const browse = panel.querySelector("#finalsBrowse");
  const status = panel.querySelector("[role=status]");
  for (const [select, options] of [[frame, PORTRAIT_FRAMES], [effect, VICTORY_EFFECTS]]) {
    select.replaceChildren(...Object.entries(options).map(([id, label]) => new Option(label, id)));
  }

  const draft = () => normalizeCosmetics({ frame: frame.value, effect: effect.value });
  const equipped = () => ({ frame: wallet.equipped("frame"), effect: wallet.equipped("effect") });
  const locked = () => Object.entries(draft()).find(([category, id]) => !wallet.owns(category, id));
  function sync() {
    const current = equipped(), loadout = draft(), unavailable = locked();
    for (const [category, select, labels] of [["frame", frame, PORTRAIT_FRAMES], ["effect", effect, VICTORY_EFFECTS]]) {
      for (const option of select.options) option.text = labels[option.value] + (wallet.owns(category, option.value) ? "" : " (locked)");
    }
    equip.disabled = !!unavailable || !wallet.data || wallet.busy || (loadout.frame === current.frame && loadout.effect === current.effect);
    browse.hidden = !unavailable;
    status.textContent = unavailable ? "Locked items can be previewed here." : equip.disabled ? "" : "Previewing changes";
  }

  function update() {
    updatePreview(draft());
    sync();
  }

  frame.addEventListener("change", update);
  effect.addEventListener("change", update);
  equip.addEventListener("click", async () => {
    const result = await wallet.equip(draft());
    status.textContent = result ? "Equipped for your next match." : wallet.error;
  });
  browse.addEventListener("click", () => { const item = locked(); if (item) openShop(...item); });
  wallet.subscribe(() => { if (!panel.hidden) sync(); });

  return {
    get equipped() { return equipped(); },
    preview(category, id) {
      const current = equipped();
      frame.value = category === "frame" ? id : current.frame;
      effect.value = category === "effect" ? id : current.effect;
      update();
    },
  };
}
