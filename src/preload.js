const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("eonBuild", {
  download: () => ipcRenderer.invoke("build:download"),
  import: () => ipcRenderer.invoke("build:import"),
  getImported: () => ipcRenderer.invoke("build:get-imported"),
  play: () => ipcRenderer.invoke("build:play"),
  openLaunchLog: () => ipcRenderer.invoke("build:open-launch-log"),
  onGuardProgress: (callback) => {
    if (typeof callback !== "function") return () => {};
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on("guard:progress", listener);
    return () => ipcRenderer.removeListener("guard:progress", listener);
  },
  onProgress: (callback) => {
    if (typeof callback !== "function") return () => {};
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on("build:progress", listener);
    return () => ipcRenderer.removeListener("build:progress", listener);
  }
});

contextBridge.exposeInMainWorld("eonAuth", {
  login: () => ipcRenderer.invoke("auth:login"),
  getSession: () => ipcRenderer.invoke("auth:get-session"),
  logout: () => ipcRenderer.invoke("auth:logout"),
  onState: (callback) => {
    if (typeof callback !== "function") return () => {};
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on("auth:state", listener);
    return () => ipcRenderer.removeListener("auth:state", listener);
  }
});

contextBridge.exposeInMainWorld("eonProfile", {
  get: () => ipcRenderer.invoke("profile:get"),
  saveLocker: (locker) => ipcRenderer.invoke("profile:save-locker", locker)
});

contextBridge.exposeInMainWorld("eonBackend", {
  status: () => ipcRenderer.invoke("backend:status")
});
