import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { COSMETIC_CATALOG, STARTING_CREDITS, MATCH_CREDITS, TOP_FOUR_CREDITS, WIN_CREDITS, cosmeticOffer, ownsCosmetic } from "../client/cosmetic-catalog.js";

type Wallet = { balance: number; matches: number; owned: string[]; equipped: Record<string, string> };
let wallets: Record<string, Wallet> | undefined;
const savePath = () => process.env.AUTOCHESS_COSMETICS_SAVE ?? (process.env.AUTOCHESS_SAVE
  ? `${process.env.AUTOCHESS_SAVE}.cosmetics`
  : join(homedir(), ".anime-autochess", "cosmetic-wallets.json"));

export function cosmeticWalletKey(token: unknown) {
  return typeof token === "string" && /^[a-f0-9]{64}$/.test(token)
    ? createHash("sha256").update(token).digest("hex") : null;
}

function load() {
  if (wallets) return wallets;
  try { wallets = JSON.parse(readFileSync(savePath(), "utf8")); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    wallets = {};
  }
  return wallets!;
}

export function getCosmeticWallet(key: string): Wallet {
  return load()[key] ?? { balance: STARTING_CREDITS, matches: 0, owned: [], equipped: {} };
}

function save(key: string, wallet: Wallet) {
  const path = savePath(), next = { ...load(), [key]: wallet };
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(`${path}.tmp`, JSON.stringify(next), { mode: 0o600 });
  renameSync(`${path}.tmp`, path);
  wallets = next;
}

export function purchaseCosmetic(key: string, category: string, id: string) {
  const offer = cosmeticOffer(category, id), current = getCosmeticWallet(key);
  if (!offer) return { error: "This item is unavailable.", status: 404, wallet: current };
  if (ownsCosmetic(current, category, id)) return { wallet: current, purchased: false };
  if (offer.price === undefined) return { error: "Complete the match milestone to unlock this item.", status: 409, wallet: current };
  if (current.balance < offer.price) return { error: "You need more League Credits for this item.", status: 409, wallet: current };
  const wallet = { ...current, balance: current.balance - offer.price, owned: [...current.owned, `${category}/${id}`] };
  save(key, wallet);
  return { wallet, purchased: true };
}

export function equipCosmetics(key: string, selections: Record<string, unknown>) {
  const current = getCosmeticWallet(key), entries = Object.entries(selections);
  if (!entries.length || entries.some(([category, id]) => typeof id !== "string" || !ownsCosmetic(current, category, id))) {
    return { error: "Unlock this item before equipping it.", status: 409, wallet: current };
  }
  const equipped = { ...current.equipped, ...selections } as Record<string, string>;
  const wallet = { ...current, equipped };
  if (entries.some(([category, id]) => current.equipped[category] !== id)) save(key, wallet);
  return { wallet };
}

export function recordCosmeticMatch(key: string, placement: number) {
  const current = getCosmeticWallet(key), matches = current.matches + 1;
  const credits = MATCH_CREDITS + (placement <= 4 ? TOP_FOUR_CREDITS : 0) + (placement === 1 ? WIN_CREDITS : 0);
  const unlocked: string[] = [];
  for (const [category, { items }] of Object.entries(COSMETIC_CATALOG)) {
    for (const [id, offer] of Object.entries(items) as [string, { matches?: number }][]) {
      if (offer.matches === matches) unlocked.push(`${category}/${id}`);
    }
  }
  const wallet = { ...current, matches, balance: current.balance + credits, owned: [...current.owned, ...unlocked] };
  save(key, wallet);
  return { wallet, credits, unlocked };
}
