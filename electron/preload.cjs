const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("electronAPI", {
  isElectron: true,
  platform: process.platform,
  getSystemInfo: () => ipcRenderer.invoke("system:getInfo"),
  discoverApps: () => ipcRenderer.invoke("apps:discover"),
  pickCustomApp: () => ipcRenderer.invoke("apps:pickCustom"),
  resolveAppIcons: (targets) => ipcRenderer.invoke("apps:resolveIcons", targets),
  listRecordings: () => ipcRenderer.invoke("recordings:list"),
  openRecordingsFolder: (targetPath) =>
    ipcRenderer.invoke("recordings:openFolder", targetPath),
});
