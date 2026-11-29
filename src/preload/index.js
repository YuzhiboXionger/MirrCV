import { contextBridge, ipcRenderer } from 'electron'

// 渲染层唯一入口：只暴露白名单方法，不暴露 ipcRenderer 本身
contextBridge.exposeInMainWorld('api', {
  ping: () => ipcRenderer.invoke('app:ping')
})
