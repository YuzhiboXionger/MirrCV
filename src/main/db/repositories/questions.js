import { getDb } from '../index'

/** 把数据库行转成渲染层可用的结构：tags / followups 从 JSON 文本还原为数组 */
export function rowToQuestion(row) {
  if (!row) return null
  return {
    ...row,
    favorite: Boolean(row.favorite),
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

/** 白名单列，UPDATE 的字段名只能来自这里，避免拼接出可疑 SQL */
const UPDATABLE_COLUMNS = ['type', 'title', 'content', 'reference_answer', 'followups', 'tags', 'difficulty', 'favorite', 'status']

function toStoredValue(key, value) {
  if (key === 'tags' || key === 'followups') return JSON.stringify(value ?? [])
  if (key === 'favorite') return value ? 1 : 0
  return value
}

function buildWhere(filters = {}) {
  const clauses = []
  const params = []
  const { source, status, type, difficulty, favorite, tag, keyword } = filters

  if (source) {
    clauses.push('source = ?')
    params.push(source)
  }
  if (status) {
    clauses.push('status = ?')
    params.push(status)
  }
  if (type) {
    clauses.push('type = ?')
    params.push(type)
  }
  if (difficulty) {
    clauses.push('difficulty = ?')
    params.push(difficulty)
  }
  if (favorite) {
    clauses.push('favorite = 1')
  }
  if (tag) {
    // tags 以 JSON 数组存储，用带引号的子串匹配避免命中相似标签
    clauses.push('tags LIKE ?')
    params.push(`%"${tag}"%`)
  }
  if (keyword) {
    clauses.push('(title LIKE ? OR content LIKE ?)')
    params.push(`%${keyword}%`, `%${keyword}%`)
  }

  return { where: clauses.length ? `WHERE ${clauses.join(' AND ')}` : '', params }
}

export function listQuestions(filters = {}) {
  const { limit = 20, offset = 0 } = filters
  const { where, params } = buildWhere(filters)
  const rows = getDb()
    .prepare(`SELECT * FROM questions ${where} ORDER BY id DESC LIMIT ? OFFSET ?`)
    .all(...params, limit, offset)
  return rows.map(rowToQuestion)
}

export function countQuestions(filters = {}) {
  const { where, params } = buildWhere(filters)
  return Number(getDb().prepare(`SELECT COUNT(*) AS total FROM questions ${where}`).get(...params).total)
}

export function getQuestion(id) {
  return rowToQuestion(getDb().prepare('SELECT * FROM questions WHERE id = ?').get(id))
}

/** 新增题目，返回完整行（含 id 与时间戳） */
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

/** 按传入字段局部更新；未传的字段保持不变 */
export function updateQuestion(id, patch = {}) {
  const sets = []
  const params = []

  for (const key of UPDATABLE_COLUMNS) {
    if (!(key in patch) || patch[key] === undefined) continue
    sets.push(`${key} = ?`)
    params.push(toStoredValue(key, patch[key]))
  }

  if (sets.length === 0) return getQuestion(id)

  sets.push('updated_at = ?')
  params.push(new Date().toISOString())
  params.push(id)

  getDb().prepare(`UPDATE questions SET ${sets.join(', ')} WHERE id = ?`).run(...params)
  return getQuestion(id)
}

export function deleteQuestion(id) {
  return getDb().prepare('DELETE FROM questions WHERE id = ?').run(id).changes > 0
}

export function setQuestionStatus(id, status) {
  return updateQuestion(id, { status })
}

export function toggleFavorite(id) {
  const row = getDb().prepare('SELECT favorite FROM questions WHERE id = ?').get(id)
  if (!row) return null
  return updateQuestion(id, { favorite: !row.favorite })
}

/** 标签聚合：返回 [{ tag, count }]，按使用次数倒序 */
export function listTags() {
  const rows = getDb().prepare('SELECT tags FROM questions').all()
  const counts = new Map()
  for (const row of rows) {
    for (const tag of parseJsonArray(row.tags)) {
      counts.set(tag, (counts.get(tag) || 0) + 1)
    }
  }
  return [...counts.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag))
}

/** 随机抽题：只取正式题目，可按类型 / 难度 / 标签过滤 */
export function pickRandomQuestions({ count = 5, type, difficulty, tag } = {}) {
  const clauses = ["status = 'active'"]
  const params = []
  if (type) {
    clauses.push('type = ?')
    params.push(type)
  }
  if (difficulty) {
    clauses.push('difficulty = ?')
    params.push(difficulty)
  }
  if (tag) {
    clauses.push('tags LIKE ?')
    params.push(`%"${tag}"%`)
  }
  return getDb()
    .prepare(`SELECT * FROM questions WHERE ${clauses.join(' AND ')} ORDER BY RANDOM() LIMIT ?`)
    .all(...params, count)
    .map(rowToQuestion)
}

/** 按 id 批量取题，保持传入顺序；不存在的 id 直接忽略 */
export function listQuestionsByIds(ids = []) {
  if (ids.length === 0) return []
  const placeholders = ids.map(() => '?').join(', ')
  const rows = getDb().prepare(`SELECT * FROM questions WHERE id IN (${placeholders})`).all(...ids)
  const map = new Map(rows.map((row) => [row.id, rowToQuestion(row)]))
  return ids.map((id) => map.get(id)).filter(Boolean)
}

/** 写入 AI 质量评分；重评时整体覆盖并同步模型名 */
export function saveQualityScore(id, { score, detail, model }) {
  getDb()
    .prepare('UPDATE questions SET quality_score = ?, quality_detail = ?, quality_model = ?, updated_at = ? WHERE id = ?')
    .run(score ?? null, detail ?? null, model ?? null, new Date().toISOString(), id)
  return getQuestion(id)
}

/** 导出与判重需要的全量数据，避免分页限制影响导出结果 */
export function listAllQuestions() {
  return getDb()
    .prepare('SELECT * FROM questions ORDER BY id ASC')
    .all()
    .map(rowToQuestion)
}
