import { app } from 'electron'
import { appendFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

/**
 * AI 用量日志（JSON Lines）。
 * 只记录模型、耗时、token 数与错误码，绝不记录题干、回答正文或 API Key。
 */
export function logAiUsage({ provider, model, kind, ok, latencyMs, usage, errorCode }) {
  try {
    const dir = join(app.getPath('userData'), 'logs')
    mkdirSync(dir, { recursive: true })
    const record = {
      time: new Date().toISOString(),
      provider,
      model,
      kind,
      ok,
      latencyMs,
      promptTokens: usage?.prompt_tokens ?? null,
      completionTokens: usage?.completion_tokens ?? null,
      totalTokens: usage?.total_tokens ?? null,
      errorCode: errorCode || null
    }
    appendFileSync(join(dir, 'ai-usage.log'), `${JSON.stringify(record)}\n`, 'utf8')
  } catch {
    // 日志写入失败不能影响主流程
  }
}
