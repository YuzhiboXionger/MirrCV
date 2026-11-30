import { app, safeStorage } from 'electron'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * API Key 的本机加密存储。
 * 用 Electron safeStorage（Windows 下即 DPAPI）加密后以 base64 写入 userData/secrets.json，
 * 密钥不进入 settings 表、不进入日志、不返回给渲染层明文。
 */

const FILE_NAME = 'secrets.json'
// doubaoAsr 单独放豆包语音的 API Key，与方舟模型 Key 分开管理
const PROVIDERS = ['deepseek', 'doubao', 'doubaoAsr']

function filePath() {
  return join(app.getPath('userData'), FILE_NAME)
}

function readAll() {
  try {
    if (!existsSync(filePath())) return {}
    const parsed = JSON.parse(readFileSync(filePath(), 'utf8'))
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function writeAll(data) {
  writeFileSync(filePath(), `${JSON.stringify(data, null, 2)}\n`, 'utf8')
}

function assertProvider(provider) {
  if (!PROVIDERS.includes(provider)) {
    const err = new Error(`未知 Provider：${provider}`)
    err.code = 'UNKNOWN_PROVIDER'
    throw err
  }
}

async function assertEncryptionAvailable() {
  if (!(await safeStorage.isAsyncEncryptionAvailable())) {
    const err = new Error('系统加密服务不可用，无法安全保存 API Key')
    err.code = 'SECURE_STORAGE_UNAVAILABLE'
    throw err
  }
}

async function encrypt(value) {
  return (await safeStorage.encryptStringAsync(value)).toString('base64')
}

export async function setSecret(provider, value) {
  assertProvider(provider)
  await assertEncryptionAvailable()
  const all = readAll()
  all[provider] = await encrypt(value)
  writeAll(all)
}

/** 读取明文 Key，仅供主进程内部发起请求时使用，不要经 IPC 返回 */
export async function getSecret(provider) {
  assertProvider(provider)
  const encoded = readAll()[provider]
  if (!encoded) return ''
  try {
    const { result, shouldReEncrypt } = await safeStorage.decryptStringAsync(Buffer.from(encoded, 'base64'))
    if (shouldReEncrypt) {
      const all = readAll()
      all[provider] = await encrypt(result)
      writeAll(all)
    }
    return result
  } catch {
    return ''
  }
}

export function clearSecret(provider) {
  assertProvider(provider)
  const all = readAll()
  if (!(provider in all)) return
  delete all[provider]
  writeAll(all)
}

function mask(value) {
  if (!value) return ''
  if (value.length < 8) return '••••'
  return `••••${value.slice(-4)}`
}

/** 供界面展示的密钥状态：只有是否已配置与掩码，没有明文 */
export async function getSecretStatus() {
  const entries = await Promise.all(
    PROVIDERS.map(async (provider) => {
      const value = await getSecret(provider)
      return [provider, { configured: Boolean(value), masked: mask(value) }]
    })
  )
  return Object.fromEntries(entries)
}
