import { DIMENSION_NAMES } from '../ai/prompts/score'
import { getDb } from '../db'

const DIMENSION_MAX = 25

function parseJson(value) {
  if (!value) return null
  try {
    return JSON.parse(value)
  } catch {
    return null
  }
}

function round1(value) {
  return Math.round(value * 10) / 10
}

/**
 * 取最近 limit 场已结束的面试（limit 为 0 表示全部），按时间正序返回，
 * 保证折线图从左到右是时间顺序。
 */
function getFinishedSessions(limit) {
  if (limit > 0) {
    return getDb()
      .prepare(
        `SELECT id, title, started_at, finished_at, total_score
         FROM sessions WHERE status = 'finished'
         ORDER BY id DESC LIMIT ?`
      )
      .all(limit)
      .reverse()
  }
  return getDb()
    .prepare(
      `SELECT id, title, started_at, finished_at, total_score
       FROM sessions WHERE status = 'finished'
       ORDER BY id ASC`
    )
    .all()
}

function getSessionItems(sessionIds) {
  if (sessionIds.length === 0) return []
  const placeholders = sessionIds.map(() => '?').join(',')
  return getDb()
    .prepare(
      `SELECT session_id, answer_text, answer_mode, self_score, ai_score, ai_detail, question_snapshot
       FROM session_items WHERE session_id IN (${placeholders})`
    )
    .all(...sessionIds)
}

/** 题目快照里的标签，用于标签均分与覆盖率 */
function snapshotTags(item) {
  const snapshot = parseJson(item.question_snapshot)
  const tags = snapshot?.tags
  return Array.isArray(tags) ? tags.filter((tag) => typeof tag === 'string' && tag.trim()) : []
}

function isAnswered(item) {
  return item.answer_mode !== 'skipped' && Boolean(String(item.answer_text || '').trim())
}

/** 标签覆盖率基于全部历史，不随统计时间范围变化 */
function getCoverage() {
  const db = getDb()
  const bankCounts = new Map()
  for (const row of db.prepare("SELECT tags FROM questions WHERE status = 'active'").all()) {
    const tags = parseJson(row.tags)
    if (!Array.isArray(tags)) continue
    for (const tag of tags) {
      if (typeof tag !== 'string' || !tag.trim()) continue
      bankCounts.set(tag, (bankCounts.get(tag) || 0) + 1)
    }
  }

  const practicedCounts = new Map()
  const rows = db
    .prepare(
      `SELECT i.question_snapshot, i.answer_text, i.answer_mode
       FROM session_items i JOIN sessions s ON s.id = i.session_id
       WHERE s.status = 'finished'`
    )
    .all()
  for (const row of rows) {
    if (!isAnswered(row)) continue
    for (const tag of snapshotTags(row)) {
      practicedCounts.set(tag, (practicedCounts.get(tag) || 0) + 1)
    }
  }

  const all = [...bankCounts.entries()].map(([tag, questions]) => ({
    tag,
    questions,
    practiced: practicedCounts.get(tag) || 0
  }))

  return {
    covered: all.filter((item) => item.practiced > 0).length,
    totalTags: all.length,
    practiced: all
      .filter((item) => item.practiced > 0)
      .sort((a, b) => b.practiced - a.practiced || a.tag.localeCompare(b.tag))
      .slice(0, 10),
    never: all
      .filter((item) => item.practiced === 0)
      .sort((a, b) => b.questions - a.questions || a.tag.localeCompare(b.tag))
  }
}

/**
 * 统计聚合：总分趋势、四维雷达、标签均分、高频失分点与覆盖率。
 * 分数口径与复盘页一致：场次总分为自评分平均，题目均分优先取 AI 分、否则取自评分。
 */
export function getStats({ limit = 10 } = {}) {
  const sessions = getFinishedSessions(limit)
  const items = getSessionItems(sessions.map((session) => session.id))

  const dimensionTotals = new Map(DIMENSION_NAMES.map((name) => [name, { sum: 0, count: 0 }]))
  const tagTotals = new Map()
  const gapCounts = new Map()
  let answeredItems = 0
  let aiScoredItems = 0
  let totalScoreSum = 0
  let totalScoreCount = 0

  for (const session of sessions) {
    if (session.total_score != null) {
      totalScoreSum += Number(session.total_score)
      totalScoreCount += 1
    }
  }

  for (const item of items) {
    if (isAnswered(item)) answeredItems += 1

    const score = item.ai_score != null ? Number(item.ai_score) : item.self_score != null ? Number(item.self_score) : null
    if (score != null && isAnswered(item)) {
      for (const tag of snapshotTags(item)) {
        const entry = tagTotals.get(tag) || { sum: 0, count: 0 }
        entry.sum += score
        entry.count += 1
        tagTotals.set(tag, entry)
      }
    }

    const detail = parseJson(item.ai_detail)
    if (!detail) continue
    aiScoredItems += 1

    if (Array.isArray(detail.dimensions)) {
      for (const dimension of detail.dimensions) {
        const target = dimensionTotals.get(dimension?.name)
        if (!target || typeof dimension.score !== 'number') continue
        target.sum += Math.min(DIMENSION_MAX, Math.max(0, dimension.score))
        target.count += 1
      }
    }

    if (Array.isArray(detail.gaps)) {
      for (const raw of detail.gaps) {
        const text = String(raw || '').replace(/\s+/g, ' ').trim()
        if (!text) continue
        gapCounts.set(text, (gapCounts.get(text) || 0) + 1)
      }
    }
  }

  return {
    sessions: sessions.map((session) => ({
      id: session.id,
      title: session.title,
      date: session.finished_at || session.started_at,
      totalScore: session.total_score == null ? null : Number(session.total_score)
    })),
    totals: {
      sessionCount: sessions.length,
      averageTotalScore: totalScoreCount ? round1(totalScoreSum / totalScoreCount) : null,
      answeredItems,
      aiScoredItems
    },
    radar: {
      sampleCount: aiScoredItems,
      max: DIMENSION_MAX,
      dimensions: DIMENSION_NAMES.map((name) => {
        const entry = dimensionTotals.get(name)
        return {
          name,
          average: entry.count ? round1(entry.sum / entry.count) : 0,
          count: entry.count
        }
      })
    },
    tags: [...tagTotals.entries()]
      .map(([tag, entry]) => ({ tag, average: round1(entry.sum / entry.count), count: entry.count }))
      .sort((a, b) => b.average - a.average || b.count - a.count)
      .slice(0, 10),
    gaps: [...gapCounts.entries()]
      .map(([text, count]) => ({ text, count }))
      .sort((a, b) => b.count - a.count || a.text.localeCompare(b.text))
      .slice(0, 5),
    coverage: getCoverage()
  }
}
