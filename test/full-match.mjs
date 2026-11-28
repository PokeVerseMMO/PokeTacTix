// Plays a whole solo match through to the end in a real browser: every phase, card draw, combat, ceremony. Needs: PORT=8097 PREP_SECONDS=4 COMBAT_PAD_MS=1500 SPEED=8 SUPPLY_TURN_SECONDS=3 TEST_START_GOLD=80
import { chromium } from "/opt/npm-tools/node_modules/playwright/index.mjs";
const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--no-sandbox","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"] });
const p = await b.newPage({ viewport: { width: 1600, height: 900 } }); const errs = [];
p.on("pageerror", (e) => errs.push(String(e).slice(0, 200))); p.on("console", (m) => m.type() === "error" && errs.push("console: " + m.text().slice(0, 160)));
await p.addInitScript(() => { const W = WebSocket; window.__msgs = []; window.WebSocket = function (...a) { const w = new W(...a); w.addEventListener("message", (e) => { try { window.__msgs.push(JSON.parse(e.data).t); } catch {} }); return w; }; window.WebSocket.prototype = W.prototype; });
await p.goto("http://localhost:8097/"); await p.waitForSelector(".cmd", { state: "attached" }); await p.click("#solo");
await p.waitForSelector("#shop .card:not(.empty)", { timeout: 60000 });
const t0 = Date.now(); let last = "", seen = new Set(), shot = 0;
while (Date.now() - t0 < 520000) {
  const s = await p.evaluate(() => { const st = __ui.state; return st ? { ph: st.phase, r: st.round, hp: st.you.hp, alive: st.you.alive } : null; });
  if (!s) { await p.waitForTimeout(500); continue; }
  const key = s.ph + ":" + s.r; if (key !== last) { last = key; seen.add(s.ph); console.log(key, "hp", s.hp); }
  if (s.ph === "Finished") break;
  await p.evaluate(() => { for (let i = 0; i < 4; i++) document.querySelector("#shop .card:not(.empty)")?.click(); const u = __ui.state.you.units.filter((x) => x.col === null).slice(0, 6); u.forEach((x, i) => __ui.send({ a: "move", uid: x.uid, col: i % 6, row: 0 })); document.querySelector("#cardPanel .gcard, #cardPanel .card, #cardPanel button")?.click(); document.querySelector("#blessPanel .card, #blessPanel button")?.click(); document.querySelector("#supplyPanel .card, #supplyPanel button")?.click(); });
  await p.waitForTimeout(700);
}
const over = await p.waitForSelector("#over:not(.hidden)", { timeout: 90000 }).then(() => true).catch(() => false); await p.evaluate(() => document.querySelector("#shop .card")?.click()); await p.waitForTimeout(1500); console.log("game-over screen shown:", over, JSON.stringify(await p.evaluate(() => ({ screens: [...document.querySelectorAll(".screen:not(.hidden)")].map((x) => x.id), over: window.__msgs.filter((t) => t === "over").length })))); await p.waitForTimeout(4000); await p.screenshot({ path: "shots/full-end.png" });
const end = await p.evaluate(() => __ui.state.phase);
console.log("final phase:", end, "phases seen:", [...seen].join(","), "errors:", JSON.stringify(errs.slice(0, 6)));
process.exitCode = over && errs.length === 0 ? 0 : 1; await b.close();
