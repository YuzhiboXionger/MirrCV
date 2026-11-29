import { getDb } from '../index'

/** 把数据库行转成渲染层可用的结构：tags / followups 从 JSON 文本还原为数组 */
export function rowToQuestion(row) {
  if (!row) return null
  return {
    ...row,
    tags: parseJsonArray(row.tags),
    followups: parseJsonArray(row.followups)
  }
}

function parseJsonArray(value) {
  if (!value) return []
  try {
    const parsed = JSON.parse(value)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

/** 新增题目，返回完整行（含 id 与时间戳），供出题结果页直接展示 */
export function createQuestion(input) {
  const now = new Date().toISOString()
  const info = getDb()
    .prepare(
      `INSERT INTO questions
        (type, title, content, reference_answer, followups, tags, difficulty, source, favorite, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      input.type,
      input.title,
      input.content,
      input.reference_answer ?? '',
      JSON.stringify(input.followups ?? []),
      JSON.stringify(input.tags ?? []),
      input.difficulty ?? 2,
      input.source ?? 'manual',
      input.favorite ? 1 : 0,
      input.status ?? 'active',
      now,
      now
    )
  return getQuestion(Number(info.lastInsertRowid))
}

export function getQuestion(id) {
  return rowToQuestion(getDb().prepare('SELECT * FROM questions WHERE id = ?').get(id))
}

export function listQuestions({ source, status, limit = 50 } = {}) {
  const clauses = []
  const params = []
  if (source) {
    clauses.push('source = ?')
    params.push(source)
  }
  if (status) {
    clauses.push('status = ?')
    params.push(status)
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : ''
  const rows = getDb()
    .prepare(`SELECT * FROM questions ${where} ORDER BY id DESC LIMIT ?`)
    .all(...params, limit)
  return rows.map(rowToQuestion)
}

export function deleteQuestion(id) {
  return getDb().prepare('DELETE FROM questions WHERE id = ?').run(id).changes > 0
}

export function setQuestionStatus(id, status) {
  getDb()
    .prepare('UPDATE questions SET status = ?, updated_at = ? WHERE id = ?')
    .run(status, new Date().toISOString(), id)
  return getQuestion(id)
}
