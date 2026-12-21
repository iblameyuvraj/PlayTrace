const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("electronAPI", {
  isElectron: true,
  platform: process.platform,
  getSystemInfo: () => ipcRenderer.invoke("system:getInfo"),
  discoverApps: () => ipcRenderer.invoke("apps:discover"),
  pickCustomApp: () => ipcRenderer.invoke("apps:pickCustom"),
  resolveAppIcons: (targets) => ipcRenderer.invoke("apps:resolveIcons", targets),
  syncSelectedApps: (apps) => ipcRenderer.invoke("apps:syncSelected", apps),
  listRecordings: () => ipcRenderer.invoke("recordings:list"),
  openRecordingsFolder: (targetPath) =>
    ipcRenderer.invoke("recordings:openFolder", targetPath),
  openRecordingFile: (targetPath) =>
    ipcRenderer.invoke("recordings:openFile", targetPath),
  getSettings: () => ipcRenderer.invoke("settings:get"),
  updateSettings: (patch) => ipcRenderer.invoke("settings:update", patch),
  getConsent: () => ipcRenderer.invoke("consent:get"),
  acceptConsent: (options) => ipcRenderer.invoke("consent:accept", options),
  revokeConsent: () => ipcRenderer.invoke("consent:revoke"),
  getRecorderStatus: () => ipcRenderer.invoke("recorder:getStatus"),
  probeEncoder: (force = true) => ipcRenderer.invoke("recorder:probe", force),
  startTestRecording: () => ipcRenderer.invoke("recorder:startTest"),
  stopRecording: () => ipcRenderer.invoke("recorder:stop"),
  showMainWindow: () => ipcRenderer.invoke("window:showMain"),
  getOverlayEnabled: () => ipcRenderer.invoke("overlay:getEnabled"),
  setOverlayEnabled: (enabled) =>
    ipcRenderer.invoke("overlay:setEnabled", Boolean(enabled)),
  setOverlayExpanded: (expanded) =>
    ipcRenderer.invoke("overlay:setExpanded", Boolean(expanded)),
  overlayDragStart: () => ipcRenderer.send("overlay:dragStart"),
  overlayDragMove: (deltaY) => ipcRenderer.send("overlay:dragMove", deltaY),
  overlayDragEnd: () => ipcRenderer.send("overlay:dragEnd"),
  onOverlayExpanded: (callback) => {
    const handler = (_event, expanded) => callback(expanded);
    ipcRenderer.on("overlay:expanded", handler);
    return () => ipcRenderer.removeListener("overlay:expanded", handler);
  },
  onRecorderStatus: (callback) => {
    const handler = (_event, status) => callback(status);
    ipcRenderer.on("recorder:status", handler);
    return () => ipcRenderer.removeListener("recorder:status", handler);
  },
});
