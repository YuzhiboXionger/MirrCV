import { app } from 'electron'
import { copyFileSync, existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { MIGRATIONS } from './migrations'

let db = null
let dbFilePath = ''

export function getDataDir() {
  return join(app.getPath('userData'), 'data')
}

export function getDbFilePath() {
  return dbFilePath
}

export function getDb() {
  if (!db) throw new Error('数据库尚未初始化')
  return db
}

/**
 * 旧版本应用名（MockInterview）留下的数据库，若新目录还没有数据则复制过来。
 * 只搬数据库文件，缓存类目录不迁移。
 */
function migrateLegacyDatabase() {
  const legacyDb = join(app.getPath('appData'), 'MockInterview', 'data', 'interview.db')
  const target = join(getDataDir(), 'interview.db')
  if (!existsSync(legacyDb) || existsSync(target)) return false
  mkdirSync(getDataDir(), { recursive: true })
  copyFileSync(legacyDb, target)
  return true
}

function applyMigrations(conn) {
  conn.exec(`
    CREATE TABLE IF NOT EXISTS migrations (
      version    INTEGER PRIMARY KEY,
      name       TEXT NOT NULL,
      applied_at TEXT NOT NULL
    )
  `)

  const applied = new Set(conn.prepare('SELECT version FROM migrations').all().map((row) => row.version))

  for (const migration of MIGRATIONS) {
    if (applied.has(migration.version)) continue
    conn.exec('BEGIN')
    try {
      migration.up(conn)
      conn.prepare('INSERT INTO migrations (version, name, applied_at) VALUES (?, ?, ?)').run(
        migration.version,
        migration.name,
        new Date().toISOString()
      )
      conn.exec('COMMIT')
    } catch (err) {
      conn.exec('ROLLBACK')
      throw new Error(`迁移 v${migration.version} (${migration.name}) 失败：${err.message}`)
    }
  }
}

/** 打开数据库、建表并执行未应用的迁移。返回是否从旧版本迁移过数据。 */
export function initDatabase() {
  mkdirSync(getDataDir(), { recursive: true })
  const migrated = migrateLegacyDatabase()

  dbFilePath = join(getDataDir(), 'interview.db')
  db = new DatabaseSync(dbFilePath)
  db.exec('PRAGMA journal_mode = WAL')
  db.exec('PRAGMA foreign_keys = ON')
  applyMigrations(db)

  return { migrated, path: dbFilePath }
}

export function closeDatabase() {
  if (!db) return
  db.close()
  db = null
}

/** 事务辅助：回调内抛错则整体回滚，供各 repository 复用 */
export function transaction(fn) {
  const conn = getDb()
  conn.exec('BEGIN')
  try {
    const result = fn(conn)
    conn.exec('COMMIT')
    return result
  } catch (err) {
    conn.exec('ROLLBACK')
    throw err
  }
}
