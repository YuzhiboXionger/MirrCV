import { z } from 'zod'
import { createTemplate, deleteTemplate, listTemplates } from '../db/repositories/templates'
import { deletePlan, listPlans, setPlanDayDone } from '../db/repositories/plans'
import { buildPlan } from '../services/plans'
import { handle } from './respond'

const QUESTION_TYPES = ['technical', 'behavioral', 'general']

const templateConfigSchema = z.object({
  mode: z.enum(['random', 'tag']),
  count: z.number().int().min(1).max(50),
  type: z.enum(QUESTION_TYPES).optional(),
  difficulty: z.number().int().min(1).max(3).optional(),
  tag: z.string().trim().max(30).optional(),
  timerEnabled: z.boolean().optional().default(true)
})

const createTemplateSchema = z.object({
  name: z.string().trim().min(1, '模板名称不能为空').max(50),
  config: templateConfigSchema
})

const createPlanSchema = z.object({
  name: z.string().trim().min(1, '计划名称不能为空').max(50),
  tag: z.string().trim().max(30).optional(),
  days: z.number().int().min(1).max(30),
  countPerDay: z.number().int().min(1).max(20)
})

const idSchema = z.object({ id: z.number().int().positive() })
const dayDoneSchema = idSchema.extend({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '日期格式应为 YYYY-MM-DD'),
  done: z.boolean()
})

export function registerPlanIpc() {
  handle('templates:list', null, () => listTemplates())

  handle('templates:create', createTemplateSchema, ({ name, config }) => createTemplate({ name, config }))

  handle('templates:remove', idSchema, ({ id }) => ({ removed: deleteTemplate(id) }))

  handle('plans:list', null, () => listPlans())

  handle('plans:create', createPlanSchema, (input) => buildPlan(input))

  handle('plans:remove', idSchema, ({ id }) => ({ removed: deletePlan(id) }))

  handle('plans:setDayDone', dayDoneSchema, ({ id, date, done }) => setPlanDayDone(id, date, done))
}
