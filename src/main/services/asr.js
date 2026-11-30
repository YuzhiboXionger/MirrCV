import { randomUUID } from 'node:crypto'
import { gzipSync, gunzipSync } from 'node:zlib'
import WebSocket from 'ws'
import { getAllSettings } from '../db/repositories/settings'
import { getSecret } from '../secure-store'

/**
 * 豆包流式语音识别（2.0 / 1.0，大模型 ASR v3 WebSocket 二进制协议）。
 * 新版控制台使用 API Key 鉴权；音频只在内存中分帧、压缩、发送，不写任何文件。
 */

const ENDPOINT = 'wss://openspeech.bytedance.com/api/v3/sauc/bigmodel_async'
const MESSAGE_TYPE = {
  FULL_CLIENT_REQUEST: 0x1,
  AUDIO_ONLY_REQUEST: 0x2,
  FULL_SERVER_RESPONSE: 0x9,
  SERVER_ACK: 0xb,
  ERROR_INFORMATION: 0xf
}
const FLAGS = { NO_SEQUENCE: 0x0, SEQUENCE: 0x1, LAST: 0x2 }
const SERIALIZATION = { NONE: 0x0, JSON: 0x1 }
const COMPRESSION = { NONE: 0x0, GZIP: 0x1 }

// 16kHz / 16bit / 单声道：40ms 一帧 1280 字节；主进程聚合到 160ms 再发，减少包数
const AUDIO_FRAME_BYTES = 5120
const CONNECT_TIMEOUT_MS = 15000
const IDLE_TIMEOUT_MS = 25000
const FINISH_TIMEOUT_MS = 6000

const sessions = new Map()

function createError(code, message) {
  const err = new Error(message)
  err.code = code
  return err
}

function buildHeader(messageType, flags, serialization, compression) {
  return Buffer.from([
    0x11, // protocol version 1 + header size 1（4 字节）
    (messageType << 4) | flags,
    (serialization << 4) | compression,
    0x00
  ])
}

function packFrame({ messageType, flags, sequence, payload, serialization, compression }) {
  const body = compression === COMPRESSION.GZIP ? gzipSync(payload) : payload
  const parts = [buildHeader(messageType, flags, serialization, compression)]

  // 只有 flags 标记了 sequence 时才写入序列号；官方文档推荐请求不携带序列号，
  // 由服务端自动编号，避免与服务端 autoAssignedSequence 不一致。
  if (flags & FLAGS.SEQUENCE) {
    const seq = Buffer.alloc(4)
    seq.writeInt32BE(sequence)
    parts.push(seq)
  }

  const size = Buffer.alloc(4)
  size.writeUInt32BE(body.length)
  parts.push(size, body)
  return Buffer.concat(parts)
}

function parseFrame(buffer) {
  if (buffer.length < 4) return null

  const headerSize = (buffer[0] & 0x0f) * 4
  const messageType = buffer[1] >> 4
  const flags = buffer[1] & 0x0f
  const serialization = buffer[2] >> 4
  const compression = buffer[2] & 0x0f
  let offset = headerSize
  if (offset > buffer.length) return null

  let sequence = null
  if (flags & FLAGS.SEQUENCE) {
    if (offset + 4 > buffer.length) return null
    sequence = buffer.readInt32BE(offset)
    offset += 4
  }

  let payload = Buffer.alloc(0)
  const hasSize =
    messageType === MESSAGE_TYPE.FULL_SERVER_RESPONSE ||
    messageType === MESSAGE_TYPE.SERVER_ACK ||
    messageType === MESSAGE_TYPE.ERROR_INFORMATION

  if (hasSize) {
    if (offset + 4 > buffer.length) return null
    const size = buffer.readUInt32BE(offset)
    offset += 4
    payload = buffer.subarray(offset, Math.min(buffer.length, offset + size))
  } else {
    payload = buffer.subarray(offset)
  }

  if (compression === COMPRESSION.GZIP && payload.length > 0) {
    try {
      payload = gunzipSync(payload)
    } catch {
      // 解压失败时保留原始内容，交给上层按文本处理
    }
  }

  let json = null
  if (serialization === SERIALIZATION.JSON && payload.length > 0) {
    try {
      json = JSON.parse(payload.toString('utf8'))
    } catch {
      json = null
    }
  }

  return { messageType, flags, sequence, payload, json }
}

function buildClientConfig() {
  return {
    user: { uid: 'mirrcv' },
    audio: { format: 'pcm', rate: 16000, bits: 16, channel: 1, codec: 'raw' },
    request: {
      model_name: 'bigmodel',
      enable_itn: true,
      enable_punc: true,
      enable_nonstream: true,
      show_utterances: true,
      result_type: 'full',
      end_window_size: 800
    }
  }
}

function buildAuthHeaders(apiKey, resourceId) {
  return {
    'X-Api-Key': apiKey,
    'X-Api-Resource-Id': resourceId,
    'X-Api-Request-Id': randomUUID()
  }
}

class AsrSession {
  constructor({ requestId, apiKey, resourceId, sender }) {
    this.requestId = requestId
    this.apiKey = apiKey
    this.resourceId = resourceId
    this.sender = sender

    this.ws = null
    this.opened = false
    this.finishing = false
    this.finalized = false
    this.connectSettled = false
    this.pendingReject = null

    this.audioBuffer = Buffer.alloc(0)
    this.sequence = 2
    this.definiteText = ''
    this.partialText = ''

    this.connectTimer = null
    this.idleTimer = null
    this.finishTimer = null

    this.onSenderDestroyed = () => {
      if (!this.opened) {
        this.failConnect(createError('ASR_CANCELLED', '语音识别已取消'))
      } else {
        this.abort()
      }
    }
  }

  emit(payload) {
    if (this.sender.isDestroyed()) return
    this.sender.send('voice:event', { requestId: this.requestId, ...payload })
  }

  connect() {
    return new Promise((resolve, reject) => {
      this.pendingReject = reject

      this.ws = new WebSocket(ENDPOINT, {
        headers: buildAuthHeaders(this.apiKey, this.resourceId),
        handshakeTimeout: CONNECT_TIMEOUT_MS
      })

      this.sender.once('destroyed', this.onSenderDestroyed)

      this.connectTimer = setTimeout(() => {
        this.failConnect(createError('ASR_CONNECT_TIMEOUT', '语音识别连接超时，请检查网络后重试'))
      }, CONNECT_TIMEOUT_MS)

      this.ws.on('open', () => {
        if (this.finalized) return
        clearTimeout(this.connectTimer)
        this.opened = true
        this.connectSettled = true
        try {
          this.sendConfig()
        } catch (err) {
          const failure = createError('ASR_CONFIG_FAILED', `语音识别初始化失败：${err.message}`)
          if (this.pendingReject) this.pendingReject(failure)
          this.fail(failure.code, failure.message)
          return
        }
        resolve({ requestId: this.requestId })
      })

      this.ws.on('message', (data) => this.handleMessage(data))

      this.ws.on('unexpected-response', (_req, res) => {
        let body = ''
        res.on('data', (chunk) => {
          if (body.length < 300) body += chunk.toString('utf8')
        })
        res.on('end', () => {
          const detail = body.trim() ? `：${body.trim().slice(0, 160)}` : ''
          this.failConnect(
            createError('ASR_HANDSHAKE_FAILED', `语音识别鉴权失败（HTTP ${res.statusCode}）${detail}`)
          )
        })
        res.on('error', () => {})
      })

      this.ws.on('error', (err) => {
        if (!this.opened) {
          this.failConnect(createError('ASR_CONNECT_FAILED', `语音识别连接失败：${err.message}`))
        } else {
          this.fail('ASR_CONNECT_FAILED', '语音识别连接中断，请检查网络后重试')
        }
      })

      this.ws.on('close', () => {
        if (!this.opened) {
          this.failConnect(createError('ASR_CONNECT_FAILED', '语音识别连接已关闭'))
        } else if (!this.finalized) {
          if (this.finishing) {
            this.finalize()
          } else {
            this.fail('ASR_CONNECT_CLOSED', '语音识别连接已断开，请检查网络后重试')
          }
        }
      })
    })
  }

  failConnect(err) {
    if (this.connectSettled) return
    this.connectSettled = true
    this.finalized = true
    this.clearTimers()
    this.closeSocket()
    sessions.delete(this.requestId)
    this.sender.removeListener('destroyed', this.onSenderDestroyed)
    if (this.pendingReject) this.pendingReject(err)
  }

  sendConfig() {
    this.sendFrame({
      messageType: MESSAGE_TYPE.FULL_CLIENT_REQUEST,
      flags: FLAGS.NO_SEQUENCE,
      sequence: 1,
      payload: Buffer.from(JSON.stringify(buildClientConfig()), 'utf8'),
      serialization: SERIALIZATION.JSON,
      compression: COMPRESSION.GZIP
    })
  }

  sendFrame({ messageType, flags, sequence, payload, serialization, compression }) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false
    this.ws.send(packFrame({ messageType, flags, sequence, payload, serialization, compression }))
    return true
  }

  pushAudio(chunk) {
    if (!this.opened || this.finishing || this.finalized) return false

    this.audioBuffer = Buffer.concat([this.audioBuffer, chunk])
    while (this.audioBuffer.length >= AUDIO_FRAME_BYTES) {
      const frame = this.audioBuffer.subarray(0, AUDIO_FRAME_BYTES)
      this.audioBuffer = this.audioBuffer.subarray(AUDIO_FRAME_BYTES)
      this.sendAudioFrame(frame, false)
    }
    this.resetIdle()
    return true
  }

  sendAudioFrame(pcm, last) {
    this.sendFrame({
      messageType: MESSAGE_TYPE.AUDIO_ONLY_REQUEST,
      flags: last ? FLAGS.LAST : FLAGS.NO_SEQUENCE,
      sequence: this.sequence++,
      payload: pcm,
      serialization: SERIALIZATION.NONE,
      compression: COMPRESSION.GZIP
    })
  }

  finish() {
    if (this.finalized) return
    if (!this.opened) {
      this.finalize()
      return
    }
    if (this.finishing) return

    this.finishing = true
    const rest = this.audioBuffer
    this.audioBuffer = Buffer.alloc(0)
    this.sendAudioFrame(rest, true)

    clearTimeout(this.finishTimer)
    this.finishTimer = setTimeout(() => this.finalize(), FINISH_TIMEOUT_MS)
    this.resetIdle()
  }

  abort() {
    if (this.finalized) return
    // 建连阶段被取消时，先让 startAsr 的 await 结束，避免 IPC 永久挂起
    if (!this.connectSettled) {
      this.failConnect(createError('ASR_CANCELLED', '语音识别已取消'))
      return
    }
    this.finalized = true
    this.clearTimers()
    this.closeSocket()
    sessions.delete(this.requestId)
    this.cleanup()
    this.emit({ type: 'cancelled' })
  }

  fail(code, message) {
    if (this.finalized) return
    this.finalized = true
    this.clearTimers()
    this.closeSocket()
    sessions.delete(this.requestId)
    this.cleanup()
    this.emit({ type: 'error', code, message })
  }

  finalize() {
    if (this.finalized) return
    this.finalized = true
    this.clearTimers()
    this.closeSocket()
    sessions.delete(this.requestId)
    this.cleanup()
    this.emit({ type: 'done', text: `${this.definiteText}${this.partialText}` })
  }

  handleMessage(data) {
    if (this.finalized) return
    this.resetIdle()

    const buffer = Buffer.isBuffer(data)
      ? data
      : Array.isArray(data)
        ? Buffer.concat(data)
        : Buffer.from(data)
    const frame = parseFrame(buffer)
    if (!frame) return

    if (frame.messageType === MESSAGE_TYPE.SERVER_ACK) return

    if (frame.messageType === MESSAGE_TYPE.ERROR_INFORMATION) {
      const info = frame.json || {}
      const message =
        info.message || info.error || frame.payload?.toString('utf8') || '语音识别服务返回错误'
      this.fail('ASR_SERVER_ERROR', String(message).slice(0, 300))
      return
    }

    if (frame.messageType !== MESSAGE_TYPE.FULL_SERVER_RESPONSE) return

    if (frame.json) this.consumeResult(frame.json)
    if ((frame.flags & 0x2) === 0x2) this.finalize()
  }

  consumeResult(json) {
    const result = json?.message?.result || json?.result
    if (!result) return

    // result_type=full 时 text 是累计全文，直接以它为准；
    // 某些响应只有 utterances，则退化为按 definite/partial 拼接。
    const text = String(result.text || '')
    if (text) {
      if (text === this.definiteText && !this.partialText) return
      this.definiteText = text
      this.partialText = ''
      this.emit({ type: 'transcript', definite: text, partial: '' })
      return
    }

    const utterances = Array.isArray(result.utterances) ? result.utterances : null
    if (!utterances || utterances.length === 0) return

    const definite = utterances
      .filter((item) => item?.definite)
      .map((item) => item?.text || '')
      .join('')
    const partial = utterances
      .filter((item) => !item?.definite)
      .map((item) => item?.text || '')
      .join('')

    if (definite === this.definiteText && partial === this.partialText) return
    this.definiteText = definite
    this.partialText = partial
    this.emit({ type: 'transcript', definite, partial })
  }

  resetIdle() {
    clearTimeout(this.idleTimer)
    if (this.finalized) return
    this.idleTimer = setTimeout(() => {
      this.fail('ASR_TIMEOUT', '语音识别长时间无响应，请检查网络后重试')
    }, IDLE_TIMEOUT_MS)
    this.idleTimer.unref?.()
  }

  clearTimers() {
    clearTimeout(this.connectTimer)
    clearTimeout(this.idleTimer)
    clearTimeout(this.finishTimer)
  }

  closeSocket() {
    const socket = this.ws
    this.ws = null
    if (!socket) return
    try {
      socket.removeAllListeners()
      socket.terminate()
    } catch {
      // 忽略关闭异常
    }
  }

  cleanup() {
    if (this.sender && !this.sender.isDestroyed()) {
      this.sender.removeListener('destroyed', this.onSenderDestroyed)
    }
  }
}

export async function startAsr({ requestId, sender }) {
  if (sessions.has(requestId)) {
    throw createError('ASR_DUPLICATE', '语音识别会话已存在')
  }

  const settings = getAllSettings()
  if (settings.voiceEnabled !== 'true') {
    throw createError('VOICE_DISABLED', '语音作答已关闭，请到设置页开启')
  }

  const resourceId = String(settings['doubao.asr.resourceId'] || '').trim()
  const apiKey = await getSecret('doubaoAsr')

  if (!resourceId) throw createError('ASR_CONFIG_MISSING', '未配置豆包语音 Resource ID')
  if (!apiKey) throw createError('ASR_CONFIG_MISSING', '未配置豆包语音 API Key，请到设置页填写')

  const session = new AsrSession({ requestId, apiKey, resourceId, sender })
  sessions.set(requestId, session)

  try {
    await session.connect()
  } catch (err) {
    sessions.delete(requestId)
    throw err
  }

  return { requestId }
}

export function sendAudio(requestId, chunk) {
  const session = sessions.get(requestId)
  if (!session) return { accepted: false }
  return { accepted: session.pushAudio(chunk) }
}

export function stopAsr(requestId) {
  const session = sessions.get(requestId)
  if (!session) return { stopped: false }
  session.finish()
  return { stopped: true }
}

export function cancelAsr(requestId) {
  const session = sessions.get(requestId)
  if (!session) return { cancelled: false }
  session.abort()
  return { cancelled: true }
}

/**
 * 连接测试：用已保存的 API Key 与指定 Resource ID 建连，发送一小段静音并等待首个识别结果。
 * 不依赖语音总开关，也不影响进行中的面试会话。
 */
export async function testAsrConnection({ resourceId } = {}) {
  const settings = getAllSettings()
  const apiKey = await getSecret('doubaoAsr')
  const rid = String(resourceId || settings['doubao.asr.resourceId'] || '').trim()

  if (!apiKey) throw createError('ASR_CONFIG_MISSING', '未配置豆包语音 API Key，请先保存 Key')
  if (!rid) throw createError('ASR_CONFIG_MISSING', '未配置豆包语音 Resource ID')

  const startedAt = Date.now()

  return new Promise((resolve, reject) => {
    const ws = new WebSocket(ENDPOINT, {
      headers: buildAuthHeaders(apiKey, rid),
      handshakeTimeout: 10000
    })

    let settled = false
    let timer = null

    const cleanup = () => {
      clearTimeout(timer)
      try {
        ws.removeAllListeners()
        ws.terminate()
      } catch {
        // 忽略关闭异常
      }
    }

    const succeed = () => {
      if (settled) return
      settled = true
      cleanup()
      resolve({ ok: true, resourceId: rid, latencyMs: Date.now() - startedAt })
    }

    const fail = (err) => {
      if (settled) return
      settled = true
      cleanup()
      reject(err)
    }

    timer = setTimeout(() => {
      fail(createError('ASR_TEST_TIMEOUT', '连接测试超时，请检查网络后重试'))
    }, 12000)
    timer.unref?.()

    ws.on('open', () => {
      ws.send(
        packFrame({
          messageType: MESSAGE_TYPE.FULL_CLIENT_REQUEST,
          flags: FLAGS.NO_SEQUENCE,
          sequence: 1,
          payload: Buffer.from(JSON.stringify(buildClientConfig()), 'utf8'),
          serialization: SERIALIZATION.JSON,
          compression: COMPRESSION.GZIP
        })
      )

      // 发 160ms 静音 + 结束包，确保服务端一定返回结果，从而验证 Key、Resource ID 与网络
      setTimeout(() => {
        if (settled || ws.readyState !== WebSocket.OPEN) return
        ws.send(
          packFrame({
            messageType: MESSAGE_TYPE.AUDIO_ONLY_REQUEST,
            flags: FLAGS.NO_SEQUENCE,
            sequence: 2,
            payload: Buffer.alloc(AUDIO_FRAME_BYTES),
            serialization: SERIALIZATION.NONE,
            compression: COMPRESSION.GZIP
          })
        )
        ws.send(
          packFrame({
            messageType: MESSAGE_TYPE.AUDIO_ONLY_REQUEST,
            flags: FLAGS.LAST,
            sequence: -1,
            payload: Buffer.alloc(0),
            serialization: SERIALIZATION.NONE,
            compression: COMPRESSION.GZIP
          })
        )
      }, 150)
    })

    ws.on('message', (data) => {
      const buffer = Buffer.isBuffer(data)
        ? data
        : Array.isArray(data)
          ? Buffer.concat(data)
          : Buffer.from(data)
      const frame = parseFrame(buffer)
      if (!frame) return

      if (frame.messageType === MESSAGE_TYPE.ERROR_INFORMATION) {
        const info = frame.json || {}
        const message = info.message || info.error || frame.payload?.toString('utf8') || '服务端返回错误'
        fail(createError('ASR_SERVER_ERROR', String(message).slice(0, 300)))
        return
      }

      if (frame.messageType === MESSAGE_TYPE.FULL_SERVER_RESPONSE) {
        succeed()
      }
    })

    ws.on('unexpected-response', (_req, res) => {
      let body = ''
      res.on('data', (chunk) => {
        if (body.length < 300) body += chunk.toString('utf8')
      })
      res.on('end', () => {
        const detail = body.trim() ? `：${body.trim().slice(0, 160)}` : ''
        fail(createError('ASR_HANDSHAKE_FAILED', `鉴权失败（HTTP ${res.statusCode}）${detail}`))
      })
      res.on('error', () => {})
    })

    ws.on('error', (err) => {
      fail(createError('ASR_CONNECT_FAILED', `连接失败：${err.message}`))
    })

    ws.on('close', () => {
      if (!settled) fail(createError('ASR_CONNECT_CLOSED', '连接已关闭，请检查网络后重试'))
    })
  })
}
