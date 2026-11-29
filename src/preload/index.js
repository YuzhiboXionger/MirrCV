import { contextBridge, ipcRenderer } from 'electron'

// 渲染层唯一入口：只暴露白名单方法，不暴露 ipcRenderer 本身
contextBridge.exposeInMainWorld('api', {
  ping: () => ipcRenderer.invoke('app:ping'),
  settings: {
    load: () => ipcRenderer.invoke('settings:load'),
    set: (key, value) => ipcRenderer.invoke('settings:set', { key, value }),
    openDataDir: () => ipcRenderer.invoke('app:openDataDir')
  },
  secrets: {
    // 只允许写入与清除，明文永远不回传渲染层
    set: (provider, apiKey) => ipcRenderer.invoke('secrets:set', { provider, apiKey }),
    clear: (provider) => ipcRenderer.invoke('secrets:clear', { provider })
  }
})
