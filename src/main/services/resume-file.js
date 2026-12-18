import { BrowserWindow, dialog } from 'electron'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import AdmZip from 'adm-zip'

/** 单个简历文件大小上限与解析文本上限 */
const MAX_FILE_BYTES = 10 * 1024 * 1024
export const RESUME_FILE_MAX_CHARS = 50000

// pdfjs-dist 通过 asarUnpack 解包到 app.asar.unpacked，避免从 asar 内动态加载 ESM 的兼容问题；
// 开发期构建产物在 out/main，向上两级即项目根目录。按实际存在位置探测，避免依赖 app.isPackaged 的差异。
const APP_CANDIDATE_ROOTS = [
  join(process.resourcesPath || '', 'app.asar.unpacked'),
  join(__dirname, '../..'),
  join(__dirname, '../../app.asar.unpacked')
]
const APP_ROOT =
  APP_CANDIDATE_ROOTS.find((root) => existsSync(join(root, 'node_modules/pdfjs-dist/legacy/build/pdf.mjs'))) ||
  join(__dirname, '../..')
const PDFJS_ROOT = join(APP_ROOT, 'node_modules/pdfjs-dist')
const PDFJS_ENTRY = pathToFileURL(join(PDFJS_ROOT, 'legacy/build/pdf.mjs')).href

function createError(code, message) {
  const err = new Error(message)
  err.code = code
  return err
}

function normalizeText(text) {
  return String(text || '')
    .replace(/\u0000/g, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function decodeXmlEntities(text) {
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, num) => String.fromCodePoint(Number(num)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
}

function parseTxt(filePath) {
  return readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '')
}

function parseDocx(filePath) {
  const zip = new AdmZip(filePath)
  const entry = zip.getEntry('word/document.xml')
  if (!entry) throw createError('RESUME_DOCX_INVALID', 'DOCX 文件缺少正文内容，无法解析')
  const xml = entry.getData().toString('utf8')
  const text = xml
    .replace(/<w:tab\b[^>]*\/>/g, '\t')
    .replace(/<w:br\b[^>]*\/>/g, '\n')
    .replace(/<\/w:tc>/g, '\t')
    .replace(/<\/w:p>/g, '\n')
    .replace(/<[^>]+>/g, '')
  return decodeXmlEntities(text)
}

async function parsePdf(filePath) {
  // 动态导入 ESM 版 pdfjs legacy 构建，兼容主进程 CJS 产物
  const { getDocument } = await import(PDFJS_ENTRY)
  const options = {
    data: new Uint8Array(readFileSync(filePath)),
    useWorkerFetch: false,
    isEvalSupported: false,
    disableFontFace: true,
    useSystemFonts: false
  }

  const fontsDir = join(PDFJS_ROOT, 'standard_fonts')
  if (existsSync(fontsDir)) options.standardFontDataUrl = `${fontsDir}/`
  const cmapsDir = join(PDFJS_ROOT, 'cmaps')
  if (existsSync(cmapsDir)) {
    options.cMapUrl = `${cmapsDir}/`
    options.cMapPacked = true
  }

  const loadingTask = getDocument(options)
  try {
    const pdf = await loadingTask.promise
    const pages = []
    for (let pageNo = 1; pageNo <= pdf.numPages; pageNo += 1) {
      const page = await pdf.getPage(pageNo)
      const content = await page.getTextContent()
      let pageText = ''
      for (const item of content.items) {
        if (typeof item.str !== 'string') continue
        pageText += item.str
        if (item.hasEOL) pageText += '\n'
      }
      pages.push(pageText)
    }
    return pages.join('\n')
  } finally {
    await loadingTask.destroy()
  }
}

function detectFileType(fileName) {
  const ext = fileName.toLowerCase().split('.').pop()
  if (ext === 'pdf') return 'pdf'
  if (ext === 'docx') return 'docx'
  if (ext === 'txt' || ext === 'md' || ext === 'markdown') return 'txt'
  return ''
}

/** 解析简历文件为纯文本；不保留原件，仅在内存中读取 */
export async function parseResumeFile(filePath) {
  const fileName = filePath.replace(/^.*[\\/]/, '')
  const fileType = detectFileType(fileName)
  if (!fileType) {
    throw createError('RESUME_UNSUPPORTED_FILE', '仅支持 PDF、DOCX、TXT、MD 格式的简历文件')
  }

  const stat = statSync(filePath)
  if (stat.size > MAX_FILE_BYTES) {
    throw createError('RESUME_FILE_TOO_LARGE', '简历文件超过 10MB，请压缩或精简后重试')
  }

  let raw
  try {
    if (fileType === 'pdf') raw = await parsePdf(filePath)
    else if (fileType === 'docx') raw = parseDocx(filePath)
    else raw = parseTxt(filePath)
  } catch (err) {
    if (err?.code?.startsWith('RESUME_')) throw err
    throw createError('RESUME_READ_FAILED', `读取文件失败：${err.message}`)
  }

  const text = normalizeText(raw)
  if (fileType === 'pdf' && text.length < 30) {
    throw createError(
      'RESUME_PDF_NO_TEXT',
      '未能从 PDF 中提取到文字，可能是扫描件或图片型 PDF；请粘贴简历文本，或换一份可复制文字的 PDF'
    )
  }
  if (!text) throw createError('RESUME_EMPTY', '文件内容为空，请换一个文件或直接粘贴简历文本')

  const totalChars = text.length
  const truncated = totalChars > RESUME_FILE_MAX_CHARS
  return {
    fileName,
    fileType,
    text: truncated ? text.slice(0, RESUME_FILE_MAX_CHARS) : text,
    totalChars,
    truncated
  }
}

/** 选择简历文件（pdf / docx / txt / md），文件路径只在主进程处理 */
export async function pickResumeFile(event) {
  const win = BrowserWindow.fromWebContents(event.sender)
  const options = {
    title: '选择简历文件',
    filters: [{ name: '简历文件', extensions: ['pdf', 'docx', 'txt', 'md', 'markdown'] }],
    properties: ['openFile']
  }
  const { canceled, filePaths } = win
    ? await dialog.showOpenDialog(win, options)
    : await dialog.showOpenDialog(options)
  if (canceled || !filePaths?.length) return null

  return parseResumeFile(filePaths[0])
}
