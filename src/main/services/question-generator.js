import { z } from 'zod'
import { createQuestion } from '../db/repositories/questions'
import { parseJsonLoose } from '../ai/json'
import { buildGenerateMessages } from '../ai/prompts/generate'
import { logAiUsage } from '../ai/usage'

/** requestId -> AbortController，支持前端中途取消 */
const running = new Map()

export const questionSchema = z.object({
  title: z.string().trim().min(1).max(120),
  // 模型偶尔会给中文类型名，允许回落而不是整条丢弃
  type: z.enum(['technical', 'behavioral', 'general']).catch('general'),
  difficulty: z.coerce.number().int().min(1).max(3).catch(2),
  tags: z.array(z.string().trim().min(1)).max(8).catch([]),
  content: z.string().trim().min(1),
  reference_answer: z.string().default(''),
  followups: z.array(z.string()).max(8).catch([])
})

export function cancelGeneration(requestId) {
  const controller = running.get(requestId)
  if (!controller) return false
  controller.abort()
  return true
}

/** 启动一次出题任务：立即返回，进度通过 emit 推送 */
export function startGeneration({ provider, input, emit }) {
  const controller = new AbortController()
  running.set(input.requestId, controller)

  generate({ provider, input, emit, controller })
    .catch((err) => {
      emit({ type: 'error', requestId: input.requestId, code: err.code || 'AI_ERROR', message: err.message })
    })
    .finally(() => running.delete(input.requestId))
}

async function generate({ provider, input, emit, controller }) {
  const startedAt = Date.now()

  try {
    const { text, usage } = await provider.chatStream({
      messages: buildGenerateMessages(input),
      temperature: 0.6,
      signal: controller.signal,
      onDelta: (delta) => emit({ type: 'delta', requestId: input.requestId, text: delta })
    })

    const parsed = parseJsonLoose(text)
    const rawList = Array.isArray(parsed) ? parsed : parsed?.questions
    if (!Array.isArray(rawList)) {
      throw createError('AI_JSON_INVALID', '模型返回的不是题目数组，请重试或换一个模型')
    }

    const accepted = []
    const dropped = []
    rawList.forEach((item, index) => {
      const result = questionSchema.safeParse(item)
      if (result.success) {
        accepted.push(result.data)
      } else {
        dropped.push({
          index,
          title: typeof item?.title === 'string' ? item.title.slice(0, 40) : '',
          reason: result.error.issues[0]?.message || '结构不符合要求'
        })
      }
    })

    const inserted = accepted.map((question) =>
      createQuestion({ ...question, source: 'ai', status: 'draft' })
    )

    logAiUsage({
      provider: provider.id,
      model: provider.model,
      kind: 'generate',
      ok: true,
      latencyMs: Date.now() - startedAt,
      usage
    })

    emit({
      type: 'done',
      requestId: input.requestId,
      questions: inserted,
      dropped,
      usage
    })
  } catch (err) {
    logAiUsage({
      provider: provider.id,
      model: provider.model,
      kind: 'generate',
      ok: false,
      latencyMs: Date.now() - startedAt,
      errorCode: err.code || 'AI_ERROR'
    })

    if (err.code === 'AI_CANCELLED') {
      emit({ type: 'cancelled', requestId: input.requestId })
      return
    }
    throw err
  }
}

function createError(code, message) {
  const err = new Error(message)
  err.code = code
  return err
}
