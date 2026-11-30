import { app } from 'electron'
import { appendFileSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'

const MAX_BYTES = 1024 * 1024
const MAX_FIELD = 4000

export function getLogDir() {
  return join(app.getPath('userData'), 'logs')
}

function trim(value) {
  return String(value ?? '').slice(0, MAX_FIELD)
}

/**
 * 本地运行日志，默认写入 userData/logs/app.log，超过 1MB 轮转一份。
 * 只接收错误堆栈等已脱敏信息，调用方不得传入题目、回答正文、API Key。
 */
export function writeLog(scope, message) {
  try {
    const dir = getLogDir()
    mkdirSync(dir, { recursive: true })
    const file = join(dir, 'app.log')

    try {
      if (statSync(file).size > MAX_BYTES) {
        rmSync(`${file}.1`, { force: true })
        renameSync(file, `${file}.1`)
      }
    } catch {
      // 首次写入或轮转失败都不影响写日志
    }

    appendFileSync(file, `${new Date().toISOString()} [${scope}] ${trim(message)}\n`, 'utf8')
  } catch {
    // 日志写入失败不能影响主流程
  }
}

/** 捕获未处理异常，避免静默退出；写日志后再交给控制台 */
export function installGlobalErrorHandlers() {
  process.on('uncaughtException', (error) => {
    writeLog('uncaughtException', error?.stack || error?.message || String(error))
    console.error('[uncaughtException]', error)
  })

  process.on('unhandledRejection', (reason) => {
    writeLog('unhandledRejection', reason?.stack || reason?.message || String(reason))
    console.error('[unhandledRejection]', reason)
  })
}
