export const DIMENSION_NAMES = ['准确性', '完整性', '结构性', '表达力']

/**
 * 单题 AI 评分 prompt。
 * 固定四维度、各 25 分，要求严格 JSON，便于后端归一化与前端稳定展示。
 */
export function buildScoreMessages({ question, answer, durationSec }) {
  const system = [
    '你是一名严格但公允的技术面试官，负责给候选人的回答打分。',
    '评分维度固定为四个，各 25 分，满分 100：',
    '1. 准确性：事实、概念、方案是否正确；',
    '2. 完整性：是否覆盖关键点，有无明显遗漏；',
    '3. 结构性：是否分层表达，技术题有无取舍与权衡；',
    '4. 表达力：是否凝练、可听懂，行为题是否符合 STAR。',
    '要求：',
    '- 分数要与回答质量匹配，不要一味给高分；未作答或答非所问应给低分；',
    '- 每个维度给出 1 句点评，指出扣分点；',
    '- 优点、差距、改进建议各给 1-3 条，具体可执行，避免空话；',
    '- 语音转写文本可能含同音错字，评分时容忍这类识别错误；',
    '- 只输出 JSON，不要 Markdown 代码块，不要任何解释文字。',
    '',
    '输出格式：',
    '{"score":78,"dimensions":[{"name":"准确性","score":21,"comment":"…"},{"name":"完整性","score":18,"comment":"…"},{"name":"结构性","score":20,"comment":"…"},{"name":"表达力","score":19,"comment":"…"}],"verdict":"合格","strengths":["…"],"gaps":["…"],"improvements":["…"]}',
    '',
    '字段约束：dimensions 必须恰好包含准确性、完整性、结构性、表达力四项；每项 score 为 0-25；score 为四项之和。'
  ].join('\n')

  const user = [
    `题目：${question?.title || ''}`,
    `题干：${question?.content || ''}`,
    `参考答案要点：${question?.reference_answer || '（无）'}`,
    `候选人用时：${Math.round(durationSec || 0)} 秒`,
    `候选人回答：${answer?.trim() || '（未作答）'}`
  ].join('\n')

  return [
    { role: 'system', content: system },
    { role: 'user', content: user }
  ]
}
