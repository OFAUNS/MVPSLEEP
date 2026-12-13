const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktopPetBridge', {
  setInteractive(interactive) {
    ipcRenderer.send('pet:set-interactive', Boolean(interactive));
  },
  openPool(url) {
    ipcRenderer.send('pet:open-pool', String(url || 'https://mvpsleep.vercel.app/'));
  },
  onCommand(handler) {
    if (typeof handler !== 'function') return;
    ipcRenderer.on('pet:command', (_ev, payload) => handler(payload));
  },
});
