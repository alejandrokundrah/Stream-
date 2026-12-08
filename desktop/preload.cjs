const { contextBridge, ipcRenderer } = require("electron");

// The one door between the page and the desktop features (native player, downloads).
contextBridge.exposeInMainWorld("streamDesktop", {
  call: (plugin, method, args) => ipcRenderer.invoke("desktop:call", plugin, method, args),
});
