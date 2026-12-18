import { z } from 'zod'
import {
  countSessions,
  deleteSession,
  finishSession,
  getInProgressSession,
  getSession,
  listSessions,
  setSessionResume,
  setTimerEnabled
} from '../db/repositories/sessions'
import { saveAnswer } from '../db/repositories/session-items'
import { composeSession } from '../services/interview'
import { handle } from './respond'

const QUESTION_TYPES = ['technical', 'behavioral', 'general']

const composeSchema = z.object({
  mode: z.enum(['random', 'tag', 'manual', 'ai']),
  title: z.string().trim().max(80).optional().default(''),
  timerEnabled: z.boolean().optional().default(true),
  count: z.number().int().min(1).max(50).optional().default(5),
  type: z.enum(QUESTION_TYPES).optional(),
  difficulty: z.number().int().min(1).max(3).optional(),
  tag: z.string().trim().max(30).optional(),
  questionIds: z.array(z.number().int().positive()).max(50).optional(),
  provider: z.enum(['deepseek', 'doubao']).optional(),
  resumeId: z.number().int().positive().optional(),
  position: z.string().trim().max(60).optional(),
  stack: z.string().max(200).optional().default(''),
  types: z.array(z.enum(QUESTION_TYPES)).min(1, '至少选择一种题型').max(3).optional()
})

const idSchema = z.object({ id: z.number().int().positive() })

const saveAnswerSchema = z.object({
  itemId: z.number().int().positive(),
  answerText: z.string().max(50000).optional(),
  answerMode: z.enum(['keyboard', 'voice']).optional(),
  durationSec: z.number().int().min(0).max(86400).optional()
})

const listSchema = z
  .object({
    limit: z.number().int().min(1).max(100).optional(),
    offset: z.number().int().min(0).optional()
  })
  .optional()

export function registerSessionIpc() {
  handle('sessions:compose', composeSchema, (input) => composeSession(input))

  handle('sessions:current', null, () => {
    const current = getInProgressSession()
    return current ? getSession(current.id) : null
  })

  handle('sessions:get', idSchema, ({ id }) => getSession(id))

  handle('sessions:saveAnswer', saveAnswerSchema, ({ itemId, ...patch }) => saveAnswer(itemId, patch))

  handle('sessions:finish', idSchema, ({ id }) => finishSession(id))

  handle('sessions:setTimer', idSchema.extend({ enabled: z.boolean() }), ({ id, enabled }) =>
    setTimerEnabled(id, enabled)
  )

  handle(
    'sessions:setResume',
    idSchema.extend({ resumeId: z.number().int().positive().nullable() }),
    ({ id, resumeId }) => setSessionResume(id, resumeId)
  )

  handle('sessions:list', listSchema, (input) => {
    const { limit = 20, offset = 0 } = input || {}
    return { items: listSessions({ limit, offset }), total: countSessions() }
  })

  handle('sessions:remove', idSchema, ({ id }) => ({ removed: deleteSession(id) }))
}
