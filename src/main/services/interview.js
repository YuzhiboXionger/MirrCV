import { z } from 'zod'
import { getProvider } from '../ai'
import { buildGenerateMessages } from '../ai/prompts/generate'
import { logAiUsage } from '../ai/usage'
import { getQuestion, pickRandomQuestions } from '../db/repositories/questions'
import { createSession } from '../db/repositories/sessions'
import { questionSchema } from './question-generator'
import { getResumeContextSummary } from './resume'

function createError(code, message) {
  const err = new Error(message)
  err.code = code
  return err
}

/** 题目 → 会话快照；快照不依赖题库，题目后续改动不会影响已开始的面试 */
function toSnapshot(question) {
  return {
    type: question.type,
    title: question.title,
    content: question.content,
    reference_answer: question.reference_answer || '',
    followups: question.followups || [],
    tags: question.tags || [],
    difficulty: question.difficulty ?? 2
  }
}

function defaultTitle(input) {
  const stamp = new Date().toLocaleString('zh-CN', { hour12: false })
  const subject = input.position?.trim() || (input.mode === 'ai' ? 'AI 模拟面试' : '模拟面试')
  return `${subject} · ${stamp}`
}

const aiResponseSchema = z.object({ questions: z.array(z.unknown()).min(1) })

/** 让 AI 现出一整场题单，题目只进入本场快照，不污染题库 */
async function composeFromAi(input) {
  if (!input.position?.trim()) throw createError('INVALID_ARGUMENT', '请填写目标岗位')
  const types = input.types?.length ? input.types : ['technical']

  const provider = await getProvider(input.provider)
  const startedAt = Date.now()

  try {
    const { data, usage } = await provider.chatJSON({
      messages: buildGenerateMessages({
        position: input.position.trim(),
        stack: input.stack || '',
        types,
        count: input.count,
        difficulty: input.difficulty,
        resumeSummary: input.resumeSummary || ''
      }),
      schema: aiResponseSchema,
      temperature: 0.6
    })

    const accepted = []
    for (const raw of data.questions) {
      const result = questionSchema.safeParse(raw)
      if (result.success) accepted.push(result.data)
    }
    if (accepted.length === 0) {
      throw createError('AI_JSON_INVALID', '模型返回的题目均未通过结构校验，请重试或换一个模型')
    }

    logAiUsage({
      provider: provider.id,
      model: provider.model,
      kind: 'compose',
      ok: true,
      latencyMs: Date.now() - startedAt,
      usage
    })
    return accepted.map(toSnapshot)
  } catch (err) {
    logAiUsage({
      provider: provider.id,
      model: provider.model,
      kind: 'compose',
      ok: false,
      latencyMs: Date.now() - startedAt,
      errorCode: err.code || 'AI_ERROR'
    })
    throw err
  }
}

/** 组卷：随机 / 按标签 / 手动 / AI 整场题单，统一返回已创建的会话 */
export async function composeSession(input) {
  let items = []

  if (input.mode === 'manual') {
    const ids = input.questionIds || []
    if (ids.length === 0) throw createError('INVALID_ARGUMENT', '请至少选择一道题')
    items = ids
      .map((id) => getQuestion(id))
      .filter(Boolean)
      .map((question) => ({ question_id: question.id, snapshot: toSnapshot(question) }))
  } else if (input.mode === 'random' || input.mode === 'tag') {
    if (input.mode === 'tag' && !input.tag) throw createError('INVALID_ARGUMENT', '请选择一个标签')
    const questions = pickRandomQuestions({
      count: input.count,
      type: input.type,
      difficulty: input.difficulty,
      tag: input.mode === 'tag' ? input.tag : undefined
    })
    items = questions.map((question) => ({ question_id: question.id, snapshot: toSnapshot(question) }))
  } else if (input.mode === 'ai') {
    const snapshots = await composeFromAi({ ...input, resumeSummary: getResumeContextSummary(input.resumeId) })
    items = snapshots.map((snapshot) => ({ question_id: null, snapshot }))
  } else {
    throw createError('INVALID_ARGUMENT', `未知的组卷方式：${input.mode}`)
  }

  if (items.length === 0) {
    throw createError('NO_QUESTIONS', '没有可用的题目，请放宽筛选条件或先在题库中补充题目')
  }

  return createSession({
    title: input.title?.trim() || defaultTitle(input),
    timerEnabled: input.timerEnabled !== false,
    config: {
      mode: input.mode,
      count: input.count,
      type: input.type || null,
      difficulty: input.difficulty || null,
      tag: input.tag || null,
      position: input.position || null,
      stack: input.stack || null,
      types: input.types || null,
      resumeId: input.resumeId || null
    },
    items
  })
}
