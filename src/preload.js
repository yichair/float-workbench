'use strict';

const { contextBridge, ipcRenderer } = require('electron');

const invoke = (channel, payload) => ipcRenderer.invoke(channel, payload);

contextBridge.exposeInMainWorld('desktop', {
  loadState: () => invoke('store:load'),
  saveState: (state) => invoke('store:save', state),
  exportMarkdown: (options) => invoke('export:markdown', options),
  exportMarkdownText: (options) => invoke('export:markdownText', options),
  copyMarkdown: (options) => invoke('export:clipboard', options),
  togglePanel: () => invoke('app:togglePanel'),
  hidePanel: () => invoke('app:hidePanel'),
  openFullWindow: () => invoke('app:openFullWindow'),
  closeFullWindow: () => invoke('app:closeFullWindow'),
  onStateUpdated: (cb) => {
    const listener = () => cb();
    ipcRenderer.on('state:updated', listener);
    return () => ipcRenderer.removeListener('state:updated', listener);
  },
  setShortcuts: (payload) => invoke('settings:setShortcuts', payload),
  getMeta: () => invoke('app:meta'),
  ballDragStart: () => invoke('ball:drag-start'),
  ballDragMove: () => invoke('ball:drag-move'),
  ballDragEnd: (pos) => invoke('ball:drag-end', pos),
  ballToggle: () => invoke('app:togglePanel'),
  ballQuit: () => invoke('app:quit'),
  ballResetPosition: () => invoke('ball:reset-position'),
  panelDragStart: () => invoke('panel:drag-start'),
  panelDragMove: () => invoke('panel:drag-move'),
  panelDragEnd: () => invoke('panel:drag-end'),
});
