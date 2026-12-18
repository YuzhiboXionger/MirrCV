import { getDb } from '../index'

function parseJson(value, fallback) {
  if (!value) return fallback
  try {
    const parsed = JSON.parse(value)
    return parsed ?? fallback
  } catch {
    return fallback
  }
}

export function rowToResume(row) {
  if (!row) return null
  return {
    ...row,
    profile: parseJson(row.profile, {})
  }
}

export function rowToMatch(row) {
  if (!row) return null
  return {
    ...row,
    result: parseJson(row.result, {})
  }
}

/** 列表不返回 raw_text，避免一次传输整份简历文本 */
export function listResumes() {
  return getDb()
    .prepare(
      `SELECT id, name, file_name, file_type, source, profile, created_at, updated_at
       FROM resumes
       ORDER BY updated_at DESC, id DESC`
    )
    .all()
    .map(rowToResume)
}

export function getResume(id) {
  return rowToResume(getDb().prepare('SELECT * FROM resumes WHERE id = ?').get(id))
}

export function createResume({ name, fileName = '', fileType = 'paste', source = 'upload', rawText, profile }) {
  const now = new Date().toISOString()
  const info = getDb()
    .prepare(
      `INSERT INTO resumes (name, file_name, file_type, source, raw_text, profile, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(name, fileName || '', fileType, source, rawText, JSON.stringify(profile ?? {}), now, now)
  return getResume(Number(info.lastInsertRowid))
}

const UPDATABLE_COLUMNS = ['name', 'raw_text', 'profile']

export function updateResume(id, patch = {}) {
  const sets = []
  const params = []

  for (const key of UPDATABLE_COLUMNS) {
    if (!(key in patch) || patch[key] === undefined) continue
    sets.push(`${key} = ?`)
    params.push(key === 'profile' ? JSON.stringify(patch[key] ?? {}) : patch[key])
  }

  if (sets.length === 0) return getResume(id)

  sets.push('updated_at = ?')
  params.push(new Date().toISOString())
  params.push(id)

  getDb().prepare(`UPDATE resumes SET ${sets.join(', ')} WHERE id = ?`).run(...params)
  return getResume(id)
}

/** 删除简历；resume_matches 由外键 ON DELETE CASCADE 一并清除 */
export function deleteResume(id) {
  return getDb().prepare('DELETE FROM resumes WHERE id = ?').run(id).changes > 0
}

export function createMatch({ resumeId, jdText, result, aiModel = null }) {
  const now = new Date().toISOString()
  const info = getDb()
    .prepare(
      `INSERT INTO resume_matches (resume_id, jd_text, result, ai_model, created_at)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run(resumeId, jdText, JSON.stringify(result ?? {}), aiModel, now)
  return rowToMatch(getDb().prepare('SELECT * FROM resume_matches WHERE id = ?').get(Number(info.lastInsertRowid)))
}

export function listMatches(resumeId, limit = 20) {
  return getDb()
    .prepare('SELECT * FROM resume_matches WHERE resume_id = ? ORDER BY id DESC LIMIT ?')
    .all(resumeId, limit)
    .map(rowToMatch)
}
