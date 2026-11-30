import { getDb } from '../index'

function parseConfig(value) {
  if (!value) return null
  try {
    return JSON.parse(value)
  } catch {
    return null
  }
}

export function rowToTemplate(row) {
  if (!row) return null
  return { ...row, config: parseConfig(row.config) }
}

export function listTemplates() {
  return getDb().prepare('SELECT * FROM paper_templates ORDER BY id DESC').all().map(rowToTemplate)
}

export function createTemplate({ name, config }) {
  const now = new Date().toISOString()
  const info = getDb()
    .prepare('INSERT INTO paper_templates (name, config, created_at, updated_at) VALUES (?, ?, ?, ?)')
    .run(name, JSON.stringify(config), now, now)
  return rowToTemplate(getDb().prepare('SELECT * FROM paper_templates WHERE id = ?').get(Number(info.lastInsertRowid)))
}

export function deleteTemplate(id) {
  return getDb().prepare('DELETE FROM paper_templates WHERE id = ?').run(id).changes > 0
}
