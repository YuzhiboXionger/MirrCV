import AdmZip from 'adm-zip'
import { app, dialog } from 'electron'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { basename, join } from 'node:path'
import {
  closeDatabase,
  getDataDir,
  getDb,
  getDbInitError,
  initDatabase,
  isDatabaseReady
} from '../db'
import { MIGRATIONS } from '../db/migrations'
import { countQuestions } from '../db/repositories/questions'
import { getAllSettings, setSetting } from '../db/repositories/settings'
import { countSessions } from '../db/repositories/sessions'
import { ensureSeedQuestions } from './seed'

const BACKUP_APP = 'MirrCV'
const BACKUP_FORMAT = 'mirrcv-backup'
const KEEP_AUTO_BACKUPS = 5
const AUTO_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000

// 选择备份后暂存在主进程，渲染层只拿到预览数据，不接触文件路径
let pendingImport = null

function createError(code, message) {
  const err = new Error(message)
  err.code = code
  return err
}

function currentSchemaVersion() {
  return MIGRATIONS[MIGRATIONS.length - 1].version
}

function timestamp() {
  return new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
}

function dbFile() {
  return join(getDataDir(), 'interview.db')
}

function checkpoint() {
  if (!isDatabaseReady()) return
  try {
    getDb().exec('PRAGMA wal_checkpoint(TRUNCATE)')
  } catch {
    // 检查点失败不阻断导出，SQLite 仍会保证文件可用
  }
}

/** 打包当前数据库与版本清单；数据库本身已包含设置与题库 */
function buildZip() {
  checkpoint()
  const file = dbFile()
  if (!existsSync(file)) throw createError('DB_NOT_READY', '数据库尚未就绪，无法备份')

  const zip = new AdmZip()
  zip.addFile('interview.db', readFileSync(file))
  const manifest = {
    app: BACKUP_APP,
    format: BACKUP_FORMAT,
    appVersion: app.getVersion(),
    schemaVersion: currentSchemaVersion(),
    exportedAt: new Date().toISOString(),
    counts: {
      sessions: countSessions(),
      questions: countQuestions(),
      settings: Object.keys(getAllSettings()).length
    }
  }
  zip.addFile('manifest.json', Buffer.from(JSON.stringify(manifest, null, 2), 'utf8'))
  return { zip, manifest }
}

function readManifest(zip) {
  const entry = zip.getEntry('manifest.json')
  if (!entry) throw createError('INVALID_BACKUP', '备份缺少 manifest.json，可能不是 MirrCV 备份')
  let manifest
  try {
    manifest = JSON.parse(entry.getData().toString('utf8'))
  } catch {
    throw createError('INVALID_BACKUP', '备份的 manifest.json 无法解析')
  }
  if (manifest?.app !== BACKUP_APP || manifest?.format !== BACKUP_FORMAT) {
    throw createError('INVALID_BACKUP', '备份来源不是 MirrCV')
  }
  if (!Number.isInteger(manifest.schemaVersion)) {
    throw createError('INVALID_BACKUP', '备份缺少有效的数据结构版本')
  }
  return manifest
}

/** 导出备份：保存对话框在主进程弹出，返回实际路径 */
export async function exportBackup() {
  const result = await dialog.showSaveDialog({
    title: '导出备份',
    defaultPath: join(app.getPath('documents'), `mirrcv-backup-${timestamp()}.zip`),
    filters: [{ name: 'MirrCV 备份', extensions: ['zip'] }]
  })
  if (result.canceled || !result.filePath) return { canceled: true }

  const { zip, manifest } = buildZip()
  zip.writeZip(result.filePath)
  return { canceled: false, filePath: result.filePath, manifest }
}

/**
 * 选择并检查备份：校验来源、结构版本与 SQLite 文件头。
 * 旧版本备份允许导入（迁移会自动升级），更高版本直接拒绝。
 */
export async function chooseBackup() {
  const result = await dialog.showOpenDialog({
    title: '选择备份文件',
    properties: ['openFile'],
    filters: [{ name: 'MirrCV 备份', extensions: ['zip'] }]
  })
  if (result.canceled || !result.filePaths?.[0]) return { canceled: true }

  const filePath = result.filePaths[0]
  const zip = new AdmZip(filePath)
  const manifest = readManifest(zip)

  const dbEntry = zip.getEntry('interview.db')
  if (!dbEntry) throw createError('INVALID_BACKUP', '备份中缺少数据库文件')
  const header = dbEntry.getData().subarray(0, 16).toString('latin1')
  if (!header.startsWith('SQLite format 3')) {
    throw createError('INVALID_BACKUP', '备份中的数据库文件已损坏')
  }

  const latest = currentSchemaVersion()
  if (manifest.schemaVersion > latest) {
    throw createError(
      'BACKUP_TOO_NEW',
      `备份来自更新版本（数据结构 v${manifest.schemaVersion}），当前应用仅支持到 v${latest}，请先升级应用`
    )
  }

  pendingImport = { filePath, zip, manifest }
  return {
    canceled: false,
    fileName: basename(filePath),
    appVersion: manifest.appVersion || '未知',
    schemaVersion: manifest.schemaVersion,
    exportedAt: manifest.exportedAt || '',
    counts: manifest.counts || {},
    warning:
      manifest.schemaVersion < latest
        ? `备份为旧版本数据结构 v${manifest.schemaVersion}，导入后会自动升级到当前 v${latest}`
        : ''
  }
}

/**
 * 覆盖还原：先备份当前库，再替换文件并重新执行迁移。
 * 还原失败时回滚到替换前的数据库，避免把应用留在不可用状态。
 */
export function restorePendingBackup() {
  if (!pendingImport) throw createError('NO_PENDING_IMPORT', '请先选择要还原的备份文件')

  const target = dbFile()
  const safety = join(getDataDir(), 'interview.db.before-restore')
  mkdirSync(getDataDir(), { recursive: true })

  checkpoint()
  closeDatabase()
  if (existsSync(target)) copyFileSync(target, safety)
  for (const suffix of ['-wal', '-shm']) {
    const sidecar = `${target}${suffix}`
    if (existsSync(sidecar)) rmSync(sidecar, { force: true })
  }

  try {
    writeFileSync(target, pendingImport.zip.getEntry('interview.db').getData())
    initDatabase()
    ensureSeedQuestions()
  } catch (err) {
    closeDatabase()
    if (existsSync(safety)) copyFileSync(safety, target)
    try {
      initDatabase()
    } catch {
      // 回滚也失败时保留错误信息，由设置页提示
    }
    throw createError('RESTORE_FAILED', `备份还原失败，已尝试回滚原数据：${err.message}`)
  }

  const restoredFrom = pendingImport.manifest.schemaVersion
  pendingImport = null
  return {
    restored: true,
    restoredSchemaVersion: restoredFrom,
    currentSchemaVersion: currentSchemaVersion()
  }
}

function autoBackupDir() {
  return join(app.getPath('userData'), 'backups')
}

function listAutoBackups() {
  const dir = autoBackupDir()
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((name) => name.toLowerCase().endsWith('.zip'))
    .map((name) => {
      const stat = statSync(join(dir, name))
      return { name, size: stat.size, mtime: stat.mtime.toISOString() }
    })
    .sort((a, b) => b.mtime.localeCompare(a.mtime))
}

function pruneAutoBackups() {
  const dir = autoBackupDir()
  const backups = listAutoBackups()
  for (const backup of backups.slice(KEEP_AUTO_BACKUPS)) {
    rmSync(join(dir, backup.name), { force: true })
  }
}

/** 每周自动备份一次，保留最近 5 份；失败只记录日志，不影响启动 */
export function runAutoBackupIfDue() {
  try {
    if (!isDatabaseReady()) return null
    const settings = getAllSettings()
    if (settings.autoBackup !== 'true') return null

    const last = Date.parse(settings.lastAutoBackupAt || '')
    if (Number.isFinite(last) && Date.now() - last < AUTO_INTERVAL_MS) return null

    const dir = autoBackupDir()
    mkdirSync(dir, { recursive: true })
    const file = join(dir, `auto-${timestamp()}.zip`)
    buildZip().zip.writeZip(file)
    pruneAutoBackups()
    setSetting('lastAutoBackupAt', new Date().toISOString())
    return file
  } catch (err) {
    console.warn(`[backup] 自动备份失败：${err.message}`)
    return null
  }
}

/** 备份面板状态：数据库是否可用、自动备份开关与已有备份列表 */
export function getBackupStatus() {
  let autoBackup = 'false'
  let lastAutoBackupAt = ''
  if (isDatabaseReady()) {
    try {
      const settings = getAllSettings()
      autoBackup = settings.autoBackup
      lastAutoBackupAt = settings.lastAutoBackupAt
    } catch {
      // 读取设置失败时保持默认展示
    }
  }
  return {
    dbReady: isDatabaseReady(),
    dbError: getDbInitError(),
    dataDir: getDataDir(),
    autoBackup,
    lastAutoBackupAt,
    backups: listAutoBackups().slice(0, KEEP_AUTO_BACKUPS)
  }
}
