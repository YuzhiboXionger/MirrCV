import { z } from 'zod'
import { getStats } from '../services/stats'
import { handle } from './respond'

const RANGE_LIMITS = { 5: 5, 10: 10, 20: 20, all: 0 }

const overviewSchema = z
  .object({ range: z.enum(['5', '10', '20', 'all']).optional().default('10') })
  .optional()

export function registerStatsIpc() {
  handle('stats:overview', overviewSchema, (input) => {
    const range = input?.range || '10'
    return getStats({ limit: RANGE_LIMITS[range] })
  })
}
