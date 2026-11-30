import { getDb } from '../index'

function parseSnapshot(value) {
  if (!value) return null
  try {
    return JSON.parse(value)
  } catch {
    return null
  }
}

/** 数据库行 → 渲染层结构：question_snapshot 还原为对象 */
export function rowToSessionItem(row) {
  if (!row) return null
  return {
    ...row,
    question: parseSnapshot(row.question_snapshot)
  }
}

export function listSessionItems(sessionId) {
  return getDb()
    .prepare('SELECT * FROM session_items WHERE session_id = ? ORDER BY order_index ASC')
    .all(sessionId)
    .map(rowToSessionItem)
}

export function getSessionItem(id) {
  return rowToSessionItem(getDb().prepare('SELECT * FROM session_items WHERE id = ?').get(id))
}

/**
 * 保存作答。只有进行中的会话可写，已结束的会话保持只读。
 * answerText 与 durationSec 都是局部更新，未传的字段保持原值。
 */
export function saveAnswer(itemId, { answerText, durationSec, answerMode } = {}) {
  const sets = []
  const params = []

  if (answerText !== undefined) {
    sets.push('answer_text = ?', 'answer_mode = ?')
    params.push(answerText, answerMode || 'keyboard')
  }
  if (durationSec !== undefined) {
    sets.push('duration_sec = ?')
    params.push(Math.max(0, Math.round(durationSec)))
  }

  if (sets.length === 0) return getSessionItem(itemId)

  params.push(itemId)
  getDb()
    .prepare(
      `UPDATE session_items SET ${sets.join(', ')}
       WHERE id = ? AND session_id IN (SELECT id FROM sessions WHERE status = 'in_progress')`
    )
    .run(...params)
  return getSessionItem(itemId)
}

/** 复盘写入自评分与笔记；selfScore 传 null 表示清除评分 */
export function saveSelfReview(itemId, { selfScore, selfNote } = {}) {
  const sets = []
  const params = []

  if (selfScore !== undefined) {
    sets.push('self_score = ?')
    params.push(selfScore === null ? null : Math.min(100, Math.max(0, Math.round(selfScore))))
  }
  if (selfNote !== undefined) {
    sets.push('self_note = ?')
    params.push(selfNote)
  }

  if (sets.length === 0) return getSessionItem(itemId)

  params.push(itemId)
  getDb().prepare(`UPDATE session_items SET ${sets.join(', ')} WHERE id = ?`).run(...params)
  return getSessionItem(itemId)
}

/** 写入 AI 评分；重评时整体覆盖并同步 ai_model */
export function saveAiScore(itemId, { aiScore, aiDetail, aiModel }) {
  getDb()
    .prepare('UPDATE session_items SET ai_score = ?, ai_detail = ?, ai_model = ? WHERE id = ?')
    .run(aiScore ?? null, aiDetail ?? null, aiModel ?? null, itemId)
  return getSessionItem(itemId)
}
