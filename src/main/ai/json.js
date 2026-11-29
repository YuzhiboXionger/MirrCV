/**
 * 模型返回的 JSON 经常带 Markdown 代码块或前后解释，这里做宽松提取。
 * 解析失败返回 null，由调用方决定是否修复重试。
 */
export function parseJsonLoose(text) {
  if (!text || typeof text !== 'string') return null

  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```$/i, '')
    .trim()

  const direct = tryParse(cleaned)
  if (direct !== null) return direct

  const objectSlice = sliceBetween(cleaned, '{', '}')
  if (objectSlice) {
    const parsed = tryParse(objectSlice)
    if (parsed !== null) return parsed
  }

  const arraySlice = sliceBetween(cleaned, '[', ']')
  if (arraySlice) {
    const parsed = tryParse(arraySlice)
    if (parsed !== null) return parsed
  }

  return null
}

function tryParse(value) {
  try {
    return JSON.parse(value)
  } catch {
    return null
  }
}

function sliceBetween(text, startChar, endChar) {
  const start = text.indexOf(startChar)
  const end = text.lastIndexOf(endChar)
  if (start === -1 || end <= start) return ''
  return text.slice(start, end + 1)
}
