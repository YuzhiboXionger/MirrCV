import { getDb } from '../index'

function parseDays(value) {
  if (!value) return []
  try {
    const parsed = JSON.parse(value)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function rowToPlan(row) {
  if (!row) return null
  return { ...row, days: parseDays(row.days) }
}

export function listPlans() {
  return getDb().prepare('SELECT * FROM review_plans ORDER BY id DESC').all().map(rowToPlan)
}

export function getPlan(id) {
  return rowToPlan(getDb().prepare('SELECT * FROM review_plans WHERE id = ?').get(id))
}

export function createPlan({ name, tag = null, days }) {
  const now = new Date().toISOString()
  const info = getDb()
    .prepare('INSERT INTO review_plans (name, tag, days, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
    .run(name, tag, JSON.stringify(days), now, now)
  return getPlan(Number(info.lastInsertRowid))
}

export function deletePlan(id) {
  return getDb().prepare('DELETE FROM review_plans WHERE id = ?').run(id).changes > 0
}

/** 按日期勾选某一天的完成状态 */
export function setPlanDayDone(id, date, done) {
  const plan = getPlan(id)
  if (!plan) return null

  const days = plan.days.map((day) => (day.date === date ? { ...day, done: Boolean(done) } : day))
  getDb()
    .prepare('UPDATE review_plans SET days = ?, updated_at = ? WHERE id = ?')
    .run(JSON.stringify(days), new Date().toISOString(), id)
  return getPlan(id)
}
