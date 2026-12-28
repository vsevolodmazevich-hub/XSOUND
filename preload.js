// preload.js — мост renderer ↔ main (contextIsolation включён).
// Единственная функция для страницы: toggleManta() — просит главный
// процесс показать/скрыть боковые копии окна («Манта»).

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('xsound', {
  toggleManta: () => ipcRenderer.send('manta:toggle'),
});