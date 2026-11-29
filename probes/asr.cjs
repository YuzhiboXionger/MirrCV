/**
 * 可行性探针 3：豆包语音识别的鉴权是否通过
 * 只做 WebSocket 握手（不发送音频），用来快速判断 AppID / Access Token 是否有效。
 * 用法（PowerShell）：
 *   $env:DOUBAO_ASR_APP_ID="..."
 *   $env:DOUBAO_ASR_ACCESS_TOKEN="..."
 *   npm run probe:asr
 * 这是开发期脚本，不参与应用打包。
 */
const crypto = require('node:crypto')
const https = require('node:https')

function handshake(name, url, headers) {
  return new Promise((resolve) => {
    if (!url) {
      resolve({ name, status: 'SKIP', reason: '缺少 AppID / Access Token' })
      return
    }

    const target = new URL(url)
    const startedAt = Date.now()
    const req = https.request({
      hostname: target.hostname,
      port: 443,
      path: `${target.pathname}${target.search}`,
      method: 'GET',
      headers: {
        Connection: 'Upgrade',
        Upgrade: 'websocket',
        'Sec-WebSocket-Version': '13',
        'Sec-WebSocket-Key': crypto.randomBytes(16).toString('base64'),
        ...headers
      }
    })

    req.on('upgrade', (res) => {
      req.destroy()
      resolve({
        name,
        status: 'PASS',
        httpStatus: 101,
        latencyMs: Date.now() - startedAt,
        logId: res.headers['x-tt-logid'] || null
      })
    })

    req.on('response', (res) => {
      let body = ''
      res.on('data', (chunk) => {
        body += chunk
      })
      res.on('end', () => {
        resolve({
          name,
          status: res.statusCode === 101 ? 'PASS' : 'FAIL',
          httpStatus: res.statusCode,
          latencyMs: Date.now() - startedAt,
          reason: body.slice(0, 300) || res.statusMessage
        })
      })
    })

    req.on('error', (err) => {
      resolve({ name, status: 'FAIL', latencyMs: Date.now() - startedAt, reason: err.message })
    })

    req.end()
  })
}

async function main() {
  const appId = process.env.DOUBAO_ASR_APP_ID
  const token = process.env.DOUBAO_ASR_ACCESS_TOKEN

  const results = []

  // 1) 小模型流式识别（v2，AppID + Access Token）
  results.push(
    await handshake(
      'streaming-asr-v2',
      appId && token
        ? `wss://openspeech.bytedance.com/api/v2/asr?appid=${encodeURIComponent(appId)}&cluster=volcengine`
        : null,
      { Authorization: `Bearer; ${token || ''}` }
    )
  )

  // 2) 大模型流式识别（v3 / sauc bigmodel）
  results.push(
    await handshake(
      'bigmodel-asr-v3',
      appId && token ? 'wss://openspeech.bytedance.com/api/v3/sauc/bigmodel' : null,
      {
        'X-Api-App-Key': appId || '',
        'X-Api-Access-Key': token || '',
        'X-Api-Resource-Id': 'volc.bigasr.sauc.duration'
      }
    )
  )

  console.log(JSON.stringify(results, null, 2))
  process.exitCode = results.some((r) => r.status === 'FAIL') ? 1 : 0
}

main()
