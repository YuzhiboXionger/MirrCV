import { app } from 'electron'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import { transaction } from '../db'
import { countQuestions, createQuestion } from '../db/repositories/questions'
import { getAllSettings, setSetting } from '../db/repositories/settings'

const seedSchema = z.object({
  version: z.number().optional(),
  questions: z.array(
    z.object({
      type: z.enum(['technical', 'behavioral', 'general']),
      title: z.string().trim().min(1),
      content: z.string().trim().min(1),
      reference_answer: z.string().optional().default(''),
      followups: z.array(z.string()).optional().default([]),
      tags: z.array(z.string()).optional().default([]),
      difficulty: z.coerce.number().int().min(1).max(3).optional().default(2)
    })
  )
})

function resolveSeedPath() {
  // 打包后 seed 放在 resources 目录；开发期直接读仓库里的 resources/
  return app.isPackaged
    ? join(process.resourcesPath, 'seed-questions.json')
    : join(app.getAppPath(), 'resources', 'seed-questions.json')
}

/**
 * 首次启动写入内置题库。
 * 用 settings.seedImported 做幂等标记，并额外检查 builtin 数量兜底；
 * 标记录入与题目写入放在同一事务里，避免中途失败后重复导入。
 */
export function ensureSeedQuestions() {
  const settings = getAllSettings()
  if (settings.seedImported === 'true') return { imported: 0 }
  if (countQuestions({ source: 'builtin' }) > 0) {
    setSetting('seedImported', 'true')
    return { imported: 0 }
  }

  const file = resolveSeedPath()
  if (!existsSync(file)) {
    console.warn(`[seed] 未找到内置题库：${file}`)
    return { imported: 0 }
  }

  const parsed = seedSchema.safeParse(JSON.parse(readFileSync(file, 'utf8')))
  if (!parsed.success) {
    console.warn(`[seed] 内置题库格式不正确：${parsed.error.issues[0]?.message}`)
    return { imported: 0 }
  }

  transaction(() => {
    for (const question of parsed.data.questions) {
      createQuestion({ ...question, source: 'builtin', status: 'active' })
    }
    setSetting('seedImported', 'true')
  })

  return { imported: parsed.data.questions.length }
}
