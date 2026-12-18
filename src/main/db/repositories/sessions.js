import { getDb, transaction } from '../index'
import { listSessionItems } from './session-items'

function parseConfig(value) {
  if (!value) return null
  try {
    return JSON.parse(value)
  } catch {
    return null
  }
}

export function rowToSession(row) {
  if (!row) return null
  return {
    ...row,
    timer_enabled: Boolean(row.timer_enabled),
    config: parseConfig(row.config)
  }
}

export function getSession(id) {
  const session = rowToSession(getDb().prepare('SELECT * FROM sessions WHERE id = ?').get(id))
  if (!session) return null
  session.items = listSessionItems(id)
  return session
}

/**
 * 创建会话并写入题目快照，全程一个事务：
 * 快照保证题目后续被编辑或删除时，本场面试的题干与参考答案不变。
 */
export function createSession({ title, config = null, timerEnabled = true, items = [] }) {
  return transaction((conn) => {
    const now = new Date().toISOString()
    const info = conn
      .prepare(
        `INSERT INTO sessions (title, config, timer_enabled, status, started_at)
         VALUES (?, ?, ?, 'in_progress', ?)`
      )
      .run(title, config ? JSON.stringify(config) : null, timerEnabled ? 1 : 0, now)

    const sessionId = Number(info.lastInsertRowid)
    const insertItem = conn.prepare(
      `INSERT INTO session_items
        (session_id, question_id, order_index, question_snapshot, answer_text, answer_mode, duration_sec, created_at)
       VALUES (?, ?, ?, ?, NULL, 'keyboard', 0, ?)`
    )
    items.forEach((item, index) => {
      insertItem.run(sessionId, item.question_id ?? null, index, JSON.stringify(item.snapshot), now)
    })

    return getSession(sessionId)
  })
}

/** 最近一场进行中的会话，用于启动时的断点恢复 */
export function getInProgressSession() {
  return rowToSession(
    getDb().prepare("SELECT * FROM sessions WHERE status = 'in_progress' ORDER BY id DESC LIMIT 1").get()
  )
}

export function setTimerEnabled(id, enabled) {
  getDb().prepare('UPDATE sessions SET timer_enabled = ? WHERE id = ?').run(enabled ? 1 : 0, id)
  return rowToSession(getDb().prepare('SELECT * FROM sessions WHERE id = ?').get(id))
}

/** 记录本场面试的追问背景简历，null 表示不使用简历背景 */
export function setSessionResume(id, resumeId) {
  const row = getDb().prepare('SELECT config FROM sessions WHERE id = ?').get(id)
  if (!row) return null
  const config = parseConfig(row.config) || {}
  config.resumeId = resumeId || null
  getDb().prepare('UPDATE sessions SET config = ? WHERE id = ?').run(JSON.stringify(config), id)
  return rowToSession(getDb().prepare('SELECT * FROM sessions WHERE id = ?').get(id))
}

/** 结束会话：空白作答标记为跳过，再落结束时间 */
export function finishSession(id) {
  const now = new Date().toISOString()
  const db = getDb()
  db.prepare(
    `UPDATE session_items SET answer_mode = 'skipped'
     WHERE session_id = ? AND (answer_text IS NULL OR TRIM(answer_text) = '')`
  ).run(id)
  db.prepare("UPDATE sessions SET status = 'finished', finished_at = ? WHERE id = ? AND status = 'in_progress'").run(
    now,
    id
  )
  return getSession(id)
}

export function listSessions({ limit = 20, offset = 0 } = {}) {
  return getDb()
    .prepare(
      `SELECT s.*,
         (SELECT COUNT(*) FROM session_items i WHERE i.session_id = s.id) AS item_count,
         (SELECT COUNT(*) FROM session_items i WHERE i.session_id = s.id AND i.answer_mode = 'skipped') AS skipped_count,
         (SELECT COALESCE(SUM(duration_sec), 0) FROM session_items i WHERE i.session_id = s.id) AS total_duration
       FROM sessions s
       ORDER BY s.id DESC
       LIMIT ? OFFSET ?`
    )
    .all(limit, offset)
    .map(rowToSession)
}

export function countSessions() {
  return Number(getDb().prepare('SELECT COUNT(*) AS total FROM sessions').get().total)
}

/**
 * 场次总分 = 自评分平均，未评分的题目不计入。
 * 没有任何自评分时置空，避免把 0 分误当成真实成绩。
 */
export function recomputeTotalScore(sessionId) {
  const row = getDb()
    .prepare(
      'SELECT AVG(self_score) AS avg_score FROM session_items WHERE session_id = ? AND self_score IS NOT NULL'
    )
    .get(sessionId)
  const total = row?.avg_score == null ? null : Math.round(Number(row.avg_score) * 10) / 10
  getDb().prepare('UPDATE sessions SET total_score = ? WHERE id = ?').run(total, sessionId)
  return total
}

export function updateSessionSummary(id, summary) {
  getDb().prepare('UPDATE sessions SET summary = ? WHERE id = ?').run(summary, id)
  return getSession(id)
}

/** 删除会话；session_items 由外键 ON DELETE CASCADE 一并清除 */
export function deleteSession(id) {
  return getDb().prepare('DELETE FROM sessions WHERE id = ?').run(id).changes > 0
}
