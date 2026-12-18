const TYPE_LABELS = {
  technical: '技术题',
  behavioral: '行为题（STAR）',
  general: '通用题'
}

const DIFFICULTY_LABELS = { 1: '简单', 2: '中等', 3: '困难' }

/**
 * 出题 prompt。
 * 只输出 JSON：结构越明确，后续 zod 校验通过率越高。
 */
export function buildGenerateMessages({ position, stack, types, count, difficulty, resumeSummary = '' }) {
  const typeText = types.map((type) => TYPE_LABELS[type] || type).join('、')
  const difficultyText = difficulty
    ? `难度统一为「${DIFFICULTY_LABELS[difficulty] || difficulty}」`
    : '难度分布合理，简单、中等、困难都要有'

  const system = [
    '你是资深技术面试官，负责为求职者准备模拟面试题。',
    '要求：',
    '1. 题目贴近真实面试，技术题要考察原理、取舍与实战，避免背诵式题面；',
    '2. 行为题按 STAR 结构设计，聚焦真实工作场景与冲突处理；',
    '3. 通用题覆盖职业规划、沟通协作、学习能力等；',
    '4. 每道题的参考答案给出 3-6 条要点，不要写成大段文章；',
    '5. 追问是面试官针对该题可能继续问的 1-2 个问题；',
    ...(resumeSummary
      ? ['6. 已提供候选人简历摘要时，请结合其项目、技能与经历出题，考察简历中声称掌握的能力，但题干不要泄露联系方式等隐私信息；']
      : []),
    `${resumeSummary ? '7' : '6'}. 只输出 JSON，不要 Markdown 代码块，不要任何解释文字。`,
    '',
    '输出格式（questions 为数组，数量必须与要求一致）：',
    '{"questions":[{"title":"一句话标题","type":"technical|behavioral|general","difficulty":1,"tags":["标签"],"content":"完整题干","reference_answer":"参考答案要点","followups":["追问"]}]}',
    '',
    '字段约束：type 只能是 technical、behavioral、general 之一；difficulty 只能是 1、2、3；tags 为 2-4 个中文短标签。'
  ].join('\n')

  const userLines = [
    `目标岗位：${position}`,
    `技术栈 / 业务方向：${stack || '不限'}`,
    `题型：${typeText}`,
    `数量：${count} 道`,
    `难度：${difficultyText}`
  ]
  if (resumeSummary) {
    userLines.push('', '候选人简历摘要（仅供出题贴合其经历，不要照搬隐私信息）：', resumeSummary)
  }
  userLines.push('请按上述 JSON 结构输出。')
  const user = userLines.join('\n')

  return [
    { role: 'system', content: system },
    { role: 'user', content: user }
  ]
}
