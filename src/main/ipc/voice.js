import { ipcMain } from 'electron'
import { z } from 'zod'
import { cancelAsr, sendAudio, startAsr, stopAsr, testAsrConnection } from '../services/asr'
import { handle, handleWithEvent } from './respond'

const requestSchema = z.object({ requestId: z.string().min(1).max(80) })

const testSchema = z
  .object({ resourceId: z.string().max(80).optional() })
  .optional()

const audioSchema = z.object({
  requestId: z.string().min(1).max(80),
  chunk: z.union([z.instanceof(Uint8Array), z.instanceof(ArrayBuffer)])
})

function toBuffer(chunk) {
  if (chunk instanceof ArrayBuffer) return Buffer.from(chunk)
  if (ArrayBuffer.isView(chunk)) return Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength)
  return Buffer.from(chunk)
}

export function registerVoiceIpc() {
  handle('voice:test', testSchema, (input) => testAsrConnection(input || {}))

  handleWithEvent('voice:start', requestSchema, (event, { requestId }) =>
    startAsr({ requestId, sender: event.sender })
  )

  handle('voice:stop', requestSchema, ({ requestId }) => stopAsr(requestId))
  handle('voice:cancel', requestSchema, ({ requestId }) => cancelAsr(requestId))

  // 音频帧 25 次/秒，用单向通道发送，不等待返回值
  ipcMain.on('voice:audio', (_event, payload) => {
    const parsed = audioSchema.safeParse(payload)
    if (!parsed.success) return
    sendAudio(parsed.data.requestId, toBuffer(parsed.data.chunk))
  })
}
