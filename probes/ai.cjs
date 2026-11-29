/**
 * 可行性探针 2：DeepSeek / 豆包方舟的连通性与 Key 有效性
 * 用法（PowerShell）：
 *   $env:DEEPSEEK_API_KEY="sk-..."
 *   $env:DOUBAO_API_KEY="..."
 *   $env:DOUBAO_MODEL="ep-xxxxxxxx"     # 方舟推理接入点 ID 或模型名
 *   npm run probe:ai
 * 这是开发期脚本，不参与应用打包。
 */

const targets = [
  {
    id: 'deepseek',
    label: 'DeepSeek',
    baseUrl: process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com/v1',
    apiKey: process.env.DEEPSEEK_API_KEY,
    apiKeyEnv: 'DEEPSEEK_API_KEY',
    model: process.env.DEEPSEEK_MODEL || 'deepseek-chat'
  },
  {
    id: 'doubao',
    label: '豆包（方舟）',
    baseUrl: process.env.DOUBAO_BASE_URL || 'https://ark.cn-beijing.volces.com/api/v3',
    apiKey: process.env.DOUBAO_API_KEY,
    apiKeyEnv: 'DOUBAO_API_KEY',
    model: process.env.DOUBAO_MODEL
  }
]

async function probe(target) {
  if (!target.apiKey) {
    return { id: target.id, label: target.label, status: 'SKIP', reason: `未设置环境变量 ${target.apiKeyEnv}` }
  }
  if (!target.model) {
    return { id: target.id, label: target.label, status: 'SKIP', reason: '未设置模型名 / 方舟接入点 ID' }
  }

  const startedAt = Date.now()
  try {
    const res = await fetch(`${target.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${target.apiKey}`
      },
      body: JSON.stringify({
        model: target.model,
        messages: [{ role: 'user', content: '只回复 pong' }],
        max_tokens: 8,
        stream: false
      }),
      signal: AbortSignal.timeout(20000)
    })
    const latencyMs = Date.now() - startedAt

    if (!res.ok) {
      const body = await res.text()
      return {
        id: target.id,
        label: target.label,
        status: 'FAIL',
        httpStatus: res.status,
        latencyMs,
        reason: body.slice(0, 300)
      }
    }

    const json = await res.json()
    return {
      id: target.id,
      label: target.label,
      status: 'PASS',
      httpStatus: res.status,
      latencyMs,
      model: json.model,
      reply: json.choices?.[0]?.message?.content,
      usage: json.usage
    }
  } catch (err) {
    return { id: target.id, label: target.label, status: 'FAIL', latencyMs: Date.now() - startedAt, reason: err.message }
  }
}

async function main() {
  const results = []
  for (const target of targets) {
    results.push(await probe(target))
  }
  console.log(JSON.stringify(results, null, 2))
  process.exitCode = results.some((r) => r.status === 'FAIL') ? 1 : 0
}

main()
