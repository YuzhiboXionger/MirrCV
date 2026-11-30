import { BrowserWindow, dialog } from 'electron'
import { readFileSync } from 'node:fs'
import { parseJsonLoose } from '../ai/json'
import { buildJdGenerateMessages } from '../ai/prompts/jd'
import { logAiUsage } from '../ai/usage'
import { createQuestion } from '../db/repositories/questions'
import { questionSchema } from './question-generator'

/** requestId -> AbortController，支持前端中途取消 */
const running = new Map()

export function cancelJdGeneration(requestId) {
  const controller = running.get(requestId)
  if (!controller) return false
  controller.abort()
  return true
}

export function startJdGeneration({ provider, input, emit }) {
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
      messages: buildJdGenerateMessages(input),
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
      kind: 'jd-generate',
      ok: true,
      latencyMs: Date.now() - startedAt,
      usage
    })

    emit({ type: 'done', requestId: input.requestId, questions: inserted, dropped, usage })
  } catch (err) {
    logAiUsage({
      provider: provider.id,
      model: provider.model,
      kind: 'jd-generate',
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

const JD_MAX_CHARS = 20000

/** 选择 JD 文本文件（txt / md），文件路径与内容只在主进程处理 */
export async function pickJdFile(event) {
  const win = BrowserWindow.fromWebContents(event.sender)
  const options = {
    title: '导入岗位描述',
    filters: [{ name: '文本文件', extensions: ['txt', 'md', 'markdown'] }],
    properties: ['openFile']
  }
  const { canceled, filePaths } = win
    ? await dialog.showOpenDialog(win, options)
    : await dialog.showOpenDialog(options)
  if (canceled || !filePaths?.length) return null

  const filePath = filePaths[0]
  let text
  try {
    text = readFileSync(filePath, 'utf8')
  } catch (err) {
    throw createError('JD_READ_FAILED', `读取文件失败：${err.message}`)
  }

  const trimmed = text.replace(/\u0000/g, '').trim()
  if (!trimmed) throw createError('JD_EMPTY', '文件内容为空，请换一个文件或直接粘贴 JD 文本')

  return {
    fileName: filePath.replace(/^.*[\\/]/, ''),
    text: trimmed.slice(0, JD_MAX_CHARS),
    truncated: trimmed.length > JD_MAX_CHARS
  }
}

function createError(code, message) {
  const err = new Error(message)
  err.code = code
  return err
}
