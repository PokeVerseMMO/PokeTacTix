const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("desktopCosmetics", {
  token: base => ipcRenderer.invoke("cosmetic-wallet-token", base),
});
