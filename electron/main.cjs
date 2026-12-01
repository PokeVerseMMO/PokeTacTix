// Desktop shell: checks the "updates" branch of the GitHub repo for a newer game bundle (server + client + data),
// downloads only the files that changed, then starts the game server inside the app and opens the client.
const { app, BrowserWindow, Menu, ipcMain } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const crypto = require("node:crypto");

const REPO = process.env.POKETACTIX_REPO || "PokeVerseMMO/poketactix", BRANCH = process.env.POKETACTIX_BRANCH || "updates";
const RAW = process.env.POKETACTIX_RAW || `https://raw.githubusercontent.com/${REPO}/${BRANCH}/`;
const bundled = __dirname;
const sha1 = (file) => crypto.createHash("sha1").update(fs.readFileSync(file)).digest("hex");
const token = () => { // private repo: a read-only token in update-token.txt (next to the exe, or in the user data folder) or POKETACTIX_TOKEN
  if (process.env.POKETACTIX_TOKEN) return process.env.POKETACTIX_TOKEN.trim();
  for (const f of [path.join(path.dirname(process.execPath), "update-token.txt"), path.join(app.getPath("userData"), "update-token.txt")]) { try { return fs.readFileSync(f, "utf8").trim(); } catch {} }
  return "";
};
async function get(rel, ms) {
  const t = token(), res = await fetch(RAW + rel.split("/").map(encodeURIComponent).join("/") + "?t=" + Date.now(), { headers: t ? { Authorization: `token ${t}` } : {}, signal: AbortSignal.timeout(ms) });
  if (!res.ok) throw new Error(`${res.status} ${rel}`);
  return res;
}
function status(win, text) { try { win.setTitle("PokéTactix — " + text); win.loadURL("data:text/html," + encodeURIComponent(`<body style="margin:0;background:#160e2c;color:#e8e0ff;font:600 20px Segoe UI,sans-serif;display:flex;align-items:center;justify-content:center;height:100vh">${text}</body>`)); } catch {} }

// Returns the folder the game should run from (a full, up-to-date copy in the user data folder, or the bundled one).
async function resolveRoot(win) {
  const cur = path.join(app.getPath("userData"), "game");
  // a folder is only used when every file of its manifest is present and unchanged-size, so a half-finished update can never be loaded
  const complete = (dir) => { try { const m = JSON.parse(fs.readFileSync(path.join(dir, "version.json"), "utf8")); return Object.keys(m.files).every((rel) => fs.existsSync(path.join(dir, rel))); } catch { return false; } };
  let manifest;
  try { manifest = await (await get("version.json", 8000)).json(); } catch (e) { console.log("update check skipped:", e.message); const hint = /^40[134]/.test(e.message) ? "Update check failed (" + e.message.split(" ")[0] + "): put a read-only GitHub token in update-token.txt next to the exe, or make the repo public." : ""; if (hint) status(win, hint); return complete(cur) ? cur : bundled; }
  if (!manifest.files) return complete(cur) ? cur : bundled;
  const fileOk = (dir, rel, h) => { const f = path.join(dir, rel); try { return fs.existsSync(f) && sha1(f) === h; } catch { return false; } };
  const need = Object.entries(manifest.files).filter(([rel, h]) => !fileOk(cur, rel, h));
  if (!need.length && complete(cur)) return cur;
  const allBundled = need.every(([rel, h]) => fileOk(bundled, rel, h));
  if (allBundled && !fs.existsSync(cur)) return bundled; // fresh install already holds the newest version
  let n = 0;
  for (const [rel, h] of need) {
    if (++n % 20 === 0 || n === 1) status(win, `Updating… ${n} / ${need.length}`);
    const dest = path.join(cur, rel); fs.mkdirSync(path.dirname(dest), { recursive: true });
    let buf;
    if (fileOk(bundled, rel, h)) buf = fs.readFileSync(path.join(bundled, rel)); // already shipped inside the app
    else {
      let err;
      for (let tries = 0; tries < 4 && !buf; tries++) {
        try { const got = Buffer.from(await (await get(rel, 60000)).arrayBuffer()); if (crypto.createHash("sha1").update(got).digest("hex") !== h) throw new Error("checksum mismatch " + rel); buf = got; }
        catch (e) { err = e; await new Promise((r) => setTimeout(r, 400 * (tries + 1) ** 2)); }
      }
      if (!buf) throw err;
    }
    fs.writeFileSync(dest + ".part", buf); fs.renameSync(dest + ".part", dest);
  }
  const keep = new Set(Object.keys(manifest.files)); // drop files that no longer exist in the game
  const walk = (d, base) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const rel = base ? base + "/" + f.name : f.name; if (f.isDirectory()) walk(path.join(d, f.name), rel); else if (!keep.has(rel) && !["main.cjs", "package.json"].includes(rel) && !rel.endsWith(".part") && rel !== "update-token.txt") fs.rmSync(path.join(d, f.name), { force: true }); } };
  try { walk(cur, ""); } catch {}
  fs.writeFileSync(path.join(cur, "version.json"), JSON.stringify(manifest));
  return complete(cur) ? cur : bundled;
}

let server, cosmeticIdentity;
ipcMain.handle("cosmetic-wallet-token", (event, base) => {
  const local = `http://localhost:${server?.port}`;
  if (!server || !event.senderFrame?.url.startsWith(`${local}/`) || typeof base !== "string") throw new Error("Wallet unavailable.");
  const target = new URL(base);
  if (!["http:", "https:"].includes(target.protocol) || target.origin !== base) throw new Error("Invalid game server.");
  if (!cosmeticIdentity) {
    const identityPath = path.join(app.getPath("userData"), "cosmetic-identity");
    try { fs.writeFileSync(identityPath, crypto.randomBytes(32), { flag: "wx", mode: 0o600 }); }
    catch (e) { if (e.code !== "EEXIST") throw e; }
    cosmeticIdentity = fs.readFileSync(identityPath);
  }
  return crypto.createHmac("sha256", cosmeticIdentity).update(base === local ? "local" : target.origin).digest("hex");
});

async function createWindow() {
  Menu.setApplicationMenu(null);
  const win = new BrowserWindow({ width: 1280, height: 720, minWidth: 960, minHeight: 540, backgroundColor: "#160e2c", title: "PokéTactix", autoHideMenuBar: true, webPreferences: { preload: path.join(bundled, "preload.cjs") } });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  status(win, "Checking for updates…");
  let root = bundled;
  try { root = await resolveRoot(win); } catch (e) { console.log("update failed:", e.message); root = bundled; }
  process.env.AUTOCHESS_ROOT = root; process.env.AUTOCHESS_RUN = "0";
  process.env.AUTOCHESS_COSMETICS_SAVE ??= path.join(app.getPath("userData"), "cosmetic-wallets.json");
  let ver = ""; try { ver = JSON.parse(fs.readFileSync(path.join(root, "version.json"), "utf8")).version || ""; } catch {}
  try { server = await require(path.join(root, "server.cjs")).startServer(0); } catch (e) { if (root !== bundled) { process.env.AUTOCHESS_ROOT = bundled; server = await require(path.join(bundled, "server.cjs")).startServer(0); } else throw e; }
  win.setTitle("PokéTactix" + (ver ? " · build " + ver : ""));
  win.loadURL(`http://localhost:${server.port}/`);
}
app.whenReady().then(createWindow);
app.on("window-all-closed", () => { try { server && server.close(); } catch {} app.quit(); });
module.exports.resolveRoot = resolveRoot;
