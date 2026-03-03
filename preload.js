const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('api', {
  loadState: () => ipcRenderer.invoke('state:load'),
  saveState: (state) => ipcRenderer.invoke('state:save', state),
  resetState: () => ipcRenderer.invoke('state:reset'),
  exportPdfAll: () => ipcRenderer.invoke('export:pdfAll'),
  exportPdf: (buildingId, buildingName) => ipcRenderer.invoke('export:pdf', { buildingId, buildingName }),
  exportOverview: () => ipcRenderer.invoke('export:overview'),
});
