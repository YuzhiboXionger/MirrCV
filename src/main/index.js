import { app, BrowserWindow, Menu, ipcMain, nativeTheme, session } from 'electron'
import { join } from 'node:path'
import { DEV_CSP, PROD_CSP } from './csp'

// electron-vite 在 dev 模式注入该变量，指向 Vite dev server；生产环境为 undefined。
// 不用 app.isPackaged 判断开发态：直接以脚本方式运行 Electron 时它同样返回 true。
const rendererUrl = process.env.ELECTRON_RENDERER_URL
const isDev = Boolean(rendererUrl)

// 与 createWindow 里的 webPreferences 保持一致，用于在界面上自检安全基线
const SECURITY = {
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: true
}

function isLocalPage(url) {
  if (!url) return false
  if (url.startsWith('file://')) return true
  if (!rendererUrl) return false
  return url.startsWith(new URL(rendererUrl).origin)
}

/** 所有响应的 CSP 响应头，避免 Electron 安全告警，并作为渲染层 CSP 的第一道防线 */
function applyCsp() {
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [isDev ? DEV_CSP : PROD_CSP]
      }
    })
  })
}

/** 权限只放行本地页面的麦克风，其余一律拒绝 */
function applyPermissionPolicy() {
  const ses = session.defaultSession
  ses.setPermissionRequestHandler((_contents, permission, callback, details) => {
    callback(permission === 'media' && isLocalPage(details.requestingUrl))
  })
  ses.setPermissionCheckHandler((_contents, permission, requestingOrigin) => {
    return permission === 'media' && isLocalPage(requestingOrigin)
  })
}

/** 禁止新开窗口、禁止跳出本地页面、禁止 webview */
function applyNavigationPolicy() {
  app.on('web-contents-created', (_event, contents) => {
    contents.setWindowOpenHandler(() => ({ action: 'deny' }))

    contents.on('will-navigate', (event, url) => {
      if (!isLocalPage(url)) event.preventDefault()
    })

    contents.on('will-attach-webview', (event) => {
      event.preventDefault()
    })
  })
}

function registerIpc() {
  ipcMain.handle('app:ping', () => ({
    appVersion: app.getVersion(),
    electron: process.versions.electron,
    chromium: process.versions.chrome,
    node: process.versions.node,
    platform: `${process.platform} ${process.arch}`,
    security: SECURITY,
    timestamp: new Date().toISOString()
  }))
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1024,
    minHeight: 700,
    center: true,
    show: false,
    autoHideMenuBar: true,
    title: '模拟面试工具',
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0f1115' : '#f7f8fa',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false
    }
  })

  win.once('ready-to-show', () => win.show())

  if (rendererUrl) {
    win.loadURL(rendererUrl)
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null)
  applyCsp()
  applyPermissionPolicy()
  applyNavigationPolicy()
  registerIpc()
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
