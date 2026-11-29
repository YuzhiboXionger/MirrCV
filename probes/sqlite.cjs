/**
 * 可行性探针 1：确认 Electron 45 主进程里 node:sqlite 可用（建表 / 写入 / 查询 / WAL）
 * 用法：npm run probe:sqlite
 * 这是开发期脚本，不参与应用打包。
 */
const { app } = require('electron')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

function cleanup(file) {
  for (const suffix of ['', '-wal', '-shm']) {
    fs.rmSync(`${file}${suffix}`, { force: true })
  }
}

async function run() {
  const file = path.join(os.tmpdir(), `mock-interview-probe-${Date.now()}.db`)
  const report = {
    runtime: {
      electron: process.versions.electron,
      node: process.versions.node,
      chromium: process.versions.chrome
    },
    sqliteFile: file
  }

  try {
    const { DatabaseSync } = require('node:sqlite')
    const db = new DatabaseSync(file)

    db.exec('PRAGMA journal_mode = WAL')
    db.exec(`CREATE TABLE questions (
      id    INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      tags  TEXT
    )`)

    const inserted = db.prepare('INSERT INTO questions (title, tags) VALUES (?, ?)').run(
      '探针题目',
      JSON.stringify(['分布式', 'MySQL'])
    )
    const row = db.prepare('SELECT id, title, tags FROM questions WHERE id = ?').get(inserted.lastInsertRowid)
    const count = db.prepare('SELECT COUNT(*) AS n FROM questions').get()

    db.close()

    report.result = 'PASS'
    report.detail = {
      lastInsertRowid: String(inserted.lastInsertRowid),
      row,
      count: count.n,
      journalModeWal: true
    }
  } catch (err) {
    report.result = 'FAIL'
    report.detail = { message: err.message, code: err.code }
  } finally {
    cleanup(file)
  }

  console.log(JSON.stringify(report, null, 2))
  return report.result === 'PASS' ? 0 : 1
}

app
  .whenReady()
  .then(run)
  .then((code) => app.exit(code))
  .catch((err) => {
    console.log(JSON.stringify({ result: 'FAIL', detail: { message: err.message } }, null, 2))
    app.exit(1)
  })
