import { app, BrowserWindow, Menu, nativeTheme, session } from 'electron'
import { join } from 'node:path'
import { DEV_CSP, PROD_CSP } from './csp'
import { closeDatabase, initDatabase, setDbInitError } from './db'
import { registerIpc } from './ipc'
import { installGlobalErrorHandlers, writeLog } from './logger'
import { runAutoBackupIfDue } from './services/backup'
import { ensureSeedQuestions } from './services/seed'

// 数据目录（%APPDATA%/MirrCV）由应用名决定，必须在任何 getPath 之前设定
app.setName('MirrCV')

// 主进程未捕获异常统一写日志，避免用户侧只剩一个静默退出的窗口
installGlobalErrorHandlers()

// electron-vite 在 dev 模式注入该变量，指向 Vite dev server；生产环境为 undefined。
// 不用 app.isPackaged 判断开发态：直接以脚本方式运行 Electron 时它同样返回 true。
const rendererUrl = process.env.ELECTRON_RENDERER_URL
const isDev = Boolean(rendererUrl)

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

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1024,
    minHeight: 700,
    center: true,
    show: false,
    autoHideMenuBar: true,
    title: 'MirrCV',
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0f1115' : '#f7f8fa',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      // 生产包不提供 DevTools 入口，也不允许程序化打开
      devTools: isDev,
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

  // 数据库损坏时不阻断启动：窗口照常打开，可在设置页从备份还原
  try {
    const { migrated, path } = initDatabase()
    console.log(`[db] ${path}${migrated ? '（已从旧版本数据目录迁移）' : ''}`)

    const seed = ensureSeedQuestions()
    if (seed.imported > 0) console.log(`[seed] 已导入内置题库 ${seed.imported} 道`)

    const autoBackup = runAutoBackupIfDue()
    if (autoBackup) console.log(`[backup] 已自动备份：${autoBackup}`)
  } catch (err) {
    setDbInitError(err.message)
    writeLog('db', err?.stack || err.message)
    console.error(`[db] 初始化失败：${err.message}`)
  }

  applyCsp()
  applyPermissionPolicy()
  applyNavigationPolicy()
  registerIpc()
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('will-quit', () => {
  closeDatabase()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
