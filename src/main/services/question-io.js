import { BrowserWindow, dialog } from 'electron'
import { readFileSync, writeFileSync } from 'node:fs'
import { z } from 'zod'
import { transaction } from '../db'
import { createQuestion, listAllQuestions, updateQuestion } from '../db/repositories/questions'

/** 待确认的导入任务：预览后暂存在内存，避免渲染层传任意文件路径 */
const pendingImports = new Map()
let importSeq = 0

const importItemSchema = z.object({
  type: z.enum(['technical', 'behavioral', 'general']),
  title: z.string().trim().min(1).max(200),
  content: z.string().trim().min(1),
  reference_answer: z.string().optional().default(''),
  followups: z.array(z.string()).optional().default([]),
  tags: z.array(z.string()).optional().default([]),
  difficulty: z.coerce.number().int().min(1).max(3).optional().default(2),
  favorite: z.boolean().optional().default(false)
})

function conflictKey(title, content) {
  return `${String(title).trim().toLowerCase()}\u0000${String(content).trim()}`
}

function parentWindow(event) {
  return BrowserWindow.fromWebContents(event.sender) ?? undefined
}

function showOpenDialog(event, options) {
  const win = parentWindow(event)
  return win ? dialog.showOpenDialog(win, options) : dialog.showOpenDialog(options)
}

function showSaveDialog(event, options) {
  const win = parentWindow(event)
  return win ? dialog.showSaveDialog(win, options) : dialog.showSaveDialog(options)
}

/** 选择文件并解析，只做预览不写库；返回冲突数量与样本供用户决定 */
export async function previewImport(event) {
  // 注意：只有异步版 showOpenDialog 返回 { canceled, filePaths }，同步版返回的是 string[] | undefined
  const { canceled, filePaths } = await showOpenDialog(event, {
    title: '导入题库',
    filters: [{ name: 'JSON', extensions: ['json'] }],
    properties: ['openFile']
  })
  if (canceled || !filePaths?.length) return null

  const filePath = filePaths[0]
  let raw
  try {
    raw = JSON.parse(readFileSync(filePath, 'utf8'))
  } catch (err) {
    throw createError('IMPORT_PARSE_FAILED', `文件不是合法 JSON：${err.message}`)
  }

  const list = Array.isArray(raw) ? raw : raw?.questions
  if (!Array.isArray(list)) {
    throw createError('IMPORT_FORMAT_INVALID', '文件结构不正确，应为题目数组或 { questions: [...] }')
  }

  const existing = new Map()
  for (const question of listAllQuestions()) {
    existing.set(conflictKey(question.title, question.content), question.id)
  }

  const items = []
  const conflicts = []
  let invalid = 0

  list.forEach((item, index) => {
    const parsed = importItemSchema.safeParse(item)
    if (!parsed.success) {
      invalid += 1
      return
    }
    const key = conflictKey(parsed.data.title, parsed.data.content)
    const existingId = existing.get(key)
    if (existingId) {
      conflicts.push({ title: parsed.data.title, key, existingId })
    }
    items.push(parsed.data)
  })

  const importId = `import-${++importSeq}`
  pendingImports.set(importId, {
    items,
    conflictIds: new Map(conflicts.map((conflict) => [conflict.key, conflict.existingId]))
  })

  return {
    importId,
    fileName: filePath.replace(/^.*[\\/]/, ''),
    total: list.length,
    validCount: items.length,
    invalidCount: invalid,
    newCount: items.length - conflicts.length,
    conflictCount: conflicts.length,
    conflicts: conflicts.slice(0, 5).map((c) => c.title)
  }
}

/** 按用户选择写入：跳过重复或覆盖已有题目 */
export function commitImport({ importId, onConflict }) {
  const pending = pendingImports.get(importId)
  if (!pending) throw createError('IMPORT_EXPIRED', '导入任务已失效，请重新选择文件')
  pendingImports.delete(importId)

  let created = 0
  let updated = 0
  let skipped = 0

  transaction(() => {
    for (const item of pending.items) {
      const existingId = pending.conflictIds.get(conflictKey(item.title, item.content))
      if (existingId) {
        if (onConflict === 'overwrite') {
          updateQuestion(existingId, {
            type: item.type,
            content: item.content,
            reference_answer: item.reference_answer,
            followups: item.followups,
            tags: item.tags,
            difficulty: item.difficulty
          })
          updated += 1
        } else {
          skipped += 1
        }
        continue
      }
      createQuestion({ ...item, source: 'manual', status: 'active' })
      created += 1
    }
  })

  return { created, updated, skipped }
}

/** 导出全部题目为 JSON（题库迁移与备份用） */
export async function exportQuestions(event) {
  const defaultName = `MirrCV-questions-${new Date().toISOString().slice(0, 10)}.json`
  // 同理，异步版 showSaveDialog 才返回 { canceled, filePath }
  const { canceled, filePath } = await showSaveDialog(event, {
    title: '导出题库',
    defaultPath: defaultName,
    filters: [{ name: 'JSON', extensions: ['json'] }]
  })
  if (canceled || !filePath) return null

  const questions = listAllQuestions().map((question) => ({
    type: question.type,
    title: question.title,
    content: question.content,
    reference_answer: question.reference_answer,
    followups: question.followups,
    tags: question.tags,
    difficulty: question.difficulty
  }))

  const payload = {
    app: 'MirrCV',
    version: 1,
    exportedAt: new Date().toISOString(),
    questions
  }
  writeFileSync(filePath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8')

  return { filePath, count: questions.length }
}

function createError(code, message) {
  const err = new Error(message)
  err.code = code
  return err
}
