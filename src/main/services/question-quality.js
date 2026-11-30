import { z } from 'zod'
import { getProvider } from '../ai'
import { buildQualityMessages } from '../ai/prompts/quality'
import { logAiUsage } from '../ai/usage'
import { listAllQuestions, listQuestionsByIds, saveQualityScore } from '../db/repositories/questions'

const qualitySchema = z.object({
  items: z
    .array(
      z.object({
        index: z.coerce.number().int().min(0),
        score: z.coerce.number().min(0).max(100),
        comment: z.string().max(300).optional().default('')
      })
    )
    .min(1)
})

const PUNCT_RE = /[\s\p{P}\p{S}]/gu

function normalize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(PUNCT_RE, '')
}

function bigrams(text) {
  const set = new Set()
  for (let i = 0; i < text.length - 1; i += 1) set.add(text.slice(i, i + 2))
  return set
}

function similarity(a, b) {
  if (a.size === 0 || b.size === 0) return 0
  let intersection = 0
  for (const item of a) if (b.has(item)) intersection += 1
  return intersection / (a.size + b.size - intersection)
}

/**
 * 扫描题库中的重复题：先按「标题 + 题干」精确归并，再用题干二元组相似度合并近似题。
 * 只在同一题型的题目之间比较，避免把不同题型但措辞相近的题误判为重复。
 */
export function findDuplicates() {
  const questions = listAllQuestions().map((question) => {
    const title = normalize(question.title)
    const content = normalize(question.content)
    return {
      question,
      title,
      content,
      contentSize: content.length,
      grams: bigrams(content)
    }
  })

  const clusters = []
  for (const entry of questions) {
    let target = null
    let best = 0

    for (const cluster of clusters) {
      if (cluster.type !== entry.question.type) continue

      const sameTitle = cluster.title === entry.title && entry.title.length > 0
      const sameContent = cluster.content === entry.content && entry.content.length > 0
      if (sameContent) {
        target = cluster
        best = 1
        break
      }

      const ratio = entry.contentSize / Math.max(1, cluster.contentSize)
      if (ratio < 0.6 || ratio > 1.67) continue

      const score = similarity(cluster.grams, entry.grams)
      if (sameTitle && score >= 0.7 && score > best) {
        target = cluster
        best = score
        continue
      }
      if (score >= 0.85 && score > best) {
        target = cluster
        best = score
      }
    }

    if (target) {
      target.items.push(entry.question)
      target.similarity = Math.max(target.similarity, best)
    } else {
      clusters.push({
        type: entry.question.type,
        title: entry.title,
        content: entry.content,
        contentSize: entry.contentSize,
        grams: entry.grams,
        similarity: 1,
        items: [entry.question]
      })
    }
  }

  return clusters
    .filter((cluster) => cluster.items.length > 1)
    .sort((a, b) => b.items.length - a.items.length)
    .map((cluster, index) => ({
      id: index + 1,
      type: cluster.type,
      similarity: Math.round(cluster.similarity * 100),
      items: cluster.items.map((question) => ({
        id: question.id,
        title: question.title,
        status: question.status,
        source: question.source,
        created_at: question.created_at
      }))
    }))
}

/** 批量 AI 质量评分：一次最多 20 道，按 index 对齐回写 */
export async function scoreQuestions({ questionIds, provider }) {
  const questions = listQuestionsByIds(questionIds)
  if (questions.length === 0) throw createError('QUESTION_NOT_FOUND', '没有找到要评分的题目')

  const instance = await getProvider(provider)
  const startedAt = Date.now()

  try {
    const { data, usage } = await instance.chatJSON({
      messages: buildQualityMessages(questions),
      schema: qualitySchema,
      temperature: 0.2
    })

    const updated = []
    for (const item of data.items) {
      const question = questions[item.index]
      if (!question) continue
      const detail = JSON.stringify({ score: Math.round(item.score), comment: item.comment })
      updated.push(
        saveQualityScore(question.id, {
          score: Math.round(item.score),
          detail,
          model: instance.model
        })
      )
    }

    logAiUsage({
      provider: instance.id,
      model: instance.model,
      kind: 'quality',
      ok: true,
      latencyMs: Date.now() - startedAt,
      usage
    })

    return updated
  } catch (err) {
    logAiUsage({
      provider: instance.id,
      model: instance.model,
      kind: 'quality',
      ok: false,
      latencyMs: Date.now() - startedAt,
      errorCode: err.code || 'AI_ERROR'
    })
    throw err
  }
}

function createError(code, message) {
  const err = new Error(message)
  err.code = code
  return err
}
