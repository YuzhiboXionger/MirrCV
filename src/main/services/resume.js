import { getProvider } from '../ai'
import { buildMatchMessages, matchResultSchema } from '../ai/prompts/match'
import { buildResumeExtractMessages, emptyResumeProfile, resumeProfileSchema } from '../ai/prompts/resume'
import { logAiUsage } from '../ai/usage'
import {
  createMatch,
  createResume,
  deleteResume,
  getResume,
  listMatches,
  listResumes,
  updateResume
} from '../db/repositories/resumes'
import { RESUME_FILE_MAX_CHARS } from './resume-file'

/** AI 抽取时最多发送的正文字符数；超出部分不发送并在界面提醒用户 */
export const RESUME_AI_MAX_CHARS = 30000
export const RESUME_JD_MAX_CHARS = 20000
const RESUME_SUMMARY_MAX_CHARS = 1600

function createError(code, message) {
  const err = new Error(message)
  err.code = code
  return err
}

function compact(text, max) {
  return String(text || '').replace(/\s+/g, ' ').trim().slice(0, max)
}

/** 把结构化简历压缩成一段文字，供出题、追问与 JD 匹配作为上下文 */
export function buildResumeSummary(profile) {
  if (!profile || typeof profile !== 'object') return ''

  const lines = []
  const basic = profile.basic || {}
  const header = [basic.name, basic.targetRole, basic.yearsOfExperience].filter(Boolean)
  if (header.length) lines.push(`候选人：${header.join('｜')}`)
  if (basic.summary) lines.push(`概述：${compact(basic.summary, 200)}`)

  const skills = profile.skills || {}
  const allSkills = [...(skills.languages || []), ...(skills.frameworks || []), ...(skills.tools || [])].filter(Boolean)
  if (allSkills.length) lines.push(`技能：${allSkills.join('、')}`)

  if (Array.isArray(profile.work) && profile.work.length) {
    lines.push('工作经历：')
    profile.work.slice(0, 5).forEach((item) => {
      const meta = [item.company, item.role, [item.startDate, item.endDate].filter(Boolean).join('~')]
        .filter(Boolean)
        .join('｜')
      const desc = compact(item.description, 160)
      lines.push(`- ${meta}${desc ? `：${desc}` : ''}`)
    })
  }

  if (Array.isArray(profile.projects) && profile.projects.length) {
    lines.push('项目经历：')
    profile.projects.slice(0, 4).forEach((item) => {
      const meta = [item.name, item.role].filter(Boolean).join('｜')
      const tech = Array.isArray(item.tech) && item.tech.length ? `（技术：${item.tech.join('、')}）` : ''
      const desc = compact(item.description, 140)
      lines.push(`- ${meta}${tech}${desc ? `：${desc}` : ''}`)
    })
  }

  if (Array.isArray(profile.education) && profile.education.length) {
    const edu = profile.education
      .slice(0, 3)
      .map((item) => [item.school, item.degree, item.major].filter(Boolean).join(' '))
      .filter(Boolean)
      .join('；')
    if (edu) lines.push(`教育经历：${edu}`)
  }

  const summary = lines.join('\n')
  return summary.length > RESUME_SUMMARY_MAX_CHARS ? `${summary.slice(0, RESUME_SUMMARY_MAX_CHARS)}…` : summary
}

/** 读取简历并生成上下文摘要；resumeId 为空或简历不存在时返回空字符串 */
export function getResumeContextSummary(resumeId) {
  if (!resumeId) return ''
  const resume = getResume(resumeId)
  return resume ? buildResumeSummary(resume.profile) : ''
}

export function listResumeRecords() {
  return listResumes()
}

export function getResumeRecord(id) {
  return getResume(id)
}

export async function extractResume({ rawText, fileName = '' }) {
  const cleaned = String(rawText || '').trim()
  if (!cleaned) throw createError('RESUME_EMPTY', '请先上传简历或粘贴简历文本')

  const truncated = cleaned.length > RESUME_AI_MAX_CHARS
  const usedText = truncated ? cleaned.slice(0, RESUME_AI_MAX_CHARS) : cleaned

  const provider = await getProvider()
  const startedAt = Date.now()

  try {
    const { data, usage, repaired } = await provider.chatJSON({
      messages: buildResumeExtractMessages({ rawText: usedText, fileName }),
      schema: resumeProfileSchema,
      temperature: 0.2
    })

    logAiUsage({
      provider: provider.id,
      model: provider.model,
      kind: 'resume-extract',
      ok: true,
      latencyMs: Date.now() - startedAt,
      usage
    })

    return {
      profile: data,
      truncated,
      totalChars: cleaned.length,
      usedChars: usedText.length,
      provider: provider.id,
      model: provider.model,
      repaired: Boolean(repaired),
      usage
    }
  } catch (err) {
    logAiUsage({
      provider: provider.id,
      model: provider.model,
      kind: 'resume-extract',
      ok: false,
      latencyMs: Date.now() - startedAt,
      errorCode: err.code || 'AI_ERROR'
    })
    throw err
  }
}

export function createResumeRecord({ name, fileName = '', fileType = 'paste', rawText, profile }) {
  const text = String(rawText || '').trim()
  if (!text) throw createError('RESUME_EMPTY', '简历文本不能为空')
  if (text.length > RESUME_FILE_MAX_CHARS) {
    throw createError('RESUME_TOO_LONG', `简历文本不能超过 ${RESUME_FILE_MAX_CHARS} 字，请精简后再保存`)
  }

  const parsed = resumeProfileSchema.parse(profile ?? emptyResumeProfile())
  const finalName = String(name || parsed.basic?.name || fileName || '未命名简历').trim().slice(0, 80) || '未命名简历'

  return createResume({
    name: finalName,
    fileName: fileName || '',
    fileType,
    source: fileType === 'paste' ? 'paste' : 'upload',
    rawText: text,
    profile: parsed
  })
}

export function updateResumeRecord({ id, name, profile }) {
  const existing = getResume(id)
  if (!existing) throw createError('RESUME_NOT_FOUND', '简历不存在或已被删除')

  const patch = {}
  if (name !== undefined) patch.name = String(name).trim().slice(0, 80) || existing.name
  if (profile !== undefined) patch.profile = resumeProfileSchema.parse(profile ?? emptyResumeProfile())

  return updateResume(id, patch)
}

export function removeResumeRecord(id) {
  return { removed: deleteResume(id) }
}

export function listResumeMatches(resumeId) {
  return listMatches(resumeId)
}

export async function matchResume({ resumeId, jdText, provider: providerId }) {
  const resume = getResume(resumeId)
  if (!resume) throw createError('RESUME_NOT_FOUND', '简历不存在或已被删除')

  const jd = String(jdText || '').trim()
  if (jd.length < 20) throw createError('INVALID_ARGUMENT', 'JD 文本至少 20 个字')
  const trimmedJd = jd.slice(0, RESUME_JD_MAX_CHARS)

  const provider = await getProvider(providerId)
  const startedAt = Date.now()

  try {
    const { data, usage } = await provider.chatJSON({
      messages: buildMatchMessages({
        resumeSummary: buildResumeSummary(resume.profile),
        jdText: trimmedJd
      }),
      schema: matchResultSchema,
      temperature: 0.2
    })

    logAiUsage({
      provider: provider.id,
      model: provider.model,
      kind: 'resume-match',
      ok: true,
      latencyMs: Date.now() - startedAt,
      usage
    })

    return createMatch({ resumeId, jdText: trimmedJd, result: data, aiModel: provider.model })
  } catch (err) {
    logAiUsage({
      provider: provider.id,
      model: provider.model,
      kind: 'resume-match',
      ok: false,
      latencyMs: Date.now() - startedAt,
      errorCode: err.code || 'AI_ERROR'
    })
    throw err
  }
}
