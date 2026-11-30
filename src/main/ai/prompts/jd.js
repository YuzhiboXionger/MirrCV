const TYPE_LABELS = {
  technical: '技术题',
  behavioral: '行为题（STAR）',
  general: '通用题'
}

const DIFFICULTY_LABELS = { 1: '简单', 2: '中等', 3: '困难' }

/**
 * JD 出题 prompt：要求模型先从岗位描述中提炼考察点，再据此出题。
 * 输出结构与普通出题一致，方便复用同一套校验与入库逻辑。
 */
export function buildJdGenerateMessages({ jdText, position, types, count, difficulty }) {
  const typeText = types.map((type) => TYPE_LABELS[type] || type).join('、')
  const difficultyText = difficulty
    ? `难度统一为「${DIFFICULTY_LABELS[difficulty] || difficulty}」`
    : '难度分布合理，简单、中等、困难都要有'

  const system = [
    '你是资深技术面试官，负责根据真实的岗位描述（JD）为求职者准备模拟面试题。',
    '要求：',
    '1. 先从 JD 中提炼出该岗位最核心的 3-6 个考察点（技能、业务场景、职责要求）；',
    '2. 题目必须紧扣这些考察点，能体现岗位真实工作内容，避免空泛的通识题；',
    '3. 技术题考察原理、取舍与实战，行为题按 STAR 结构设计，通用题覆盖职业规划与协作；',
    '4. 每道题参考答案给出 3-6 条要点，追问 1-2 个；',
    '5. 只输出 JSON，不要 Markdown 代码块，不要任何解释文字。',
    '',
    '输出格式（questions 为数组，数量必须与要求一致）：',
    '{"questions":[{"title":"一句话标题","type":"technical|behavioral|general","difficulty":1,"tags":["标签"],"content":"完整题干","reference_answer":"参考答案要点","followups":["追问"]}]}',
    '',
    '字段约束：type 只能是 technical、behavioral、general 之一；difficulty 只能是 1、2、3；tags 为 2-4 个中文短标签。'
  ].join('\n')

  const user = [
    `目标岗位：${position || '请从 JD 中判断'}`,
    `题型：${typeText}`,
    `数量：${count} 道`,
    `难度：${difficultyText}`,
    '',
    '岗位描述（JD）：',
    '"""',
    jdText,
    '"""',
    '',
    '请先在心里提炼考察点，再直接按上述 JSON 结构输出题目。'
  ].join('\n')

  return [
    { role: 'system', content: system },
    { role: 'user', content: user }
  ]
}
