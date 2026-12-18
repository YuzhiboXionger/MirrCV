import { z } from 'zod'

export const matchResultSchema = z.object({
  score: z.coerce.number().min(0).max(100).catch(0),
  summary: z.string().catch(''),
  matchedKeywords: z.array(z.string()).catch([]),
  strengths: z.array(z.string()).catch([]),
  gaps: z.array(z.string()).catch([]),
  suggestions: z.array(z.string()).catch([])
})

/** JD 匹配分析：对比简历摘要与岗位描述，输出匹配度、优势、差距与准备建议 */
export function buildMatchMessages({ resumeSummary, jdText }) {
  const system = [
    '你是资深招聘顾问，请对比候选人简历与岗位 JD，评估匹配度并给出求职准备建议。',
    '要求：',
    '1. score 为 0-100 的整数匹配度，综合岗位硬性要求、技能重合度与经验相关度判断；',
    '2. matchedKeywords 列出 JD 中候选人已覆盖的关键要求，3-8 个短词；',
    '3. strengths 列出候选人的主要优势，2-5 条，每条一句话，尽量引用简历中的事实；',
    '4. gaps 列出与 JD 的关键差距，2-5 条，例如缺少某项技能、行业经验或量化成果；',
    '5. suggestions 给出可执行的面试准备或补强建议，2-5 条；',
    '6. 不要编造简历中不存在的信息；只输出合法 JSON，不要 Markdown 代码块，不要解释文字。',
    '',
    '输出 JSON 结构：',
    '{"score":0,"summary":"","matchedKeywords":[""],"strengths":[""],"gaps":[""],"suggestions":[""]}'
  ].join('\n')

  const user = [
    '候选人简历摘要：',
    '<<<',
    resumeSummary || '（简历信息为空）',
    '>>>',
    '',
    '岗位描述（JD）：',
    '<<<',
    jdText,
    '>>>',
    '请按上述 JSON 结构输出。'
  ].join('\n')

  return [
    { role: 'system', content: system },
    { role: 'user', content: user }
  ]
}
