const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
    selectPath: (options) => ipcRenderer.invoke('select-path', options),
    countMediaFiles: (folderPath) => ipcRenderer.invoke('count-media-files', folderPath),
    startProcessing: (args) => ipcRenderer.invoke('start-processing', args),
    startWashing: (args) => ipcRenderer.invoke('start-washing', args),
    onProcessLog: (callback) => ipcRenderer.on('process-log', (event, msg) => callback(msg)),
    onProcessProgress: (callback) => ipcRenderer.on('process-progress', (event, progress) => callback(progress)),
    
    // ✨ 更改：不再自己读硬件，而是去呼叫主进程帮忙！
    getMachineId: () => ipcRenderer.invoke('get-machine-id')
});