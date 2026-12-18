import { app, shell } from 'electron'
import { z } from 'zod'
import { getDataDir, getDbFilePath, getDbInitError, isDatabaseReady } from '../db'
import { getAllSettings, setSetting } from '../db/repositories/settings'
import { getLogDir, writeLog } from '../logger'
import { clearSecret, getSecretStatus, setSecret } from '../secure-store'
import { registerAiIpc } from './ai'
import { registerBackupIpc } from './backup'
import { registerPlanIpc } from './plans'
import { registerQuestionIpc } from './questions'
import { registerResumeIpc } from './resume'
import { registerReviewIpc } from './review'
import { registerSessionIpc } from './sessions'
import { registerStatsIpc } from './stats'
import { registerVoiceIpc } from './voice'
import { handle } from './respond'

const SETTINGS = {
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: true
}

const providerSchema = z.object({ provider: z.enum(['deepseek', 'doubao', 'doubaoAsr']) })
const settingSchema = z.object({
  key: z.string().min(1).max(64),
  value: z.string().max(4096)
})
const secretSchema = providerSchema.extend({
  apiKey: z.string().min(8, 'API Key 至少 8 位').max(4096)
})
const rendererErrorSchema = z.object({
  message: z.string().max(2000),
  stack: z.string().max(8000).optional().default(''),
  componentStack: z.string().max(8000).optional().default('')
})

/**
 * 统一注册 IPC：入参先过 zod，再进业务；所有返回都是 { ok, data } / { ok, code, message }。
 * 未注册的通道由 Electron 直接拒绝，渲染层拿不到主进程的其它能力。
 */
export function registerIpc() {
  handle('app:ping', null, () => ({
    appVersion: app.getVersion(),
    appName: app.getName(),
    electron: process.versions.electron,
    chromium: process.versions.chrome,
    node: process.versions.node,
    platform: `${process.platform} ${process.arch}`,
    security: SETTINGS,
    dbReady: isDatabaseReady(),
    dbError: getDbInitError(),
    timestamp: new Date().toISOString()
  }))

  handle('settings:load', null, async () => ({
    settings: getAllSettings(),
    secrets: await getSecretStatus(),
    paths: { dataDir: getDataDir(), dbFile: getDbFilePath(), logsDir: getLogDir() }
  }))

  // 渲染层异常只记录错误信息与堆栈，不接收页面数据，避免把题干 / 作答写进日志
  handle('log:rendererError', rendererErrorSchema, ({ message, stack, componentStack }) => {
    writeLog('renderer', [message, stack, componentStack].filter(Boolean).join('\n'))
    return { logged: true }
  })

  handle('settings:set', settingSchema, ({ key, value }) => setSetting(key, value))

  handle('app:openDataDir', null, async () => {
    const message = await shell.openPath(getDataDir())
    if (message) {
      const err = new Error(message)
      err.code = 'OPEN_DIR_FAILED'
      throw err
    }
    return getDataDir()
  })

  handle('secrets:set', secretSchema, async ({ provider, apiKey }) => {
    await setSecret(provider, apiKey.trim())
    return getSecretStatus()
  })

  handle('secrets:clear', providerSchema, async ({ provider }) => {
    clearSecret(provider)
    return getSecretStatus()
  })

  registerAiIpc()
  registerResumeIpc()
  registerQuestionIpc()
  registerSessionIpc()
  registerReviewIpc()
  registerVoiceIpc()
  registerStatsIpc()
  registerBackupIpc()
  registerPlanIpc()
}
