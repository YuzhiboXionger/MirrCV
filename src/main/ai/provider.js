import { AiError, postChat, streamChat } from './http'
import { parseJsonLoose } from './json'

/**
 * 统一能力契约（DeepSeek / 豆包方舟共用，都是 OpenAI 兼容协议）：
 *   chatStream({ messages, temperature, maxTokens, signal, onDelta }) -> { text, usage }
 *   chatJSON({ messages, schema, temperature, maxTokens, signal })   -> { data, usage, repaired }
 *   testConnection({ signal })                                       -> { model, latencyMs, reply }
 */
export function createProvider({ id, label, baseUrl, apiKey, model }) {
  const call = (body, signal) => postChat({ baseUrl, apiKey, body: { model, ...body }, signal })

  async function chatStream({ messages, temperature = 0.6, maxTokens, signal, onDelta }) {
    const body = {
      messages,
      temperature,
      stream: true,
      // 两家都支持该字段，用于在最后一块返回 token 用量
      stream_options: { include_usage: true }
    }
    if (maxTokens) body.max_tokens = maxTokens

    const { text, usage } = await streamChat({
      baseUrl,
      apiKey,
      body: { model, ...body },
      signal,
      onDelta
    })
    if (!text.trim()) {
      throw new AiError('AI_EMPTY_RESPONSE', '模型返回了空内容，请重试')
    }
    return { text, usage }
  }

  async function requestJson(messages, { temperature, maxTokens, signal }) {
    const body = {
      messages,
      temperature,
      stream: false,
      // 官方支持时用 JSON 模式；不支持时由 parseJsonLoose 兜底
      response_format: { type: 'json_object' }
    }
    if (maxTokens) body.max_tokens = maxTokens
    const res = await call(body, signal)
    const json = await res.json()
    return { content: json?.choices?.[0]?.message?.content ?? '', usage: json?.usage ?? null }
  }

  function checkContent(content, schema) {
    const parsed = parseJsonLoose(content)
    if (parsed === null) return { ok: false, reason: '内容不是合法 JSON' }
    if (!schema) return { ok: true, data: parsed }
    const result = schema.safeParse(parsed)
    if (!result.success) {
      return { ok: false, reason: result.error.issues[0]?.message || '结构不符合约定' }
    }
    return { ok: true, data: result.data }
  }

  async function chatJSON({ messages, schema, temperature = 0.2, maxTokens, signal }) {
    const first = await requestJson(messages, { temperature, maxTokens, signal })
    const firstCheck = checkContent(first.content, schema)
    if (firstCheck.ok) return { data: firstCheck.data, usage: first.usage, repaired: false }

    const repairMessages = [
      ...messages,
      { role: 'assistant', content: first.content },
      {
        role: 'user',
        content: `上面的输出不符合要求（${firstCheck.reason}）。请重新输出合法 JSON，不要包含解释文字或 Markdown 代码块。`
      }
    ]
    const second = await requestJson(repairMessages, { temperature, maxTokens, signal })
    const secondCheck = checkContent(second.content, schema)
    if (!secondCheck.ok) {
      throw new AiError('AI_JSON_INVALID', `模型未能返回合法 JSON：${secondCheck.reason}`)
    }
    return { data: secondCheck.data, usage: second.usage, repaired: true }
  }

  async function testConnection({ signal } = {}) {
    const startedAt = Date.now()
    const res = await call(
      { messages: [{ role: 'user', content: '只回复 pong' }], max_tokens: 8, stream: false },
      signal
    )
    const json = await res.json()
    return {
      provider: id,
      label,
      model: json?.model || model,
      latencyMs: Date.now() - startedAt,
      reply: String(json?.choices?.[0]?.message?.content ?? '').slice(0, 40)
    }
  }

  return { id, label, model, chatStream, chatJSON, testConnection }
}
