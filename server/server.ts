import { STAGE_LEN } from "./supply.ts";
// HTTP (serves the client) + WebSocket matchmaking and game traffic.
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFile, readdir } from "node:fs/promises";
import { readdirSync } from "node:fs";
import { join, extname, normalize } from "node:path";
import { WebSocketServer, type WebSocket } from "ws";
import { CLIENT_ROSTER, ENEMIES, ITEM_LIST, TYPE_ITEMS, CRYSTALS, TRANSFER_ITEMS, SPECIAL_ITEMS, STONES, RULES, ROOT, GOGO } from "./data.ts";
import { Room } from "./room.ts";
import { getProfile, rankInfo } from "./profiles.ts";
import { cosmeticWalletKey, equipCosmetics, getCosmeticWallet, purchaseCosmetic } from "./cosmetic-wallet.ts";

const root = ROOT;
const MIME: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".webp": "image/webp", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".ogg": "audio/ogg" };
const configuredFill = Number(process.env.FILL_SECONDS ?? 15);
const FILL_SECONDS = Number.isFinite(configuredFill) ? Math.max(0, configuredFill) : 15;

async function serveCosmeticWallet(req: IncomingMessage, res: ServerResponse) {
  const send = (status: number, data?: unknown) => {
    res.writeHead(status, {
      "content-type": "application/json", "cache-control": "no-store", "access-control-allow-origin": "*",
      "access-control-allow-methods": "GET, POST, OPTIONS", "access-control-allow-headers": "Authorization, Content-Type",
    });
    res.end(data === undefined ? undefined : JSON.stringify(data));
  };
  if (req.method === "OPTIONS") return send(204);
  if (req.method !== "GET" && req.method !== "POST") return send(405, { error: "Method unavailable." });
  const key = cosmeticWalletKey(/^Bearer (.+)$/.exec(req.headers.authorization ?? "")?.[1]);
  if (!key) return send(401, { error: "Cosmetic wallet unavailable." });
  try {
    if (req.method === "GET") return send(200, { wallet: getCosmeticWallet(key) });
    let body = "", tooLarge = false;
    req.setEncoding("utf8");
    for await (const chunk of req) {
      if (!tooLarge) body += chunk;
      if (body.length > 2048) tooLarge = true;
    }
    if (tooLarge) return send(413, { error: "Request too large." });
    let action;
    try { action = JSON.parse(body); } catch { return send(400, { error: "Invalid cosmetic request." }); }
    if (action?.type === "purchase" && typeof action.category === "string" && typeof action.id === "string") {
      const result = purchaseCosmetic(key, action.category, action.id);
      return send(result.status ?? 200, result);
    }
    if (action?.type === "equip" && action.selections && typeof action.selections === "object" && !Array.isArray(action.selections)) {
      const result = equipCosmetics(key, action.selections);
      return send(result.status ?? 200, result);
    }
    send(400, { error: "Invalid cosmetic request." });
  } catch (e) {
    console.warn("cosmetic wallet request failed:", (e as Error).message);
    send(503, { error: "The cosmetic wallet is temporarily unavailable." });
  }
}

export function startServer(port = Number(process.env.PORT ?? 8080)) {
  const http = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://x");
    let path = url.pathname === "/" ? "/index.html" : decodeURIComponent(url.pathname);
    if (path === "/api/cosmetics") return serveCosmeticWallet(req, res);
    if (path === "/data.json") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ abilityIcons: (() => { try { return readdirSync(join(ROOT, "client/art/ui/abilities")).map((f) => f.replace(/\.png$/, "")); } catch { return []; } })(), roster: CLIENT_ROSTER, items: [...ITEM_LIST.map((i: any) => ({ ...i, cat: "Regular" })), ...TYPE_ITEMS.map((i: any) => ({ ...i, cat: "Synergy Exclusive" })), ...CRYSTALS.map((i: any) => ({ ...i, cat: "Magic Crystal" })), ...[...TRANSFER_ITEMS, ...STONES, ...SPECIAL_ITEMS].map((i: any) => ({ ...i, cat: "Special" }))], gogoCards: GOGO.cards.map((c: any) => ({ id: c.id, name: c.name, rarity: c.rarity, text: c.text, icon: c.icon })), economy: RULES.economy, xpTable: RULES.xpToLevel, synergies: RULES.synergies, enemies: Object.values(ENEMIES).map((u: any) => ({ id: u.id, name: u.name, faction: u.faction, role: u.role, tier: u.tier, health: u.health, attack: u.attack, range: u.range, ability: u.ability, description: u.description, armor: u.armor, mr: u.mr, speed: u.speed, crit: u.crit, maxMana: u.maxMana, startMana: u.startMana, npc: true, boss: u.enemyClass === "boss" })), rules: { startHealth: RULES.startHealth, gogoNames: GOGO.rarityNames, gogoRounds: GOGO.rounds, npcInterval: RULES.npcInterval, dmgTable: RULES.damage.table, stageLen: STAGE_LEN, xpBuyGold: RULES.economy.xpBuyGold, xpBuyAmount: RULES.economy.xpBuyAmount, factions: RULES.factions, cols: RULES.cols, factionNames: RULES.factionNames, factionColors: RULES.factionColors, traitDescriptions: RULES.traitDescriptions, commanders: RULES.commanders, maxLevel: RULES.maxLevel, shopSize: RULES.shopSize, benchSize: RULES.benchSize } }));
      return;
    }
    if (path === "/api/art") {
      const out: string[] = [];
      const walk = async (dir: string, rel: string) => {
        let entries: import("node:fs").Dirent[] = [];
        try { entries = await readdir(dir, { withFileTypes: true }); } catch { return; }
        for (const e of entries) e.isDirectory() ? await walk(join(dir, e.name), rel + e.name + "/") : /\.(png|webp|jpg|jpeg)$/i.test(e.name) && out.push(rel + e.name);
      };
      await walk(join(root, "client", "art"), "");
      res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
      res.end(JSON.stringify({ files: out }));
      return;
    }
    if (path === "/api/profile") {
      const name = String(url.searchParams.get("name") ?? "").slice(0, 20);
      const p = name ? getProfile(name) : null;
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(p ? { name: p.name, matches: p.matches, wins: p.wins, best: p.best, ...rankInfo(p.rp) } : {}));
      return;
    }
    const file = normalize(join(root, "client", path));
    if (!file.startsWith(join(root, "client"))) { res.writeHead(403); res.end(); return; }
    try {
      const body = await readFile(file);
      res.writeHead(200, { "content-type": MIME[extname(file)] ?? "application/octet-stream" });
      res.end(body);
    } catch { res.writeHead(404); res.end("not found"); }
  });

  const wss = new WebSocketServer({ server: http });
  const rooms = new Set<Room>();
  let waiting: Room | null = null, waitTimer: ReturnType<typeof setTimeout> | null = null, nextId = 1;

  const makeRoom = (ranked = false) => {
    const room = new Room(`room-${nextId++}`);
    room.ranked = ranked;
    rooms.add(room);
    room.onFinish = () => setTimeout(() => rooms.delete(room), 60_000);
    return room;
  };
  const takeWaiting = () => {
    if (waitTimer) clearTimeout(waitTimer);
    waitTimer = null;
    const room = waiting;
    waiting = null;
    return room;
  };
  const startWaiting = () => takeWaiting()?.start();

  wss.on("connection", (ws: WebSocket) => {
    let room: Room | null = null, me: any = null;
    const conn = { send: (m: unknown) => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(m)); }, close: () => ws.close() };
    ws.on("message", (raw) => {
      let msg: any;
      try { msg = JSON.parse(String(raw)); } catch { return; }
      if (msg.t === "join" && !room) {
        const name = String(msg.name ?? "Player").slice(0, 20) || "Player";
        const commander = RULES.commanders.some((c) => c.id === msg.commander) ? msg.commander : "Blue";
        const wallet = cosmeticWalletKey(msg.cosmeticToken);
        if (msg.mode === "solo") {
          room = makeRoom();
          const p = room.join(name, commander, conn, wallet);
          me = p;
          room.difficulty = ["Beginner", "Intermediate", "Hard"].includes(msg.difficulty) ? msg.difficulty : "Intermediate";
          room.start();
        } else {
          if (!waiting) {
            waiting = makeRoom(true);
            waiting.lobbyClock = { endsAt: Date.now() + FILL_SECONDS * 1000, duration: FILL_SECONDS };
            waitTimer = setTimeout(startWaiting, FILL_SECONDS * 1000);
          }
          room = waiting;
          const p = room.join(name, commander, conn, wallet);
          me = p;
          if (!room.open) startWaiting();
        }
      } else if (msg.t === "avatar" && room && room.started && me) {
        room.setAvatar(room.match.players.indexOf(me), msg);
      } else if (msg.t === "watch" && room && room.started && me) {
        room.watch(room.match.players.indexOf(me), Number(msg.seat));
      } else if (msg.t === "act" && room && room.started) {
        room.handle(room.match.players.indexOf(me), msg.action);
      }
    });
    ws.on("close", () => {
      if (!room || !me) return;
      room.leave(room.match.players.indexOf(me));
      if (room === waiting && room.conns.size === 0) {
        takeWaiting();
        rooms.delete(room);
      }
    });
  });

  return new Promise<{ port: number; close(): void }>((resolve) => {
    http.listen(port, () => {
      const addr = http.address();
      const actual = typeof addr === "object" && addr ? addr.port : port;
      resolve({ port: actual, close() { takeWaiting(); wss.close(); http.close(); } });
    });
  });
}

if (process.env.AUTOCHESS_RUN !== "0" && process.argv[1] && /server\.(ts|cjs)$/.test(process.argv[1])) {
  startServer().then((s) => console.log(`Anime AutoChess server on http://localhost:${s.port}`));
}
