import { buildFollowupMessages } from '../ai/prompts/followup'
import { logAiUsage } from '../ai/usage'

/** requestId -> AbortController，支持前端中途取消 */
const running = new Map()

export function cancelFollowup(requestId) {
  const controller = running.get(requestId)
  if (!controller) return false
  controller.abort()
  return true
}

/** 启动一次追问：立即返回，流式增量通过 emit 推送（payload 带 kind: 'followup'） */
export function startFollowup({ provider, input, emit }) {
  const controller = new AbortController()
  running.set(input.requestId, controller)

  run({ provider, input, emit, controller })
    .catch((err) => {
      emit({
        type: 'error',
        kind: 'followup',
        requestId: input.requestId,
        code: err.code || 'AI_ERROR',
        message: err.message
      })
    })
    .finally(() => running.delete(input.requestId))
}

async function run({ provider, input, emit, controller }) {
  const startedAt = Date.now()

  try {
    const { text, usage } = await provider.chatStream({
      messages: buildFollowupMessages(input),
      temperature: 0.5,
      signal: controller.signal,
      onDelta: (delta) =>
        emit({ type: 'delta', kind: 'followup', requestId: input.requestId, text: delta })
    })

    logAiUsage({
      provider: provider.id,
      model: provider.model,
      kind: 'followup',
      ok: true,
      latencyMs: Date.now() - startedAt,
      usage
    })

    emit({ type: 'done', kind: 'followup', requestId: input.requestId, text, usage })
  } catch (err) {
    logAiUsage({
      provider: provider.id,
      model: provider.model,
      kind: 'followup',
      ok: false,
      latencyMs: Date.now() - startedAt,
      errorCode: err.code || 'AI_ERROR'
    })

    if (err.code === 'AI_CANCELLED') {
      emit({ type: 'cancelled', kind: 'followup', requestId: input.requestId })
      return
    }
    throw err
  }
}
