import { getDb } from '../index'

/**
 * 设置项默认值。全部以文本存储，读取时由调用方按需转换，
 * 新增设置项只需在这里补一条默认值。
 */
export const DEFAULT_SETTINGS = {
  theme: 'system',
  aiEnabled: 'true',
  voiceEnabled: 'false',
  seedImported: 'false',
  guideSeen: 'false',
  resumePrivacySeen: 'false',
  autoBackup: 'false',
  lastAutoBackupAt: '',
  defaultProvider: 'deepseek',
  'deepseek.baseUrl': 'https://api.deepseek.com/v1',
  'deepseek.model': 'deepseek-chat',
  'doubao.baseUrl': 'https://ark.cn-beijing.volces.com/api/v3',
  'doubao.model': '',
  'doubao.asr.resourceId': 'volc.seedasr.sauc.duration'
}

export const SETTING_KEYS = Object.keys(DEFAULT_SETTINGS)

/** 读取全部设置：数据库中的值覆盖默认值，缺项自动回落到默认值 */
export function getAllSettings() {
  const rows = getDb().prepare('SELECT key, value FROM settings').all()
  const result = { ...DEFAULT_SETTINGS }
  for (const row of rows) {
    if (row.key in result) result[row.key] = row.value
  }
  return result
}

export function setSetting(key, value) {
  if (!SETTING_KEYS.includes(key)) {
    const err = new Error(`未知设置项：${key}`)
    err.code = 'UNKNOWN_SETTING_KEY'
    throw err
  }
  getDb()
    .prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run(key, value)
  return { key, value }
}
