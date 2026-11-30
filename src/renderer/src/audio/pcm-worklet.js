/**
 * 麦克风 PCM 预处理：浏览器音频线程内直接重采样为 16kHz / 16bit / 单声道，
 * 每 40ms（640 个采样点）向主线程发送一帧。音频不落盘。
 */
class Pcm16Worklet extends AudioWorkletProcessor {
  constructor() {
    super()
    this.targetRate = 16000
    this.ratio = sampleRate / this.targetRate
    this.inputBuffer = []
    this.readPos = 0
    this.chunk = new Int16Array(640)
    this.offset = 0
  }

  process(inputs) {
    const channel = inputs[0]?.[0]
    if (!channel) return true

    for (let i = 0; i < channel.length; i += 1) {
      this.inputBuffer.push(channel[i])
    }

    while (this.readPos + 1 < this.inputBuffer.length) {
      const index = Math.floor(this.readPos)
      const fraction = this.readPos - index
      const sample = this.inputBuffer[index] * (1 - fraction) + this.inputBuffer[index + 1] * fraction
      const clamped = Math.max(-1, Math.min(1, sample))
      this.chunk[this.offset] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff
      this.offset += 1
      this.readPos += this.ratio

      if (this.offset >= this.chunk.length) {
        const frame = this.chunk.slice()
        this.port.postMessage(frame.buffer, [frame.buffer])
        this.offset = 0
      }
    }

    const consumed = Math.floor(this.readPos)
    if (consumed > 0) {
      this.inputBuffer = this.inputBuffer.slice(consumed)
      this.readPos -= consumed
    }

    return true
  }
}

registerProcessor('pcm16-worklet', Pcm16Worklet)
