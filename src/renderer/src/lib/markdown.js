function escapeHtml(text) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function inline(text) {
  return text
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
}

/**
 * 极简 Markdown 渲染：先整体转义再套格式，避免 HTML 注入。
 * 只支持作答场景常用的标题、列表、代码、加粗与行内代码。
 */
export function renderMarkdown(source) {
  const text = String(source || '').replace(/\r\n?/g, '\n')
  if (!text.trim()) return ''

  const out = []
  let inCode = false
  let listType = null
  let listItems = []

  const flushList = () => {
    if (!listType) return
    out.push(`<${listType}>${listItems.join('')}</${listType}>`)
    listType = null
    listItems = []
  }

  for (const raw of text.split('\n')) {
    if (raw.trim().startsWith('```')) {
      if (inCode) {
        out.push('</code></pre>')
        inCode = false
      } else {
        flushList()
        out.push('<pre><code>')
        inCode = true
      }
      continue
    }

    if (inCode) {
      out.push(`${escapeHtml(raw)}\n`)
      continue
    }

    const line = raw.trim()
    if (!line) {
      flushList()
      continue
    }

    const heading = line.match(/^(#{1,3})\s+(.*)$/)
    if (heading) {
      flushList()
      const level = heading[1].length + 1
      out.push(`<h${level}>${inline(escapeHtml(heading[2]))}</h${level}>`)
      continue
    }

    const ordered = line.match(/^\d+\.\s+(.*)$/)
    if (ordered) {
      if (listType !== 'ol') {
        flushList()
        listType = 'ol'
      }
      listItems.push(`<li>${inline(escapeHtml(ordered[1]))}</li>`)
      continue
    }

    const bullet = line.match(/^[-*]\s+(.*)$/)
    if (bullet) {
      if (listType !== 'ul') {
        flushList()
        listType = 'ul'
      }
      listItems.push(`<li>${inline(escapeHtml(bullet[1]))}</li>`)
      continue
    }

    flushList()
    out.push(`<p>${inline(escapeHtml(line))}</p>`)
  }

  if (inCode) out.push('</code></pre>')
  flushList()
  return out.join('')
}
