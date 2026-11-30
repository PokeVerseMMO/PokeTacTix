import { COSMETIC_CATALOG, ownsCosmetic } from "./cosmetic-catalog.js";

function browserToken(base) {
  const key = `cosmeticWallet:${base}`;
  const stored = localStorage.getItem(key);
  if (/^[a-f0-9]{64}$/.test(stored ?? "")) return stored;
  const token = Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, "0")).join("");
  localStorage.setItem(key, token);
  return token;
}

export function createCosmeticWallet(getBase) {
  const listeners = new Set();
  const notify = () => listeners.forEach(listener => listener());
  let base, token, wallet, pending, error = "";

  function origin() {
    try { return new URL(getBase()).origin; } catch { return null; }
  }

  function refresh() {
    const nextBase = origin();
    if (nextBase === base && pending) return pending;
    if (nextBase !== base) {
      base = nextBase;
      wallet = token = null;
    }
    return request(null);
  }

  function request(action) {
    const requestedBase = base;
    const operation = (async () => {
      if (!requestedBase) throw new Error("Invalid game server.");
      const auth = token ?? (window.desktopCosmetics
        ? await window.desktopCosmetics.token(requestedBase)
        : browserToken(requestedBase));
      const headers = { Authorization: `Bearer ${auth}` };
      if (action) headers["Content-Type"] = "application/json";
      const response = await fetch(`${requestedBase}/api/cosmetics`, {
        headers, method: action ? "POST" : "GET", body: action ? JSON.stringify(action) : undefined,
        cache: "no-store", signal: AbortSignal.timeout(5000),
      });
      const result = await response.json();
      if (operation === pending && result.wallet) {
        token = auth;
        wallet = result.wallet;
      }
      if (!response.ok || !result.wallet) throw new Error(result.error || "Could not reach the cosmetic wallet.");
      return result;
    })().catch(failure => {
      if (operation === pending) error = action ? (failure instanceof SyntaxError ? "Could not save the cosmetic change." : failure.message) : "Could not reach the cosmetic wallet.";
      return null;
    }).finally(() => {
      if (operation === pending) { pending = null; notify(); }
    });
    error = "";
    pending = operation;
    notify();
    return operation;
  }

  function change(action) {
    return pending || !wallet || origin() !== base ? Promise.resolve(null) : request(action);
  }

  return {
    refresh,
    subscribe(listener) { listeners.add(listener); },
    get data() { return wallet; },
    get busy() { return !!pending; },
    get error() { return error; },
    get token() { return origin() === base ? token : null; },
    owns(category, id) { return ownsCosmetic(wallet, category, id); },
    equipped(category) {
      const id = wallet?.equipped[category];
      return ownsCosmetic(wallet, category, id) ? id : COSMETIC_CATALOG[category].defaultId;
    },
    purchase(category, id) { return change({ type: "purchase", category, id }); },
    equip(selections) { return change({ type: "equip", selections }); },
    reward(result) {
      wallet = result.wallet;
      notify();
    },
  };
}
