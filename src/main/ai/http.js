/**
 * AI 请求的传输层。
 * 统一处理：超时、仅对 429/5xx 重试 2 次（指数退避）、可取消、可读错误信息。
 * 非流式请求用 60s 总超时；流式请求用「空闲超时」——每收到一块数据就重置，
 * 避免推理型模型（如豆包 seed 系列）首字慢、总时长长时被误判为失败。
 */

const REQUEST_TIMEOUT_MS = 60_000
const STREAM_IDLE_TIMEOUT_MS = 120_000
const MAX_RETRIES = 2
const RETRY_BASE_MS = 600

export class AiError extends Error {
  constructor(code, message, extra = {}) {
    super(message)
    this.name = 'AiError'
    this.code = code
    Object.assign(this, extra)
  }
}

const STATUS_HINTS = {
  400: '请求参数不被接受',
  401: 'API Key 无效或已过期',
  403: '没有访问该模型的权限，请检查接入点与模型授权',
  404: '接口或模型不存在，请检查 Base URL 与模型名',
  429: '请求过于频繁或额度不足'
}

function extractDetail(text) {
  if (!text) return ''
  try {
    const json = JSON.parse(text)
    const message = json?.error?.message || json?.message || json?.error
    if (typeof message === 'string' && message.trim()) return message.trim().slice(0, 200)
  } catch {
    // 非 JSON 错误页，直接截取原文
  }
  return text.trim().replace(/\s+/g, ' ').slice(0, 200)
}

function describeHttpError(status, body) {
  const hint = STATUS_HINTS[status] || (status >= 500 ? `服务端错误（HTTP ${status}）` : `请求失败（HTTP ${status}）`)
  const detail = extractDetail(body)
  return detail ? `${hint}：${detail}` : hint
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function endpointOf(baseUrl) {
  return `${baseUrl.replace(/\/+$/, '')}/chat/completions`
}

function requestInit(apiKey, body, signal) {
  return {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify(body),
    signal
  }
}

function isRetryable(status) {
  return status === 429 || status >= 500
}

/** 非流式请求：整体 60s 超时，失败按 429/5xx 重试 */
export async function postChat({ baseUrl, apiKey, body, signal }) {
  const url = endpointOf(baseUrl)

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
    const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    const merged = signal ? AbortSignal.any([signal, timeout]) : timeout

    let res
    try {
      res = await fetch(url, requestInit(apiKey, body, merged))
    } catch (err) {
      if (signal?.aborted) throw new AiError('AI_CANCELLED', '已取消请求')
      if (timeout.aborted) throw new AiError('AI_TIMEOUT', `请求超时（${REQUEST_TIMEOUT_MS / 1000} 秒）`)
      throw new AiError('AI_NETWORK_ERROR', `网络请求失败：${err.message}`)
    }

    if (res.ok) return res

    const text = await res.text().catch(() => '')
    if (isRetryable(res.status) && attempt < MAX_RETRIES) {
      await delay(RETRY_BASE_MS * 2 ** attempt)
      continue
    }
    throw new AiError('AI_HTTP_ERROR', describeHttpError(res.status, text), { httpStatus: res.status })
  }

  throw new AiError('AI_HTTP_ERROR', '请求失败')
}

/**
 * 流式请求：逐块读取 SSE，拼出完整文本并回调增量。
 * - 空闲超时：指定秒数内没有收到任何数据才中断，收到数据即重新计时；
 * - 用户取消优先于超时；
 * - 兼容服务端忽略 stream 参数、直接返回整段 JSON 的情况。
 */
export async function streamChat({ baseUrl, apiKey, body, signal, onDelta }) {
  const url = endpointOf(baseUrl)

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
    const idle = new AbortController()
    let idleTimer = null
    let received = false
    let timedOut = false

    const armIdleTimer = () => {
      if (idleTimer) clearTimeout(idleTimer)
      idleTimer = setTimeout(() => {
        timedOut = true
        idle.abort(new Error('idle timeout'))
      }, STREAM_IDLE_TIMEOUT_MS)
    }

    const merged = signal ? AbortSignal.any([signal, idle.signal]) : idle.signal

    try {
      armIdleTimer()
      const res = await fetch(url, requestInit(apiKey, body, merged))

      if (!res.ok) {
        const text = await res.text().catch(() => '')
        if (isRetryable(res.status) && attempt < MAX_RETRIES) {
          await delay(RETRY_BASE_MS * 2 ** attempt)
          continue
        }
        throw new AiError('AI_HTTP_ERROR', describeHttpError(res.status, text), { httpStatus: res.status })
      }

      const contentType = res.headers.get('content-type') || ''
      if (!contentType.includes('text/event-stream')) {
        // 有些网关会忽略 stream:true，直接返回一次性 JSON
        const raw = await res.text()
        const json = JSON.parse(raw)
        const content = String(json?.choices?.[0]?.message?.content ?? '')
        if (content) onDelta?.(content)
        return { text: content, usage: json?.usage ?? null }
      }

      return await readSse(res, { onDelta, onActivity: () => { received = true; armIdleTimer() } })
    } catch (err) {
      if (signal?.aborted) throw new AiError('AI_CANCELLED', '已取消请求')
      if (timedOut || idle.signal.aborted) {
        throw new AiError(
          'AI_TIMEOUT',
          `超过 ${STREAM_IDLE_TIMEOUT_MS / 1000} 秒没有收到模型输出。推理型模型首字较慢，可重试或换用更快的模型。`
        )
      }
      if (err instanceof AiError) throw err
      if (!received && isRetryableError(err) && attempt < MAX_RETRIES) {
        await delay(RETRY_BASE_MS * 2 ** attempt)
        continue
      }
      throw new AiError('AI_NETWORK_ERROR', `读取流式响应失败：${err.message}`)
    } finally {
      if (idleTimer) clearTimeout(idleTimer)
    }
  }

  throw new AiError('AI_HTTP_ERROR', '请求失败')
}

function isRetryableError(err) {
  // 连接被重置/提前断开，且尚未收到任何内容时才值得重试
  return /ECONNRESET|socket hang up|terminated|fetch failed/i.test(err?.message || '')
}

async function readSse(res, { onDelta, onActivity }) {
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let text = ''
  let usage = null

  const consumeBlock = (block) => {
    const data = block
      .split(/\r?\n/)
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trim())
      .join('\n')
    if (!data || data === '[DONE]') return

    let json
    try {
      json = JSON.parse(data)
    } catch {
      return
    }
    // reasoning_content 不计入正文，但说明服务端仍在输出（计时已由 onActivity 重置）
    const delta = json?.choices?.[0]?.delta?.content
    if (delta) {
      text += delta
      onDelta?.(delta)
    }
    if (json?.usage) usage = json.usage
  }

  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    onActivity?.()
    buffer += decoder.decode(value, { stream: true })
    let index
    while ((index = buffer.indexOf('\n\n')) !== -1) {
      consumeBlock(buffer.slice(0, index))
      buffer = buffer.slice(index + 2)
    }
  }
  buffer += decoder.decode()
  if (buffer.trim()) consumeBlock(buffer)

  return { text, usage }
}
