function truncate(text, max) {
  const value = String(text || '').trim()
  return value.length > max ? `${value.slice(0, max)}…` : value
}

function parseDetail(value) {
  if (!value) return null
  try {
    return JSON.parse(value)
  } catch {
    return null
  }
}

/**
 * 整场总结 prompt：汇总各题表现，输出 Markdown 正文。
 */
export function buildSummaryMessages({ session, items }) {
  const system = [
    '你是一名面试教练，负责根据一整场模拟面试的表现写复盘总结。',
    '要求：',
    '1. 用 Markdown 输出，包含三个小节：## 整体表现、## 主要问题、## 下一步建议；',
    '2. 结论要基于给出的题目、回答与评分，不要编造未出现的内容；',
    '3. 主要问题按影响程度排序，指出具体题目或维度；',
    '4. 下一步建议要可执行，给出练习方向或改进方法；',
    '5. 整体 300-600 字，语气直接、克制，不要空话和客套；',
    '6. 只输出 JSON，不要 Markdown 代码块，不要任何解释文字。',
    '',
    '输出格式：{"summary":"Markdown 正文"}'
  ].join('\n')

  const blocks = items.map((item, index) => {
    const ai = parseDetail(item.ai_detail)
    const lines = [
      `第 ${index + 1} 题：${item.question?.title || ''}`,
      `题干：${truncate(item.question?.content, 400)}`,
      `回答：${truncate(item.answer_text, 600) || '（未作答）'}`,
      `用时：${Math.round(item.duration_sec || 0)} 秒`,
      `自评分：${item.self_score ?? '未评分'}`
    ]
    if (ai) {
      lines.push(`AI 评分：${item.ai_score ?? '未评分'}（${ai.verdict || '无结论'}）`)
      if (ai.gaps?.length) lines.push(`AI 指出的差距：${ai.gaps.join('；')}`)
    } else {
      lines.push('AI 评分：未评分')
    }
    return lines.join('\n')
  })

  const user = [
    `场次：${session.title}`,
    `总题数：${items.length}`,
    '',
    ...blocks
  ].join('\n')

  return [
    { role: 'system', content: system },
    { role: 'user', content: user }
  ]
}
