import { BrowserWindow, dialog } from 'electron'
import { unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { getSession } from '../db/repositories/sessions'

const TYPE_LABELS = { technical: '技术', behavioral: '行为', general: '通用' }
const DIFFICULTY_LABELS = { 1: '简单', 2: '中等', 3: '困难' }

function createError(code, message) {
  const err = new Error(message)
  err.code = code
  return err
}

function parseJson(value) {
  if (!value) return null
  try {
    return JSON.parse(value)
  } catch {
    return null
  }
}

function formatDuration(seconds) {
  const total = Math.max(0, Number(seconds) || 0)
  const minutes = Math.floor(total / 60)
  const rest = total % 60
  if (minutes === 0) return `${rest} 秒`
  return `${minutes} 分 ${rest} 秒`
}

function formatTime(value) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('zh-CN', { hour12: false })
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function multilineHtml(value) {
  return escapeHtml(value).replace(/\n/g, '<br />')
}

function buildFileName(session, format) {
  const date = new Date().toISOString().slice(0, 10)
  const title = String(session.title || '复盘报告')
    .replace(/[\\/:*?"<>|\s]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
  return `${title || '复盘报告'}-${date}.${format === 'pdf' ? 'pdf' : 'md'}`
}

function aiSection(markdown, ai) {
  if (!ai) return
  markdown.push('', `**AI 评分：${ai.score} / 100**`, '')
  for (const dimension of ai.dimensions || []) {
    markdown.push(`- ${dimension.name}：${dimension.score} / 25${dimension.comment ? ` — ${dimension.comment}` : ''}`)
  }
  const groups = [
    ['优点', ai.strengths],
    ['差距', ai.gaps],
    ['改进建议', ai.improvements]
  ]
  for (const [label, list] of groups) {
    if (!list?.length) continue
    markdown.push('', `${label}：`)
    for (const item of list) markdown.push(`- ${item}`)
  }
}

export function buildMarkdown(session) {
  const totalDuration = session.items.reduce((sum, item) => sum + (Number(item.duration_sec) || 0), 0)
  const answered = session.items.filter((item) => String(item.answer_text || '').trim()).length

  const lines = [
    `# ${session.title}`,
    '',
    `- 状态：${session.status === 'finished' ? '已完成' : '进行中'}`,
    `- 开始时间：${formatTime(session.started_at)}`,
    `- 结束时间：${formatTime(session.finished_at)}`,
    `- 题量：${session.items.length} 道（已答 ${answered} 道）`,
    `- 总耗时：${formatDuration(totalDuration)}`,
    `- 场次总分：${session.total_score == null ? '未评分' : session.total_score}`,
    ''
  ]

  if (session.summary) {
    lines.push('## 整场总结', '', session.summary, '')
  }

  session.items.forEach((item, index) => {
    const question = item.question || {}
    lines.push(
      `## 第 ${index + 1} 题 · ${question.title || '未命名题目'}`,
      '',
      `- 类型：${TYPE_LABELS[question.type] || '题目'}`,
      `- 难度：${DIFFICULTY_LABELS[question.difficulty] || '中等'}`,
      `- 耗时：${formatDuration(item.duration_sec)}`,
      item.answer_mode === 'skipped' ? '- 状态：跳过' : null,
      '',
      '**题目**',
      '',
      question.content || '（无）',
      '',
      '**我的回答**',
      '',
      String(item.answer_text || '').trim() || '（未作答）',
      '',
      '**参考答案**',
      '',
      question.reference_answer || '（无）',
      ''
    )

    if (item.self_score != null) {
      lines.push(`**自评：${item.self_score} 分**`, '')
    }
    if (item.self_note?.trim()) {
      lines.push('**自评笔记**', '', item.self_note.trim(), '')
    }

    const ai = parseJson(item.ai_detail)
    if (ai) {
      aiSection(lines, ai)
      if (item.ai_model) lines.push('', `> 评分模型：${item.ai_model}`)
      lines.push('')
    }
  })

  lines.push('---', `由 MirrCV 导出于 ${formatTime(new Date().toISOString())}`)
  return `${lines.filter((line) => line !== null).join('\n')}\n`
}

function aiHtml(ai, model) {
  if (!ai) return ''
  const dimensions = (ai.dimensions || [])
    .map((dimension) => {
      const comment = dimension.comment ? `<span class="muted"> — ${escapeHtml(dimension.comment)}</span>` : ''
      return `<li>${escapeHtml(dimension.name)}：${escapeHtml(dimension.score)} / 25${comment}</li>`
    })
    .join('')

  const list = (label, items) => {
    if (!items?.length) return ''
    return `<h4>${label}</h4><ul>${items.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`
  }

  return `
    <section class="ai">
      <h3>AI 评分：${escapeHtml(ai.score)} / 100</h3>
      <ul>${dimensions}</ul>
      ${list('优点', ai.strengths)}
      ${list('差距', ai.gaps)}
      ${list('改进建议', ai.improvements)}
      ${model ? `<p class="muted">评分模型：${escapeHtml(model)}</p>` : ''}
    </section>`
}

export function buildHtml(session) {
  const totalDuration = session.items.reduce((sum, item) => sum + (Number(item.duration_sec) || 0), 0)
  const answered = session.items.filter((item) => String(item.answer_text || '').trim()).length

  const items = session.items
    .map((item, index) => {
      const question = item.question || {}
      const ai = parseJson(item.ai_detail)
      return `
        <article class="item">
          <h2>第 ${index + 1} 题 · ${escapeHtml(question.title || '未命名题目')}</h2>
          <p class="meta">
            类型：${escapeHtml(TYPE_LABELS[question.type] || '题目')} ·
            难度：${escapeHtml(DIFFICULTY_LABELS[question.difficulty] || '中等')} ·
            耗时：${escapeHtml(formatDuration(item.duration_sec))}
            ${item.answer_mode === 'skipped' ? ' · 跳过' : ''}
            ${item.self_score != null ? ` · 自评 ${escapeHtml(item.self_score)} 分` : ''}
          </p>
          <h3>题目</h3>
          <p>${multilineHtml(question.content || '（无）')}</p>
          <h3>我的回答</h3>
          <p>${multilineHtml(String(item.answer_text || '').trim() || '（未作答）')}</p>
          <h3>参考答案</h3>
          <p>${multilineHtml(question.reference_answer || '（无）')}</p>
          ${item.self_note?.trim() ? `<h3>自评笔记</h3><p>${multilineHtml(item.self_note.trim())}</p>` : ''}
          ${aiHtml(ai, item.ai_model)}
        </article>`
    })
    .join('')

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(session.title)}</title>
<style>
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 32px 36px;
    color: #1c1f26;
    font-family: "Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", sans-serif;
    font-size: 12px;
    line-height: 1.7;
  }
  h1 { font-size: 22px; margin: 0 0 8px; }
  h2 { font-size: 15px; margin: 0 0 6px; }
  h3 { font-size: 12px; margin: 12px 0 4px; color: #444; }
  h4 { font-size: 12px; margin: 10px 0 4px; }
  p { margin: 0 0 8px; white-space: normal; }
  ul { margin: 4px 0 8px; padding-left: 20px; }
  .meta { color: #555; font-size: 11px; }
  .muted { color: #777; }
  .hero { border-bottom: 2px solid #2563eb; padding-bottom: 12px; margin-bottom: 18px; }
  .hero .summary { margin-top: 10px; white-space: pre-wrap; }
  .item { page-break-inside: avoid; border-top: 1px solid #e5e7eb; padding-top: 12px; margin-top: 16px; }
  .ai { background: #f5f8ff; border: 1px solid #dbe6ff; border-radius: 6px; padding: 10px 12px; margin-top: 10px; page-break-inside: avoid; }
  .ai h3 { margin-top: 0; }
  .footer { margin-top: 24px; color: #888; font-size: 10px; text-align: right; }
</style>
</head>
<body>
  <header class="hero">
    <h1>${escapeHtml(session.title)}</h1>
    <p class="meta">
      状态：${session.status === 'finished' ? '已完成' : '进行中'} ·
      开始：${escapeHtml(formatTime(session.started_at))} ·
      结束：${escapeHtml(formatTime(session.finished_at))}
    </p>
    <p class="meta">
      题量：${session.items.length} 道（已答 ${answered} 道） ·
      总耗时：${escapeHtml(formatDuration(totalDuration))} ·
      场次总分：${session.total_score == null ? '未评分' : escapeHtml(session.total_score)}
    </p>
    ${session.summary ? `<div class="summary"><strong>整场总结</strong><br />${multilineHtml(session.summary)}</div>` : ''}
  </header>
  ${items}
  <p class="footer">由 MirrCV 导出于 ${escapeHtml(formatTime(new Date().toISOString()))}</p>
</body>
</html>`
}

async function renderPdf(html) {
  const win = new BrowserWindow({
    show: false,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      javascript: false,
      devTools: false
    }
  })

  const tmpFile = join(tmpdir(), `mirrcv-report-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.html`)

  try {
    writeFileSync(tmpFile, html, 'utf8')
    await win.loadFile(tmpFile)
    return await win.webContents.printToPDF({
      printBackground: true,
      pageSize: 'A4',
      margins: { top: 0.5, bottom: 0.5, left: 0.5, right: 0.5 }
    })
  } finally {
    win.destroy()
    try {
      unlinkSync(tmpFile)
    } catch {
      // 临时文件删除失败不影响导出结果
    }
  }
}

/** 导出复盘报告：markdown 直接写文本，pdf 用隐藏窗口渲染后打印 */
export async function exportReport(event, { sessionId, format }) {
  const session = getSession(sessionId)
  if (!session) throw createError('SESSION_NOT_FOUND', '面试不存在或已被删除')

  const win = BrowserWindow.fromWebContents(event.sender)
  const options = {
    title: format === 'pdf' ? '导出复盘 PDF' : '导出复盘 Markdown',
    defaultPath: buildFileName(session, format),
    filters:
      format === 'pdf'
        ? [{ name: 'PDF', extensions: ['pdf'] }]
        : [{ name: 'Markdown', extensions: ['md'] }]
  }
  const { canceled, filePath } = win
    ? await dialog.showSaveDialog(win, options)
    : await dialog.showSaveDialog(options)
  if (canceled || !filePath) return null

  if (format === 'pdf') {
    const pdf = await renderPdf(buildHtml(session))
    writeFileSync(filePath, pdf)
  } else {
    writeFileSync(filePath, buildMarkdown(session), 'utf8')
  }

  return { filePath, format }
}
