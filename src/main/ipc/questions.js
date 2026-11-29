import { z } from 'zod'
import { deleteQuestion, listQuestions, setQuestionStatus } from '../db/repositories/questions'
import { handle } from './respond'

const listSchema = z
  .object({
    source: z.enum(['builtin', 'manual', 'ai']).optional(),
    status: z.enum(['draft', 'active']).optional(),
    limit: z.number().int().min(1).max(200).optional()
  })
  .optional()

const idSchema = z.object({ id: z.number().int().positive() })

const statusSchema = idSchema.extend({ status: z.enum(['draft', 'active']) })

export function registerQuestionIpc() {
  handle('questions:list', listSchema, (input) => listQuestions(input || {}))

  handle('questions:remove', idSchema, ({ id }) => ({ removed: deleteQuestion(id) }))

  handle('questions:setStatus', statusSchema, ({ id, status }) => setQuestionStatus(id, status))
}
