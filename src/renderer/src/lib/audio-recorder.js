import workletSource from '../audio/pcm-worklet.js?raw'

function mapMediaError(err) {
  if (err?.name === 'NotAllowedError') return '麦克风权限被拒绝，请在系统设置中允许后重试'
  if (err?.name === 'NotFoundError') return '未找到可用麦克风，请检查设备连接'
  if (err?.name === 'NotReadableError') return '麦克风被其他应用占用，请关闭占用程序后重试'
  return err?.message || '无法启动麦克风'
}

/**
 * 麦克风采集：AudioWorklet 内完成 16kHz / 16bit / 单声道重采样，
 * 40ms 一帧回调给调用方，由调用方经 IPC 送入主进程。
 */
export class VoiceRecorder {
  constructor({ onFrame, onLevel } = {}) {
    this.onFrame = onFrame
    this.onLevel = onLevel
    this.stream = null
    this.context = null
    this.source = null
    this.worklet = null
    this.analyser = null
    this.sink = null
    this.raf = null
    this.stopped = false
  }

  async start() {
    if (this.stream) return

    let stream
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        }
      })
    } catch (err) {
      throw new Error(mapMediaError(err))
    }

    try {
      const context = new AudioContext()
      // 自动播放策略下 AudioContext 可能以 suspended 启动，点击手势内恢复
      context.resume().catch(() => {})
      // 用 blob URL 加载 worklet：避免 file:// 下的模块加载限制，CSP 已放行 blob:
      const blobUrl = URL.createObjectURL(new Blob([workletSource], { type: 'text/javascript' }))
      try {
        await context.audioWorklet.addModule(blobUrl)
      } finally {
        URL.revokeObjectURL(blobUrl)
      }

      const source = context.createMediaStreamSource(stream)
      const worklet = new AudioWorkletNode(context, 'pcm16-worklet')
      const analyser = context.createAnalyser()
      analyser.fftSize = 512

      // 工作节点需要连到 destination 才会被持续调度；输出为静音，不会回放麦克风
      const sink = context.createGain()
      sink.gain.value = 0

      worklet.port.onmessage = (event) => this.onFrame?.(event.data)
      source.connect(worklet)
      worklet.connect(sink)
      sink.connect(context.destination)
      source.connect(analyser)

      this.stream = stream
      this.context = context
      this.source = source
      this.worklet = worklet
      this.analyser = analyser
      this.sink = sink
      this.stopped = false

      this.runLevelMeter()
    } catch (err) {
      stream.getTracks().forEach((track) => track.stop())
      throw new Error(`音频处理初始化失败：${err.message}`)
    }
  }

  runLevelMeter() {
    const data = new Uint8Array(this.analyser.fftSize)
    let lastEmit = 0

    const tick = (now) => {
      if (this.stopped) return
      if (now - lastEmit >= 100) {
        lastEmit = now
        this.analyser.getByteTimeDomainData(data)
        let sum = 0
        for (let i = 0; i < data.length; i += 1) {
          const value = (data[i] - 128) / 128
          sum += value * value
        }
        const rms = Math.sqrt(sum / data.length)
        this.onLevel?.(Math.min(1, rms * 3))
      }
      this.raf = requestAnimationFrame(tick)
    }

    this.raf = requestAnimationFrame(tick)
  }

  async stop() {
    this.stopped = true
    if (this.raf) cancelAnimationFrame(this.raf)
    this.raf = null

    if (this.worklet) {
      this.worklet.port.onmessage = null
      this.worklet.disconnect()
    }
    this.source?.disconnect()
    this.analyser?.disconnect()
    this.sink?.disconnect()

    if (this.stream) {
      this.stream.getTracks().forEach((track) => track.stop())
    }
    if (this.context) {
      await this.context.close().catch(() => {})
    }

    this.onLevel?.(0)
    this.stream = null
    this.context = null
    this.source = null
    this.worklet = null
    this.analyser = null
    this.sink = null
  }
}
