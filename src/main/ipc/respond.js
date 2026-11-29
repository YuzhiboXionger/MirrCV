import { ipcMain } from 'electron'
import { z } from 'zod'

/**
 * 所有 IPC 统一返回 { ok, data } 或 { ok:false, code, message }，
 * 入参一律先过 zod，非法参数直接拒绝，避免脏数据流入业务层。
 */
export function ok(data = null) {
  return { ok: true, data }
}

export function fail(code, message) {
  return { ok: false, code, message }
}

function toErrorResponse(err) {
  if (err instanceof z.ZodError) {
    return fail('INVALID_ARGUMENT', err.issues[0]?.message || '参数校验失败')
  }
  return fail(err?.code || 'INTERNAL_ERROR', err?.message || '未知错误')
}

export function handle(channel, schema, handler) {
  ipcMain.handle(channel, async (_event, payload) => {
    try {
      const input = schema ? schema.parse(payload) : undefined
      return ok(await handler(input))
    } catch (err) {
      return toErrorResponse(err)
    }
  })
}

/** 需要拿到 event（例如推送流式事件）时用这个 */
export function handleWithEvent(channel, schema, handler) {
  ipcMain.handle(channel, async (event, payload) => {
    try {
      const input = schema ? schema.parse(payload) : undefined
      return ok(await handler(event, input))
    } catch (err) {
      return toErrorResponse(err)
    }
  })
}
