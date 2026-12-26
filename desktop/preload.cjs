const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('counterStatus', {
  watch(callback) {
    const update = (_event, value) => callback(value);
    ipcRenderer.on('counter:status', update);
    ipcRenderer.send('counter:watch');
    return () => { ipcRenderer.removeListener('counter:status', update); };
  },
  print() { ipcRenderer.send('counter:print'); },
  history() { return ipcRenderer.invoke('counter:history'); },
  reconnect() { ipcRenderer.send('counter:reconnect'); },
});

contextBridge.exposeInMainWorld('counterAccess', {
  submit: (pin, setup) => ipcRenderer.invoke('counter:access', pin, setup),
});

contextBridge.exposeInMainWorld('counterAuth', {
  isGoogleAvailable: () => ipcRenderer.invoke('counter:google-available'),
  googleSignIn: () => ipcRenderer.invoke('counter:google-auth'),
});
