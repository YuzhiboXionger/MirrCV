import { z } from 'zod'
import { saveSelfReview } from '../db/repositories/session-items'
import { recomputeTotalScore } from '../db/repositories/sessions'
import { scoreItem, summarizeSession } from '../services/review'
import { handle } from './respond'

const selfSchema = z.object({
  itemId: z.number().int().positive(),
  selfScore: z.number().int().min(0).max(100).nullable().optional(),
  selfNote: z.string().max(4000).optional()
})

const scoreSchema = z.object({
  itemId: z.number().int().positive(),
  provider: z.enum(['deepseek', 'doubao']).optional()
})

const summarySchema = z.object({
  sessionId: z.number().int().positive(),
  provider: z.enum(['deepseek', 'doubao']).optional()
})

export function registerReviewIpc() {
  handle('review:saveSelf', selfSchema, ({ itemId, ...patch }) => {
    const item = saveSelfReview(itemId, patch)
    if (!item) {
      const err = new Error('题目记录不存在')
      err.code = 'ITEM_NOT_FOUND'
      throw err
    }
    return { item, totalScore: recomputeTotalScore(item.session_id) }
  })

  handle('review:scoreItem', scoreSchema, (input) => scoreItem(input))

  handle('review:summarize', summarySchema, (input) => summarizeSession(input))
}
