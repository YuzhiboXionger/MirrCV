import { z } from 'zod'
import { getProvider, testProviderConnection } from '../ai'
import { cancelGeneration, startGeneration } from '../services/question-generator'
import { cancelFollowup, startFollowup } from '../services/followup'
import { cancelJdGeneration, pickJdFile, startJdGeneration } from '../services/jd'
import { getResumeContextSummary } from '../services/resume'
import { handle, handleWithEvent } from './respond'

const testSchema = z.object({
  provider: z.enum(['deepseek', 'doubao']),
  // 允许用界面上尚未保存的值先测通再保存
  baseUrl: z.string().max(300).optional(),
  model: z.string().max(200).optional()
})

const generateSchema = z.object({
  requestId: z.string().min(1).max(80),
  provider: z.enum(['deepseek', 'doubao']).optional(),
  resumeId: z.number().int().positive().optional(),
  position: z.string().trim().min(1, '请填写目标岗位').max(60),
  stack: z.string().max(200).optional().default(''),
  types: z.array(z.enum(['technical', 'behavioral', 'general'])).min(1, '至少选择一种题型'),
  count: z.number().int().min(1).max(20),
  difficulty: z.number().int().min(1).max(3).optional()
})

const jdGenerateSchema = z.object({
  requestId: z.string().min(1).max(80),
  provider: z.enum(['deepseek', 'doubao']).optional(),
  jdText: z.string().trim().min(20, 'JD 文本至少 20 个字').max(20000),
  position: z.string().trim().max(60).optional().default(''),
  types: z.array(z.enum(['technical', 'behavioral', 'general'])).min(1, '至少选择一种题型'),
  count: z.number().int().min(1).max(20),
  difficulty: z.number().int().min(1).max(3).optional()
})

const cancelSchema = z.object({ requestId: z.string().min(1).max(80) })

const followupSchema = z.object({
  requestId: z.string().min(1).max(80),
  provider: z.enum(['deepseek', 'doubao']).optional(),
  resumeId: z.number().int().positive().optional(),
  question: z.object({
    title: z.string().max(200).optional().default(''),
    content: z.string().trim().min(1).max(20000),
    reference_answer: z.string().max(20000).optional().default(''),
    followups: z.array(z.string().max(1000)).max(20).optional().default([])
  }),
  answer: z.string().max(50000).optional().default(''),
  asked: z.array(z.string().max(1000)).max(10).optional().default([])
})

export function registerAiIpc() {
  handle('ai:testConnection', testSchema, (input) => testProviderConnection(input))

  handleWithEvent('ai:generate', generateSchema, async (event, input) => {
    // 预检放在返回前：开关关闭、Key 缺失、模型名为空都会直接以错误信封返回
    const provider = await getProvider(input.provider)
    startGeneration({
      provider,
      input: { ...input, resumeSummary: getResumeContextSummary(input.resumeId) },
      emit: (payload) => {
        if (!event.sender.isDestroyed()) event.sender.send('ai:event', payload)
      }
    })
    return { requestId: input.requestId }
  })

  handle('ai:cancel', cancelSchema, ({ requestId }) => ({ cancelled: cancelGeneration(requestId) }))

  handleWithEvent('ai:followup', followupSchema, async (event, input) => {
    const provider = await getProvider(input.provider)
    startFollowup({
      provider,
      input: { ...input, resumeSummary: getResumeContextSummary(input.resumeId) },
      emit: (payload) => {
        if (!event.sender.isDestroyed()) event.sender.send('ai:event', payload)
      }
    })
    return { requestId: input.requestId }
  })

  handle('ai:followupCancel', cancelSchema, ({ requestId }) => ({ cancelled: cancelFollowup(requestId) }))

  handleWithEvent('ai:generateFromJd', jdGenerateSchema, async (event, input) => {
    const provider = await getProvider(input.provider)
    startJdGeneration({
      provider,
      input,
      emit: (payload) => {
        if (!event.sender.isDestroyed()) event.sender.send('ai:event', payload)
      }
    })
    return { requestId: input.requestId }
  })

  handle('ai:cancelJd', cancelSchema, ({ requestId }) => ({ cancelled: cancelJdGeneration(requestId) }))

  handleWithEvent('ai:pickJdFile', null, (event) => pickJdFile(event))
}
