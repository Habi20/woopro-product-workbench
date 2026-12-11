const {contextBridge,ipcRenderer} = require('electron');
contextBridge.exposeInMainWorld('assistedEntry',{
  preview: (listing,keepWordPressSizes)=>ipcRenderer.invoke('assisted-entry:preview',listing,keepWordPressSizes),
  confirm: id=>ipcRenderer.invoke('assisted-entry:confirm',id),
  inspect: ()=>ipcRenderer.invoke('assisted-entry:inspect'),
  probeSession: ()=>ipcRenderer.invoke('assisted-entry:session-probe'),
  previewSizes: sizes=>ipcRenderer.invoke('assisted-entry:preview-sizes',sizes),
  confirmSizes: id=>ipcRenderer.invoke('assisted-entry:confirm-sizes',id),
  copyText: text=>ipcRenderer.invoke('workbench:copy-text',text),
});
