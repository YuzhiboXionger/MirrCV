/**
 * 追问 prompt：基于候选人当前回答，生成 1-2 个更深入的追问。
 * 只输出追问本身，方便渲染层直接展示。
 */
export function buildFollowupMessages({ question, answer, asked = [], resumeSummary = '' }) {
  const system = [
    '你是一名经验丰富的面试官，正在一场模拟面试中针对候选人的回答继续追问。',
    '要求：',
    '1. 追问要顺着候选人的回答往下挖，考察其思路、取舍、边界条件或真实经历，避免泛泛而谈；',
    '2. 优先追问回答中含糊、缺乏验证或明显可以深挖的点；',
    '3. 生成 1-2 个追问，每个一行，口语化，像当面提问；',
    '4. 不要重复已经问过的追问；',
    '5. 不要输出解释、评语、编号或客套话，只输出追问本身。'
  ].join('\n')

  const lines = [`题目：${question.title || ''}`, `题干：${question.content}`]

  if (question.reference_answer) {
    lines.push(`参考答案要点（仅供你判断考察方向，不要直接透露给候选人）：${question.reference_answer}`)
  }
  if (question.followups?.length) {
    lines.push(`预设追问（可参考，不必重复）：${question.followups.join('；')}`)
  }
  if (resumeSummary) {
    lines.push(`候选人简历背景（可结合其经历追问，但不要逐条复述或泄露隐私）：\n${resumeSummary}`)
  }
  lines.push(`候选人回答：${answer?.trim() || '（候选人尚未作答）'}`)
  if (asked.length) {
    lines.push(`已经问过的追问：${asked.join('；')}`)
  }

  return [
    { role: 'system', content: system },
    { role: 'user', content: lines.join('\n') }
  ]
}
