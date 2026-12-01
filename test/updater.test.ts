import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { createHash } from "node:crypto";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
const require = createRequire(import.meta.url);
const sha = (b: string) => createHash("sha1").update(b).digest("hex");
const put = (root: string, rel: string, body: string) => { mkdirSync(dirname(join(root, rel)), { recursive: true }); writeFileSync(join(root, rel), body); };

// load electron/main.cjs with a stubbed "electron" module and a fake app data folder
function load(userData: string, raw: string) {
  const Module = require("node:module");
  const orig = Module._load;
  Module._load = function (req: string, ...rest: any[]) {
    if (req === "electron") return { app: { getPath: () => userData, whenReady: () => ({ then() {} }), on() {} }, BrowserWindow: class {}, Menu: {}, ipcMain: { handle() {} } };
    return orig.call(this, req, ...rest);
  };
  process.env.POKETACTIX_RAW = raw;
  const path = require.resolve("../electron/main.cjs"); delete require.cache[path];
  const m = require(path); Module._load = orig; return m;
}
const win = { setTitle() {}, loadURL() {} };

test("update resume: a half-finished game folder is completed, never loaded as-is", async () => {
  const files: Record<string, string> = { "server.cjs": "S1", "client/index.html": "H1", "client/a.js": "A1", "client/loadout-bench.css": "CSS1" };
  const manifest = { version: "t1", files: Object.fromEntries(Object.entries(files).map(([k, v]) => [k, sha(v)])) };
  const srv = createServer((q, r) => { const rel = decodeURIComponent((q.url || "").split("?")[0].slice(1)); if (rel === "version.json") return r.end(JSON.stringify(manifest)); if (files[rel] !== undefined) return r.end(files[rel]); r.writeHead(404); r.end(); });
  await new Promise<void>((ok) => srv.listen(0, ok)); const port = (srv.address() as any).port;
  const base = mkdtempSync(join(tmpdir(), "upd-"));
  // bundled root of the installed exe holds the newest version; main.cjs itself lives in electron/ so we mimic via a copy
  const m = load(join(base, "ud"), `http://localhost:${port}/`);
  // the game folder from an older update lacks two newer files and has a stale one
  const cur = join(base, "ud", "game"); put(cur, "server.cjs", "S1"); put(cur, "client/index.html", "H-old"); put(cur, "client/a.js", "A1");
  const root = await m.resolveRoot(win);
  assert.equal(root, cur);
  for (const [rel, body] of Object.entries(files)) assert.equal(readFileSync(join(cur, rel), "utf8"), body, rel);
  assert.ok(existsSync(join(cur, "version.json")));
  srv.close();
});

test("update failure falls back to the app's own files, not a partial folder", async () => {
  const srv = createServer((q, r) => { r.writeHead(500); r.end(); });
  await new Promise<void>((ok) => srv.listen(0, ok)); const port = (srv.address() as any).port;
  const base = mkdtempSync(join(tmpdir(), "upd-"));
  const m = load(join(base, "ud"), `http://localhost:${port}/`);
  const cur = join(base, "ud", "game"); put(cur, "server.cjs", "S1");
  const root = await m.resolveRoot(win);
  assert.notEqual(root, cur);
  srv.close();
});
