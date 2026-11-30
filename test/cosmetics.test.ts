import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { STARTING_CREDITS, MATCH_CREDITS, TOP_FOUR_CREDITS, WIN_CREDITS } from "../client/cosmetic-catalog.js";
import { cosmeticWalletKey } from "../server/cosmetic-wallet.ts";
import { Room } from "../server/room.ts";
import { startServer } from "../server/server.ts";

test("cosmetic ownership, atomic purchases, and match rewards survive the lobby flow", async () => {
  const dir = await mkdtemp(join(tmpdir(), "poketactix-cosmetics-"));
  process.env.AUTOCHESS_SAVE = join(dir, "profiles.json");
  process.env.AUTOCHESS_COSMETICS_SAVE = join(dir, "wallets.json");
  const server = await startServer(0);
  const token = randomBytes(32).toString("hex"), other = randomBytes(32).toString("hex");
  const url = `http://localhost:${server.port}/api/cosmetics`;
  async function request(action?: object, auth = token) {
    const response = await fetch(url, {
      method: action ? "POST" : "GET", body: action ? JSON.stringify(action) : undefined,
      headers: { Authorization: `Bearer ${auth}`, "Content-Type": "application/json" },
    });
    return { status: response.status, ...await response.json() };
  }
  try {
    assert.equal((await request(undefined, "invalid")).status, 401);
    assert.equal((await request()).wallet.balance, STARTING_CREDITS);
    assert.equal((await request({ type: "equip", selections: { frame: "gilded", effect: "standard" } })).status, 409);
    assert.deepEqual((await request()).wallet.equipped, {});
    assert.equal((await request({ type: "purchase", category: "frame", id: "blossom" })).status, 409);
    assert.equal((await request({ type: "purchase", category: "arena", id: "moon" })).status, 409);
    const buy = { type: "purchase", category: "frame", id: "gilded", price: 0 };
    const receipts = await Promise.all([request(buy), request(buy)]);
    assert.equal(receipts.filter(receipt => receipt.purchased).length, 1);
    assert.equal(receipts[0].wallet.balance, STARTING_CREDITS - 80);
    assert.deepEqual(receipts[1].wallet.owned, ["frame/gilded"]);
    assert.equal((await request({ type: "equip", selections: { frame: "gilded", effect: "standard" } })).status, 200);
    assert.equal((await request(undefined, other)).wallet.balance, STARTING_CREDITS);
    assert.equal((await request({ type: "equip", selections: { frame: "gilded" } }, other)).status, 409);

    const packets: any[] = [];
    const conn = { send(packet: unknown) { packets.push(packet); }, close() {} };
    const shortMatch = new Room("short-match");
    const key = cosmeticWalletKey(token)!;
    shortMatch.join("Same name", "Blue", conn, key);
    shortMatch.finish();
    assert.equal(packets.at(-1).cosmeticReward, undefined);
    const match = new Room("qualifying-match");
    match.join("Same name", "Blue", conn, key);
    const rival = match.join("Same name", "Red", { send() {}, close() {} }, cosmeticWalletKey(other))!;
    rival.placement = 2;
    assert.equal(packets.at(-1).players[0].cosmetics.frame, "gilded");
    assert.equal(packets.at(-1).players[1].cosmetics.frame, "standard");
    match.match.round = 3;
    match.finish();
    match.finish();
    const reward = packets.at(-1).cosmeticReward;
    assert.equal(reward.credits, MATCH_CREDITS + TOP_FOUR_CREDITS + WIN_CREDITS);
    assert.deepEqual(reward.unlocked, ["frame/blossom"]);
    assert.equal(reward.wallet.matches, 1);
    assert.deepEqual((await request()).wallet, reward.wallet);
    const saved = JSON.parse(await readFile(process.env.AUTOCHESS_COSMETICS_SAVE, "utf8"));
    assert.deepEqual(saved[key], reward.wallet);
    assert.equal(saved[token], undefined);
  } finally {
    server.close();
    await rm(dir, { recursive: true, force: true });
  }
});
