import { z } from 'zod'
import { getProvider } from '../ai'
import { DIMENSION_NAMES, buildScoreMessages } from '../ai/prompts/score'
import { buildSummaryMessages } from '../ai/prompts/summary'
import { logAiUsage } from '../ai/usage'
import { getSessionItem, saveAiScore } from '../db/repositories/session-items'
import { getSession, updateSessionSummary } from '../db/repositories/sessions'

function createError(code, message) {
  const err = new Error(message)
  err.code = code
  return err
}

function round1(value) {
  return Math.round(value * 10) / 10
}

const dimensionSchema = z.object({
  name: z.string().trim().min(1).max(30),
  score: z.coerce.number().min(0).max(25),
  comment: z.string().max(1000).optional().default('')
})

const aiScoreSchema = z.object({
  score: z.coerce.number().min(0).max(100).optional(),
  dimensions: z.array(dimensionSchema).min(1).max(8),
  verdict: z.string().max(60).optional().default(''),
  strengths: z.array(z.string().max(600)).max(10).optional().default([]),
  gaps: z.array(z.string().max(600)).max(10).optional().default([]),
  improvements: z.array(z.string().max(600)).max(10).optional().default([])
})

const summarySchema = z.object({ summary: z.string().trim().min(1).max(6000) })

/**
 * 把模型返回的维度归一化成固定四项，总分用维度分求和，
 * 避免模型给出的 score 与四维分不一致。
 */
function normalizeDetail(data) {
  const dimensions = DIMENSION_NAMES.map((name, index) => {
    const matched = data.dimensions.find((item) => item.name.replace(/\s/g, '').includes(name))
    const fallback = data.dimensions.length === DIMENSION_NAMES.length ? data.dimensions[index] : null
    const entry = matched || fallback
    return {
      name,
      score: round1(Math.min(25, Math.max(0, Number(entry?.score) || 0))),
      comment: entry?.comment || ''
    }
  })

  return {
    score: round1(dimensions.reduce((sum, item) => sum + item.score, 0)),
    dimensions,
    verdict: data.verdict || '',
    strengths: data.strengths || [],
    gaps: data.gaps || [],
    improvements: data.improvements || []
  }
}

/** 单题 AI 评分：非流式请求，保证 JSON 完整；成功后才覆盖旧结果 */
export async function scoreItem({ itemId, provider }) {
  const item = getSessionItem(itemId)
  if (!item) throw createError('ITEM_NOT_FOUND', '题目记录不存在')
  if (!String(item.answer_text || '').trim()) {
    throw createError('NO_ANSWER', '本题未作答，无法进行 AI 评分')
  }

  const instance = await getProvider(provider)
  const startedAt = Date.now()

  try {
    const { data, usage } = await instance.chatJSON({
      messages: buildScoreMessages({
        question: item.question,
        answer: item.answer_text,
        durationSec: item.duration_sec
      }),
      schema: aiScoreSchema,
      temperature: 0.2
    })

    const detail = normalizeDetail(data)
    saveAiScore(itemId, {
      aiScore: detail.score,
      aiDetail: JSON.stringify(detail),
      aiModel: instance.model
    })

    logAiUsage({
      provider: instance.id,
      model: instance.model,
      kind: 'score',
      ok: true,
      latencyMs: Date.now() - startedAt,
      usage
    })

    return getSessionItem(itemId)
  } catch (err) {
    logAiUsage({
      provider: instance.id,
      model: instance.model,
      kind: 'score',
      ok: false,
      latencyMs: Date.now() - startedAt,
      errorCode: err.code || 'AI_ERROR'
    })
    throw err
  }
}

/** 整场总结：汇总有作答的题目，写入 sessions.summary */
export async function summarizeSession({ sessionId, provider }) {
  const session = getSession(sessionId)
  if (!session) throw createError('SESSION_NOT_FOUND', '面试不存在或已被删除')

  const items = session.items.filter((item) => String(item.answer_text || '').trim())
  if (items.length === 0) throw createError('NO_ANSWERS', '本场没有作答内容，无法生成总结')

  const instance = await getProvider(provider)
  const startedAt = Date.now()

  try {
    const { data, usage } = await instance.chatJSON({
      messages: buildSummaryMessages({ session, items }),
      schema: summarySchema,
      temperature: 0.4
    })

    logAiUsage({
      provider: instance.id,
      model: instance.model,
      kind: 'summary',
      ok: true,
      latencyMs: Date.now() - startedAt,
      usage
    })

    return updateSessionSummary(sessionId, data.summary)
  } catch (err) {
    logAiUsage({
      provider: instance.id,
      model: instance.model,
      kind: 'summary',
      ok: false,
      latencyMs: Date.now() - startedAt,
      errorCode: err.code || 'AI_ERROR'
    })
    throw err
  }
}
