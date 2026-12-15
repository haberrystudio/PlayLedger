const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('counterStatus', {
  watch(callback) {
    const update = (_event, value) => callback(value);
    ipcRenderer.on('counter:status', update);
    ipcRenderer.send('counter:watch');
    return () => { ipcRenderer.removeListener('counter:status', update); };
  },
  history() { return ipcRenderer.invoke('counter:history'); },
  reconnect() { ipcRenderer.send('counter:reconnect'); },
});
