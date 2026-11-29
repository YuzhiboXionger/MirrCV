import { getAllSettings } from '../db/repositories/settings'
import { getSecret } from '../secure-store'
import { createDeepSeekProvider } from './deepseek'
import { createDoubaoProvider } from './doubao'
import { logAiUsage } from './usage'

export const PROVIDER_IDS = ['deepseek', 'doubao']
export const PROVIDER_LABELS = { deepseek: 'DeepSeek', doubao: '豆包（方舟）' }

const FACTORIES = {
  deepseek: createDeepSeekProvider,
  doubao: createDoubaoProvider
}

function aiError(code, message) {
  const err = new Error(message)
  err.code = code
  return err
}

/**
 * 按当前设置组装 Provider 实例。
 * 这里也是「AI 总开关」的唯一拦截点：关闭后任何 AI 调用都拿不到实例。
 */
export async function getProvider(providerId, overrides = {}) {
  const settings = getAllSettings()
  if (settings.aiEnabled !== 'true') {
    throw aiError('AI_DISABLED', 'AI 总开关已关闭，请到设置页开启后再使用')
  }

  const id = providerId || settings.defaultProvider
  if (!PROVIDER_IDS.includes(id)) {
    throw aiError('UNKNOWN_PROVIDER', `未知 Provider：${id}`)
  }

  const label = PROVIDER_LABELS[id]
  const baseUrl = String(overrides.baseUrl || settings[`${id}.baseUrl`] || '').trim()
  const model = String(overrides.model || settings[`${id}.model`] || '').trim()
  const apiKey = await getSecret(id)

  if (!apiKey) throw aiError('AI_KEY_MISSING', `未配置 ${label} 的 API Key，请到设置页填写`)
  if (!baseUrl) throw aiError('AI_BASE_URL_MISSING', `未配置 ${label} 的 Base URL`)
  if (!model) throw aiError('AI_MODEL_MISSING', `未配置 ${label} 的模型名`)

  return FACTORIES[id]({ baseUrl, apiKey, model })
}

/** 连接测试：允许用界面上尚未保存的 Base URL / 模型名直接试 */
export async function testProviderConnection({ provider, baseUrl, model }) {
  const instance = await getProvider(provider, { baseUrl, model })
  const startedAt = Date.now()
  try {
    const result = await instance.testConnection()
    logAiUsage({
      provider: instance.id,
      model: instance.model,
      kind: 'test',
      ok: true,
      latencyMs: result.latencyMs
    })
    return result
  } catch (err) {
    logAiUsage({
      provider: instance.id,
      model: instance.model,
      kind: 'test',
      ok: false,
      latencyMs: Date.now() - startedAt,
      errorCode: err.code || 'AI_ERROR'
    })
    throw err
  }
}
