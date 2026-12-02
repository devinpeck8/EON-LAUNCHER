const { contextBridge, ipcRenderer } = require("electron");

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
