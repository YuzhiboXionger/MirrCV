/**
 * 题目质量评分 prompt。
 * 一次最多评 20 道，按 index 对齐结果，避免模型重排题目导致分数错位。
 */
export function buildQualityMessages(questions) {
  const system = [
    '你是面试题库的质量审核员。请逐题评估题目作为模拟面试题的质量。',
    '评分维度（综合成一个 0-100 的分数）：',
    '- 题面是否清晰、无歧义；',
    '- 是否真正考察能力，而不是背诵百科；',
    '- 参考答案是否准确、覆盖关键点；',
    '- 难度与标签是否合理。',
    '要求：',
    '1. 严格按输入顺序，用 index 对应每道题（index 从 0 开始）；',
    '2. comment 用一句话指出主要问题或亮点，不超过 60 字；',
    '3. 只输出 JSON，不要 Markdown 代码块。',
    '',
    '输出格式：',
    '{"items":[{"index":0,"score":82,"comment":"题面清晰，参考答案覆盖了核心要点"}]}'
  ].join('\n')

  const payload = questions.map((question, index) => ({
    index,
    title: question.title,
    type: question.type,
    difficulty: question.difficulty,
    content: question.content,
    reference_answer: question.reference_answer || ''
  }))

  const user = `请评估以下题目：\n${JSON.stringify({ questions: payload })}`

  return [
    { role: 'system', content: system },
    { role: 'user', content: user }
  ]
}
