// Ponte segura entre a tela inicial e o processo principal do aplicativo.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("ninaDesktop", {
  savePanelUrl: (url) => ipcRenderer.invoke("nina:save-url", url),
  getPanelUrl: () => ipcRenderer.invoke("nina:get-url"),
});
