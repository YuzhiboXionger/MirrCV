import React from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import App from './App'
import ErrorBoundary from './components/ErrorBoundary'
import { initTheme } from './lib/theme'
import './styles/app.css'

// 先用上次缓存的主题渲染，避免异步读取设置造成的闪白
initTheme()

// 兜底捕获边界之外的异常（事件回调、异步任务），只记录堆栈
window.addEventListener('error', (event) => {
  window.api?.log?.rendererError?.({
    message: String(event.message || 'window error').slice(0, 2000),
    stack: String(event.error?.stack || '').slice(0, 8000)
  })
})
window.addEventListener('unhandledrejection', (event) => {
  const reason = event.reason
  window.api?.log?.rendererError?.({
    message: String(reason?.message || reason || 'unhandled rejection').slice(0, 2000),
    stack: String(reason?.stack || '').slice(0, 8000)
  })
})

// 生产环境走 file:// 加载，用 HashRouter 避免路径解析问题
createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary>
      <HashRouter>
        <App />
      </HashRouter>
    </ErrorBoundary>
  </React.StrictMode>
)
