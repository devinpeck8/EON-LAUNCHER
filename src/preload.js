const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("eonBuild", {
  download: () => ipcRenderer.invoke("build:download"),
  pickerRoots: () => ipcRenderer.invoke("build:picker-roots"),
  pickerList: (folderPath) => ipcRenderer.invoke("build:picker-list", folderPath),
  importFolder: (folderPath) => ipcRenderer.invoke("build:import-folder", folderPath),
  chooseAndImport: () => ipcRenderer.invoke("build:choose-and-import"),
  getImported: () => ipcRenderer.invoke("build:get-imported"),
  list: () => ipcRenderer.invoke("build:list"),
  select: (id) => ipcRenderer.invoke("build:select", id),
  remove: (id) => ipcRenderer.invoke("build:remove", id),
  play: () => ipcRenderer.invoke("build:play"),
  openLaunchLog: () => ipcRenderer.invoke("build:open-launch-log"),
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
