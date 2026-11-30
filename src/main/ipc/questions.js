import { z } from 'zod'
import { transaction } from '../db'
import {
  countQuestions,
  createQuestion,
  deleteQuestion,
  getQuestion,
  listQuestions,
  listTags,
  setQuestionStatus,
  toggleFavorite,
  updateQuestion
} from '../db/repositories/questions'
import { commitImport, exportQuestions, previewImport } from '../services/question-io'
import { findDuplicates, scoreQuestions } from '../services/question-quality'
import { handle, handleWithEvent } from './respond'

const questionInput = z.object({
  type: z.enum(['technical', 'behavioral', 'general']),
  title: z.string().trim().min(1, '标题不能为空').max(200),
  content: z.string().trim().min(1, '题干不能为空').max(20000),
  reference_answer: z.string().max(20000).optional().default(''),
  followups: z.array(z.string().max(1000)).max(20).optional().default([]),
  tags: z.array(z.string().trim().min(1).max(30)).max(20).optional().default([]),
  difficulty: z.number().int().min(1).max(3).optional().default(2)
})

const listSchema = z
  .object({
    source: z.enum(['builtin', 'manual', 'ai']).optional(),
    status: z.enum(['draft', 'active']).optional(),
    type: z.enum(['technical', 'behavioral', 'general']).optional(),
    difficulty: z.number().int().min(1).max(3).optional(),
    favorite: z.boolean().optional(),
    tag: z.string().max(30).optional(),
    keyword: z.string().max(100).optional(),
    limit: z.number().int().min(1).max(200).optional(),
    offset: z.number().int().min(0).optional()
  })
  .optional()

const idSchema = z.object({ id: z.number().int().positive() })

const createSchema = questionInput

const updateSchema = questionInput.partial().extend({
  id: z.number().int().positive(),
  status: z.enum(['draft', 'active']).optional()
})

const statusSchema = idSchema.extend({ status: z.enum(['draft', 'active']) })

const commitImportSchema = z.object({
  importId: z.string().min(1).max(64),
  onConflict: z.enum(['skip', 'overwrite'])
})

const qualitySchema = z.object({
  questionIds: z.array(z.number().int().positive()).min(1, '请选择题库题目').max(20),
  provider: z.enum(['deepseek', 'doubao']).optional()
})

const removeDuplicatesSchema = z.object({
  keepId: z.number().int().positive(),
  removeIds: z.array(z.number().int().positive()).min(1).max(50)
})

export function registerQuestionIpc() {
  handle('questions:list', listSchema, (input) => {
    const filters = input || {}
    return {
      items: listQuestions(filters),
      total: countQuestions(filters)
    }
  })

  handle('questions:get', idSchema, ({ id }) => getQuestion(id))

  handle('questions:create', createSchema, (input) => createQuestion({ ...input, source: 'manual', status: 'active' }))

  handle('questions:update', updateSchema, ({ id, ...patch }) => updateQuestion(id, patch))

  handle('questions:remove', idSchema, ({ id }) => ({ removed: deleteQuestion(id) }))

  handle('questions:setStatus', statusSchema, ({ id, status }) => setQuestionStatus(id, status))

  handle('questions:toggleFavorite', idSchema, ({ id }) => toggleFavorite(id))

  handle('questions:tags', null, () => listTags())

  handleWithEvent('questions:importPreview', null, (event) => previewImport(event))

  handle('questions:importCommit', commitImportSchema, (input) => commitImport(input))

  handleWithEvent('questions:export', null, (event) => exportQuestions(event))

  handle('questions:findDuplicates', null, () => findDuplicates())

  handle('questions:scoreQuality', qualitySchema, (input) => scoreQuestions(input))

  handle('questions:removeDuplicates', removeDuplicatesSchema, ({ keepId, removeIds }) => {
    const ids = [...new Set(removeIds)].filter((id) => id !== keepId)
    if (ids.length === 0) return { removed: 0 }
    transaction(() => {
      ids.forEach((id) => deleteQuestion(id))
    })
    return { removed: ids.length }
  })
}
