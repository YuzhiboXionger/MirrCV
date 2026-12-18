import { z } from 'zod'

const text = () => z.string().catch('')
const textList = () => z.array(z.string()).catch([])

const EMPTY_BASIC = {
  name: '',
  phone: '',
  email: '',
  city: '',
  targetRole: '',
  yearsOfExperience: '',
  summary: ''
}
const EMPTY_SKILLS = { languages: [], frameworks: [], tools: [] }

/** 空简历结构，表单与 AI 抽取结果的默认形态保持一致 */
export function emptyResumeProfile() {
  return {
    basic: { ...EMPTY_BASIC },
    education: [],
    work: [],
    projects: [],
    skills: { ...EMPTY_SKILLS, languages: [], frameworks: [], tools: [] },
    certificates: []
  }
}

/**
 * 简历结构化 schema：
 * 所有字段都用 catch 兜底，模型少给字段或类型不标准时不至于整份简历解析失败；
 * 真正缺失或无法辨认的信息由用户在编辑表单里补齐。
 */
export const resumeProfileSchema = z.object({
  basic: z
    .object({
      name: text(),
      phone: text(),
      email: text(),
      city: text(),
      targetRole: text(),
      yearsOfExperience: text(),
      summary: text()
    })
    .catch({ ...EMPTY_BASIC }),
  education: z
    .array(
      z.object({
        school: text(),
        degree: text(),
        major: text(),
        startDate: text(),
        endDate: text()
      })
    )
    .catch([]),
  work: z
    .array(
      z.object({
        company: text(),
        role: text(),
        startDate: text(),
        endDate: text(),
        description: text()
      })
    )
    .catch([]),
  projects: z
    .array(
      z.object({
        name: text(),
        role: text(),
        startDate: text(),
        endDate: text(),
        tech: textList(),
        description: text()
      })
    )
    .catch([]),
  skills: z
    .object({
      languages: textList(),
      frameworks: textList(),
      tools: textList()
    })
    .catch({ languages: [], frameworks: [], tools: [] }),
  certificates: z
    .array(
      z.object({
        name: text(),
        date: text()
      })
    )
    .catch([])
})

export function buildResumeExtractMessages({ rawText, fileName = '' }) {
  const system = [
    '你是一名严谨的简历解析助手，请从候选人简历中提取结构化信息。',
    '要求：',
    '1. 只提取简历中明确出现的信息，不要编造或补全；无法确定的字段留空字符串或空数组；',
    '2. 日期尽量统一为 YYYY-MM，只有年份时只写 YYYY，结束时间若是“至今”写“至今”；',
    '3. 工作/项目描述保留关键职责、技术栈与可量化成果，整理成简洁的一段文字，条目之间用换行或分号分隔；',
    '4. 技能按编程语言、框架/技术、工具/平台分类，每项为一个短词；',
    '5. 只输出合法 JSON，不要 Markdown 代码块，不要任何解释文字。',
    '',
    '输出 JSON 结构：',
    '{"basic":{"name":"","phone":"","email":"","city":"","targetRole":"","yearsOfExperience":"","summary":""},"education":[{"school":"","degree":"","major":"","startDate":"","endDate":""}],"work":[{"company":"","role":"","startDate":"","endDate":"","description":""}],"projects":[{"name":"","role":"","startDate":"","endDate":"","tech":[""],"description":""}],"skills":{"languages":[""],"frameworks":[""],"tools":[""]},"certificates":[{"name":"","date":""}]}',
    '',
    '字段说明：yearsOfExperience 为工作年限概述（例如“5 年”或“3-5 年”）；summary 为候选人一句话概述或自我评价提炼（60 字以内）。'
  ].join('\n')

  const user = [
    fileName ? `简历文件名：${fileName}` : '',
    '简历文本如下（只使用以下内容，不要依赖外部信息）：',
    '<<<',
    rawText,
    '>>>',
    '请按上述 JSON 结构输出。'
  ]
    .filter(Boolean)
    .join('\n')

  return [
    { role: 'system', content: system },
    { role: 'user', content: user }
  ]
}
