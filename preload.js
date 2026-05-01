const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('captchala', {
  getSdkInfo: () => ipcRenderer.invoke('get-sdk-info'),
  verify: (options) => ipcRenderer.invoke('verify', options),
  onStatus: (callback) => ipcRenderer.on('captcha-status', (_, msg) => callback(msg)),
});
