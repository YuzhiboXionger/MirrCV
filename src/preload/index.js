import { contextBridge, ipcRenderer } from 'electron'

/**
 * 渲染层唯一入口：只暴露白名单方法，不暴露 ipcRenderer 本身。
 * 事件类通道统一为 ai:event，payload 携带 requestId，渲染层自行过滤。
 */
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
  },
  ai: {
    testConnection: (payload) => ipcRenderer.invoke('ai:testConnection', payload),
    generate: (payload) => ipcRenderer.invoke('ai:generate', payload),
    cancel: (requestId) => ipcRenderer.invoke('ai:cancel', { requestId }),
    generateFromJd: (payload) => ipcRenderer.invoke('ai:generateFromJd', payload),
    cancelJd: (requestId) => ipcRenderer.invoke('ai:cancelJd', { requestId }),
    pickJdFile: () => ipcRenderer.invoke('ai:pickJdFile'),
    followup: (payload) => ipcRenderer.invoke('ai:followup', payload),
    cancelFollowup: (requestId) => ipcRenderer.invoke('ai:followupCancel', { requestId }),
    // 返回取消订阅函数，避免组件反复挂载后事件泄漏
    onEvent: (callback) => {
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on('ai:event', listener)
      return () => ipcRenderer.removeListener('ai:event', listener)
    }
  },
  voice: {
    test: (payload) => ipcRenderer.invoke('voice:test', payload || {}),
    start: (requestId) => ipcRenderer.invoke('voice:start', { requestId }),
    // 音频帧单向发送，避免每 40ms 一次 invoke 的回包开销
    audio: (requestId, chunk) => ipcRenderer.send('voice:audio', { requestId, chunk }),
    stop: (requestId) => ipcRenderer.invoke('voice:stop', { requestId }),
    cancel: (requestId) => ipcRenderer.invoke('voice:cancel', { requestId }),
    onEvent: (callback) => {
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on('voice:event', listener)
      return () => ipcRenderer.removeListener('voice:event', listener)
    }
  },
  questions: {
    list: (filter) => ipcRenderer.invoke('questions:list', filter),
    get: (id) => ipcRenderer.invoke('questions:get', { id }),
    create: (payload) => ipcRenderer.invoke('questions:create', payload),
    update: (payload) => ipcRenderer.invoke('questions:update', payload),
    remove: (id) => ipcRenderer.invoke('questions:remove', { id }),
    setStatus: (id, status) => ipcRenderer.invoke('questions:setStatus', { id, status }),
    toggleFavorite: (id) => ipcRenderer.invoke('questions:toggleFavorite', { id }),
    tags: () => ipcRenderer.invoke('questions:tags'),
    importPreview: () => ipcRenderer.invoke('questions:importPreview'),
    importCommit: (payload) => ipcRenderer.invoke('questions:importCommit', payload),
    exportFile: () => ipcRenderer.invoke('questions:export'),
    findDuplicates: () => ipcRenderer.invoke('questions:findDuplicates'),
    scoreQuality: (payload) => ipcRenderer.invoke('questions:scoreQuality', payload),
    removeDuplicates: (payload) => ipcRenderer.invoke('questions:removeDuplicates', payload)
  },
  sessions: {
    compose: (payload) => ipcRenderer.invoke('sessions:compose', payload),
    current: () => ipcRenderer.invoke('sessions:current'),
    get: (id) => ipcRenderer.invoke('sessions:get', { id }),
    saveAnswer: (payload) => ipcRenderer.invoke('sessions:saveAnswer', payload),
    finish: (id) => ipcRenderer.invoke('sessions:finish', { id }),
    setTimer: (id, enabled) => ipcRenderer.invoke('sessions:setTimer', { id, enabled }),
    setResume: (id, resumeId) => ipcRenderer.invoke('sessions:setResume', { id, resumeId }),
    list: (payload) => ipcRenderer.invoke('sessions:list', payload),
    remove: (id) => ipcRenderer.invoke('sessions:remove', { id })
  },
  resumes: {
    pickFile: () => ipcRenderer.invoke('resume:pickFile'),
    extract: (payload) => ipcRenderer.invoke('resume:extract', payload),
    list: () => ipcRenderer.invoke('resume:list'),
    get: (id) => ipcRenderer.invoke('resume:get', { id }),
    create: (payload) => ipcRenderer.invoke('resume:create', payload),
    update: (payload) => ipcRenderer.invoke('resume:update', payload),
    remove: (id) => ipcRenderer.invoke('resume:remove', { id }),
    listMatches: (resumeId) => ipcRenderer.invoke('resume:listMatches', { resumeId }),
    matchJd: (payload) => ipcRenderer.invoke('resume:matchJd', payload)
  },
  review: {
    saveSelf: (payload) => ipcRenderer.invoke('review:saveSelf', payload),
    scoreItem: (payload) => ipcRenderer.invoke('review:scoreItem', payload),
    summarize: (payload) => ipcRenderer.invoke('review:summarize', payload),
    exportReport: (payload) => ipcRenderer.invoke('review:export', payload)
  },
  templates: {
    list: () => ipcRenderer.invoke('templates:list'),
    create: (payload) => ipcRenderer.invoke('templates:create', payload),
    remove: (id) => ipcRenderer.invoke('templates:remove', { id })
  },
  plans: {
    list: () => ipcRenderer.invoke('plans:list'),
    create: (payload) => ipcRenderer.invoke('plans:create', payload),
    remove: (id) => ipcRenderer.invoke('plans:remove', { id }),
    setDayDone: (id, date, done) => ipcRenderer.invoke('plans:setDayDone', { id, date, done })
  },
  stats: {
    overview: (range) => ipcRenderer.invoke('stats:overview', { range })
  },
  backup: {
    status: () => ipcRenderer.invoke('backup:status'),
    export: () => ipcRenderer.invoke('backup:export'),
    chooseImport: () => ipcRenderer.invoke('backup:chooseImport'),
    restore: () => ipcRenderer.invoke('backup:restore')
  },
  log: {
    rendererError: (payload) => ipcRenderer.invoke('log:rendererError', payload)
  }
})
