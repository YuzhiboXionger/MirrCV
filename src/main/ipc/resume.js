import { z } from 'zod'
import {
  createResumeRecord,
  extractResume,
  getResumeRecord,
  listResumeMatches,
  listResumeRecords,
  matchResume,
  removeResumeRecord,
  updateResumeRecord
} from '../services/resume'
import { pickResumeFile } from '../services/resume-file'
import { handle, handleWithEvent } from './respond'

const idSchema = z.object({ id: z.number().int().positive() })
const resumeIdSchema = z.object({ resumeId: z.number().int().positive() })
const fileTypeSchema = z.enum(['pdf', 'docx', 'txt', 'paste'])

const extractSchema = z.object({
  rawText: z
    .string()
    .trim()
    .min(1, '请先上传简历或粘贴文本')
    .max(50000, '简历文本超过 50000 字，请精简后再抽取'),
  fileName: z.string().max(200).optional().default('')
})

const createSchema = z.object({
  name: z.string().max(80).optional().default(''),
  fileName: z.string().max(200).optional().default(''),
  fileType: fileTypeSchema.optional().default('paste'),
  rawText: z
    .string()
    .trim()
    .min(1, '简历文本不能为空')
    .max(50000, '简历文本超过 50000 字，请精简后再保存'),
  profile: z.unknown().optional()
})

const updateSchema = z.object({
  id: z.number().int().positive(),
  name: z.string().max(80).optional(),
  profile: z.unknown().optional()
})

const matchSchema = z.object({
  resumeId: z.number().int().positive(),
  jdText: z.string().trim().min(20, 'JD 文本至少 20 个字').max(20000, 'JD 文本不能超过 20000 字'),
  provider: z.enum(['deepseek', 'doubao']).optional()
})

export function registerResumeIpc() {
  handleWithEvent('resume:pickFile', null, (event) => pickResumeFile(event))

  handle('resume:extract', extractSchema, (input) => extractResume(input))

  handle('resume:list', null, () => listResumeRecords())

  handle('resume:get', idSchema, ({ id }) => getResumeRecord(id))

  handle('resume:create', createSchema, (input) => createResumeRecord(input))

  handle('resume:update', updateSchema, (input) => updateResumeRecord(input))

  handle('resume:remove', idSchema, ({ id }) => removeResumeRecord(id))

  handle('resume:listMatches', resumeIdSchema, ({ resumeId }) => listResumeMatches(resumeId))

  handle('resume:matchJd', matchSchema, (input) => matchResume(input))
}
