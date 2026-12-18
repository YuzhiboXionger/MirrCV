import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { formatDateTime, formatDuration } from '../lib/format'
import { renderMarkdown } from '../lib/markdown'
import { VoiceRecorder } from '../lib/audio-recorder'

const TYPE_LABELS = { technical: '技术', behavioral: '行为', general: '通用' }
const DIFFICULTY_LABELS = { 1: '简单', 2: '中等', 3: '困难' }

export default function InterviewRoom() {
  const { id } = useParams()
  const navigate = useNavigate()

  const [session, setSession] = useState(null)
  const [settings, setSettings] = useState(null)
  const [resumes, setResumes] = useState([])
  const [followupResumeId, setFollowupResumeId] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [activeIndex, setActiveIndex] = useState(0)
  const [answers, setAnswers] = useState({})
  const [durations, setDurations] = useState({})
  const [paused, setPaused] = useState(false)
  const [preview, setPreview] = useState(false)
  const [saveState, setSaveState] = useState('idle')
  const [confirmFinish, setConfirmFinish] = useState(false)
  const [finishing, setFinishing] = useState(false)

  const [followupTexts, setFollowupTexts] = useState({})
  const [followupDraft, setFollowupDraft] = useState({})
  const [followupRunning, setFollowupRunning] = useState(null)
  const [followupError, setFollowupError] = useState('')

  const [voiceStatus, setVoiceStatus] = useState('idle')
  const [voiceLevel, setVoiceLevel] = useState(0)
  const [voiceError, setVoiceError] = useState('')

  const answersRef = useRef({})
  const durationsRef = useRef({})
  const answerModesRef = useRef({})
  const activeItemRef = useRef(null)
  const saveTimerRef = useRef(null)
  const followupRef = useRef({ itemId: null, requestId: '' })

  const recorderRef = useRef(null)
  const voiceTimeoutRef = useRef(null)
  const voiceRef = useRef({ requestId: '', itemId: null, base: '', definite: '', partial: '' })

  const readOnly = session ? session.status !== 'in_progress' : false
  const activeItem = session?.items?.[activeIndex] || null
  const aiEnabled = settings?.aiEnabled === 'true'
  const voiceAvailable = settings?.voiceEnabled === 'true'
  const voiceActive = voiceStatus !== 'idle'

  useEffect(() => {
    let alive = true

    async function load() {
      setLoading(true)
      const [sessionRes, settingsRes, resumesRes] = await Promise.all([
        window.api.sessions.get(Number(id)),
        window.api.settings.load(),
        window.api.resumes.list()
      ])
      if (!alive) return
      setLoading(false)

      if (!sessionRes.ok) {
        setError(sessionRes.message)
        return
      }
      if (!sessionRes.data) {
        setError('面试不存在或已被删除')
        return
      }

      const data = sessionRes.data
      const initialAnswers = {}
      const initialDurations = {}
      const initialModes = {}
      data.items.forEach((item) => {
        initialAnswers[item.id] = item.answer_text || ''
        initialDurations[item.id] = item.duration_sec || 0
        initialModes[item.id] = item.answer_mode || 'keyboard'
      })

      setSession(data)
      setAnswers(initialAnswers)
      answersRef.current = initialAnswers
      setDurations(initialDurations)
      durationsRef.current = initialDurations
      answerModesRef.current = initialModes
      if (settingsRes.ok) setSettings(settingsRes.data.settings)
      if (resumesRes?.ok) setResumes(resumesRes.data)
      setFollowupResumeId(data.config?.resumeId ? String(data.config.resumeId) : '')

      const firstUnanswered = data.items.findIndex((item) => !item.answer_text?.trim())
      setActiveIndex(firstUnanswered >= 0 ? firstUnanswered : 0)
    }

    load()
    return () => {
      alive = false
    }
  }, [id])

  useEffect(() => {
    activeItemRef.current = activeItem
  }, [activeItem])

  // 每秒累加当前题目耗时；暂停与只读时不走表。
  // 每 5 秒静默落一次耗时，避免直接关掉应用时丢失已用时长。
  useEffect(() => {
    if (readOnly || paused || !activeItem) return
    const timer = setInterval(() => {
      const seconds = (durationsRef.current[activeItem.id] || 0) + 1
      const next = { ...durationsRef.current, [activeItem.id]: seconds }
      durationsRef.current = next
      setDurations(next)

      if (seconds % 5 === 0) {
        window.api.sessions.saveAnswer({
          itemId: activeItem.id,
          answerText: answersRef.current[activeItem.id] ?? '',
          answerMode: answerModesRef.current[activeItem.id] || 'keyboard',
          durationSec: seconds
        })
      }
    }, 1000)
    return () => clearInterval(timer)
  }, [readOnly, paused, activeItem])

  // 追问流式事件；只接收 kind=followup 且 requestId 匹配的增量
  useEffect(() => {
    if (!window.api) return
    const unsubscribe = window.api.ai.onEvent((payload) => {
      if (!payload || payload.kind !== 'followup') return
      if (payload.requestId !== followupRef.current.requestId) return

      const itemId = followupRef.current.itemId

      if (payload.type === 'delta') {
        setFollowupDraft((prev) => ({ ...prev, [itemId]: (prev[itemId] || '') + payload.text }))
        return
      }

      if (payload.type === 'done') {
        const text = (payload.text || '').trim()
        setFollowupTexts((prev) => ({
          ...prev,
          [itemId]: text ? [...(prev[itemId] || []), text] : prev[itemId] || []
        }))
        setFollowupDraft((prev) => ({ ...prev, [itemId]: '' }))
        setFollowupRunning(null)
        followupRef.current = { itemId: null, requestId: '' }
        return
      }

      if (payload.type === 'cancelled') {
        setFollowupDraft((prev) => ({ ...prev, [itemId]: '' }))
        setFollowupRunning(null)
        followupRef.current = { itemId: null, requestId: '' }
        return
      }

      setFollowupError(payload.message || '追问失败')
      setFollowupDraft((prev) => ({ ...prev, [itemId]: '' }))
      setFollowupRunning(null)
      followupRef.current = { itemId: null, requestId: '' }
    })
    return unsubscribe
  }, [])

  // 组件卸载 / 切页前强制保存当前题
  useEffect(() => {
    return () => {
      clearTimeout(saveTimerRef.current)
      const item = activeItemRef.current
      if (!item || readOnly) return
      window.api.sessions.saveAnswer({
        itemId: item.id,
        answerText: answersRef.current[item.id] ?? '',
        answerMode: answerModesRef.current[item.id] || 'keyboard',
        durationSec: durationsRef.current[item.id] ?? 0
      })
    }
  }, [readOnly])

  // 离开页面时取消未完成的追问
  useEffect(() => {
    return () => {
      if (followupRef.current.requestId) {
        window.api.ai.cancelFollowup(followupRef.current.requestId)
      }
    }
  }, [])

  // 语音识别流式事件；只处理当前 requestId
  useEffect(() => {
    if (!window.api?.voice) return
    const unsubscribe = window.api.voice.onEvent((payload) => {
      if (!payload || payload.requestId !== voiceRef.current.requestId) return

      if (payload.type === 'transcript') {
        voiceRef.current.definite = payload.definite || ''
        voiceRef.current.partial = payload.partial || ''
        applyVoiceTranscript(payload.definite || '', payload.partial || '')
        return
      }

      if (payload.type === 'done') {
        finishVoice(payload.text || '')
        return
      }

      if (payload.type === 'cancelled') {
        resetVoice()
        return
      }

      // error：保留已经识别出的文本并落库
      setVoiceError(`${payload.message || '语音识别失败'}（已保留当前文本）`)
      saveVoiceAnswer(voiceRef.current.itemId)
      resetVoice()
    })
    return unsubscribe
  }, [])

  // 卸载时释放麦克风并关闭识别会话，避免后台继续占用
  useEffect(() => {
    return () => {
      clearTimeout(voiceTimeoutRef.current)
      if (recorderRef.current) {
        recorderRef.current.stop()
        recorderRef.current = null
      }
      if (voiceRef.current.requestId) {
        window.api.voice.cancel(voiceRef.current.requestId)
      }
    }
  }, [])

  async function flushSave(itemId) {
    if (readOnly) return
    const target = itemId ?? activeItemRef.current?.id
    if (!target) return

    clearTimeout(saveTimerRef.current)
    saveTimerRef.current = null

    const res = await window.api.sessions.saveAnswer({
      itemId: target,
      answerText: answersRef.current[target] ?? '',
      durationSec: durationsRef.current[target] ?? 0,
      answerMode: answerModesRef.current[target] || 'keyboard'
    })
    if (res.ok) setSaveState('saved')
    else setError(res.message)
  }

  function changeAnswer(value) {
    if (!activeItem || readOnly) return
    const next = { ...answersRef.current, [activeItem.id]: value }
    answersRef.current = next
    answerModesRef.current[activeItem.id] = 'keyboard'
    setAnswers(next)
    setSaveState('saving')

    clearTimeout(saveTimerRef.current)
    saveTimerRef.current = setTimeout(() => flushSave(activeItem.id), 800)
  }

  async function switchTo(index) {
    if (index === activeIndex) return
    if (voiceActive) await abortVoice()
    if (!readOnly) await flushSave()
    setPreview(false)
    setFollowupError('')
    setVoiceError('')
    setActiveIndex(index)
  }

  async function leave() {
    if (voiceActive) await abortVoice()
    if (!readOnly) await flushSave()
    navigate('/interview')
  }

  async function togglePause() {
    if (!readOnly) await flushSave()
    setPaused((prev) => !prev)
  }

  async function toggleTimer() {
    if (!session || readOnly) return
    await flushSave()
    const res = await window.api.sessions.setTimer(session.id, !session.timer_enabled)
    if (!res.ok) {
      setError(res.message)
      return
    }
    setSession((prev) => ({ ...prev, timer_enabled: !prev.timer_enabled }))
  }

  async function finish() {
    if (!session) return
    setFinishing(true)
    if (voiceActive) await abortVoice()
    if (followupRef.current.requestId) {
      await window.api.ai.cancelFollowup(followupRef.current.requestId)
    }
    await flushSave()
    const res = await window.api.sessions.finish(session.id)
    setFinishing(false)
    if (!res.ok) {
      setError(res.message)
      return
    }
    navigate('/interview', { replace: true })
  }

  async function changeFollowupResume(value) {
    setFollowupResumeId(value)
    if (!session || readOnly) return
    const res = await window.api.sessions.setResume(session.id, value ? Number(value) : null)
    if (!res.ok) {
      setFollowupError(res.message)
      return
    }
    if (res.data) setSession((prev) => ({ ...prev, config: res.data.config }))
  }

  async function askFollowup() {
    if (!activeItem || readOnly) return
    if (!aiEnabled) {
      setFollowupError('AI 总开关已关闭，请到设置页开启后再使用追问')
      return
    }
    if (followupRunning) return

    setFollowupError('')
    const requestId = `fu-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
    followupRef.current = { itemId: activeItem.id, requestId }
    setFollowupRunning({ itemId: activeItem.id, requestId })
    setFollowupDraft((prev) => ({ ...prev, [activeItem.id]: '' }))

    const res = await window.api.ai.followup({
      requestId,
      provider: settings?.defaultProvider,
      resumeId: followupResumeId ? Number(followupResumeId) : undefined,
      question: {
        title: activeItem.question?.title || '',
        content: activeItem.question?.content || '',
        reference_answer: activeItem.question?.reference_answer || '',
        followups: activeItem.question?.followups || []
      },
      answer: answersRef.current[activeItem.id] || '',
      asked: followupTexts[activeItem.id] || []
    })

    if (!res.ok) {
      setFollowupError(res.message)
      setFollowupRunning(null)
      followupRef.current = { itemId: null, requestId: '' }
    }
  }

  async function cancelFollowup() {
    if (!followupRunning) return
    await window.api.ai.cancelFollowup(followupRunning.requestId)
  }

  function resetVoice() {
    clearTimeout(voiceTimeoutRef.current)
    voiceTimeoutRef.current = null
    if (recorderRef.current) {
      recorderRef.current.stop()
      recorderRef.current = null
    }
    voiceRef.current = { requestId: '', itemId: null, base: '', definite: '', partial: '' }
    setVoiceStatus('idle')
    setVoiceLevel(0)
  }

  function applyVoiceTranscript(definite, partial) {
    const { itemId, base } = voiceRef.current
    if (!itemId) return
    const separator = base && !/\s$/.test(base) && (definite || partial) ? ' ' : ''
    const text = `${base}${separator}${definite}${partial}`
    const next = { ...answersRef.current, [itemId]: text }
    answersRef.current = next
    setAnswers(next)
    setSaveState('saving')
  }

  function saveVoiceAnswer(itemId) {
    const target = itemId || voiceRef.current.itemId
    if (!target) return
    if (voiceRef.current.definite || voiceRef.current.partial) {
      answerModesRef.current[target] = 'voice'
    }
    window.api.sessions
      .saveAnswer({
        itemId: target,
        answerText: answersRef.current[target] ?? '',
        durationSec: durationsRef.current[target] ?? 0,
        answerMode: answerModesRef.current[target] || 'keyboard'
      })
      .then((res) => {
        if (res.ok) setSaveState('saved')
        else setError(res.message)
      })
  }

  function finishVoice(text) {
    const itemId = voiceRef.current.itemId
    if (text) applyVoiceTranscript(text, '')
    saveVoiceAnswer(itemId)
    resetVoice()
  }

  async function startVoice() {
    if (readOnly || !activeItem || voiceActive || voiceRef.current.requestId) return
    if (!voiceAvailable) {
      setVoiceError('语音作答未开启，请到设置页开启并配置豆包语音')
      return
    }
    if (!window.api?.voice) {
      setVoiceError('当前版本未提供语音接口')
      return
    }

    setVoiceError('')
    setPreview(false)

    const requestId = `asr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
    voiceRef.current = {
      requestId,
      itemId: activeItem.id,
      base: answersRef.current[activeItem.id] || '',
      definite: '',
      partial: ''
    }
    setVoiceStatus('connecting')
    setVoiceLevel(0)

    const res = await window.api.voice.start(requestId)
    if (!res.ok) {
      setVoiceError(res.message)
      resetVoice()
      return
    }

    const recorder = new VoiceRecorder({
      onFrame: (buffer) => window.api.voice.audio(requestId, buffer),
      onLevel: setVoiceLevel
    })

    try {
      await recorder.start()
    } catch (err) {
      await window.api.voice.cancel(requestId)
      setVoiceError(err.message)
      resetVoice()
      return
    }

    // 等待麦克风授权期间连接可能已被取消或超时
    if (voiceRef.current.requestId !== requestId) {
      await recorder.stop()
      return
    }

    recorderRef.current = recorder
    setVoiceStatus('listening')
  }

  async function stopVoice() {
    if (voiceStatus !== 'listening') return
    const requestId = voiceRef.current.requestId
    if (!requestId) return

    setVoiceStatus('finishing')
    if (recorderRef.current) {
      await recorderRef.current.stop()
      recorderRef.current = null
    }

    const res = await window.api.voice.stop(requestId)
    if (!res.ok) {
      setVoiceError(res.message)
      saveVoiceAnswer(voiceRef.current.itemId)
      resetVoice()
      return
    }

    clearTimeout(voiceTimeoutRef.current)
    voiceTimeoutRef.current = setTimeout(() => {
      if (voiceRef.current.requestId !== requestId) return
      setVoiceError('语音识别收尾超时，已保留当前文本')
      saveVoiceAnswer(voiceRef.current.itemId)
      resetVoice()
    }, 8000)
  }

  async function abortVoice() {
    const requestId = voiceRef.current.requestId
    if (!requestId) return
    if (recorderRef.current) {
      await recorderRef.current.stop()
      recorderRef.current = null
    }
    await window.api.voice.cancel(requestId)
    saveVoiceAnswer(voiceRef.current.itemId)
    resetVoice()
  }

  // 快捷键：Ctrl+S 保存、Alt+←/→ 切换题目、Alt+P 暂停/继续
  useEffect(() => {
    function onKeyDown(event) {
      const mod = event.ctrlKey || event.metaKey

      if (mod && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 's') {
        event.preventDefault()
        if (!readOnly) flushSave()
        return
      }

      if (!event.altKey || mod || event.shiftKey) return

      if (event.key === 'ArrowRight') {
        event.preventDefault()
        if (session && activeIndex < session.items.length - 1) switchTo(activeIndex + 1)
        return
      }

      if (event.key === 'ArrowLeft') {
        event.preventDefault()
        if (activeIndex > 0) switchTo(activeIndex - 1)
        return
      }

      if (event.key.toLowerCase() === 'p') {
        event.preventDefault()
        if (!readOnly) togglePause()
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [readOnly, session, activeIndex, voiceStatus])

  if (loading) {
    return (
      <main className="page wide">
        <p className="hint">正在加载面试…</p>
      </main>
    )
  }

  if (error && !session) {
    return (
      <main className="page wide">
        <p className="error">{error}</p>
        <Link className="btn" to="/interview">
          返回面试列表
        </Link>
      </main>
    )
  }

  if (!session || !activeItem) {
    return (
      <main className="page wide">
        <p className="hint">本场面试没有题目。</p>
        <Link className="btn" to="/interview">
          返回面试列表
        </Link>
      </main>
    )
  }

  const totalDuration = Object.values(durations).reduce((sum, value) => sum + (Number(value) || 0), 0)
  const answeredCount = session.items.filter((item) => answers[item.id]?.trim()).length
  const runningIndex = followupRunning
    ? session.items.findIndex((item) => item.id === followupRunning.itemId)
    : -1
  const answerText = answers[activeItem.id] || ''

  return (
    <main className="page wide interview-room">
      <div className="interview-top card">
        <div className="top-left">
          <button className="btn ghost" onClick={leave}>
            ← 返回
          </button>
          <span className="q-title">{session.title}</span>
          <span className={readOnly ? 'tag' : paused ? 'tag' : 'tag accent'}>
            {readOnly ? '已结束' : paused ? '已暂停' : '进行中'}
          </span>
        </div>

        <div className="top-meta">
          <span className="progress">
            进度 {answeredCount} / {session.items.length}
          </span>
          {session.timer_enabled ? (
            <span className="clock">
              本题 {formatDuration(durations[activeItem.id])} · 总计 {formatDuration(totalDuration)}
            </span>
          ) : (
            <span className="clock">计时已关闭 · 总耗时 {formatDuration(totalDuration)}</span>
          )}
        </div>

        {!readOnly && (
          <div className="top-actions">
            <label className="mini-switch">
              <input type="checkbox" checked={session.timer_enabled} onChange={toggleTimer} />
              计时
            </label>
            <button className="btn" onClick={togglePause}>
              {paused ? '继续' : '暂停'}
            </button>
            {confirmFinish ? (
              <>
                <button className="btn primary" onClick={finish} disabled={finishing}>
                  {finishing ? '结束中…' : '确认结束'}
                </button>
                <button className="btn ghost" onClick={() => setConfirmFinish(false)} disabled={finishing}>
                  取消
                </button>
              </>
            ) : (
              <button className="btn" onClick={() => setConfirmFinish(true)}>
                结束面试
              </button>
            )}
          </div>
        )}
      </div>

      {error && <p className="error">{error}</p>}

      {readOnly && (
        <p className="feedback ok">
          本场面试已于 {formatDateTime(session.finished_at)} 结束，当前为只读回看；
          <Link className="inline-link" to={`/review/${session.id}`}>
            前往复盘
          </Link>
        </p>
      )}

      <div className="interview-grid">
        <aside className="interview-side">
          <section className="card">
            <div className="card-head">
              <h2>本场题目</h2>
              <span className="tag">
                第 {activeIndex + 1} / {session.items.length} 题
              </span>
            </div>
            <ol className="question-nav">
              {session.items.map((item, index) => {
                const answered = Boolean(answers[item.id]?.trim())
                const skipped = item.answer_mode === 'skipped'
                const classes = ['nav-item']
                if (index === activeIndex) classes.push('active')
                if (answered) classes.push('answered')
                if (skipped) classes.push('skipped')
                return (
                  <li key={item.id}>
                    <button className={classes.join(' ')} onClick={() => switchTo(index)}>
                      <span className="q-no">{index + 1}</span>
                      <span className="q-label">{item.question?.title || `第 ${index + 1} 题`}</span>
                      <span className="q-state">
                        {skipped ? '跳过' : answered ? formatDuration(durations[item.id]) : '未答'}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ol>
          </section>

          <section className="card">
            <div className="card-head">
              <h2>当前题目</h2>
              <span className="tags">
                <span className="tag">{TYPE_LABELS[activeItem.question?.type] || '题目'}</span>
                <span className="tag">{DIFFICULTY_LABELS[activeItem.question?.difficulty] || '中等'}</span>
                <span className="tag">耗时 {formatDuration(durations[activeItem.id])}</span>
              </span>
            </div>

            <p className="q-title">{activeItem.question?.title}</p>
            <p className="q-body question-content">{activeItem.question?.content}</p>

            {activeItem.question?.tags?.length > 0 && (
              <span className="tags question-tags">
                {activeItem.question.tags.map((tag) => (
                  <span key={tag} className="tag">
                    {tag}
                  </span>
                ))}
              </span>
            )}

            {activeItem.question?.followups?.length > 0 && (
              <div className="followup-block">
                <h3>预设追问</h3>
                <ul className="followup-preset">
                  {activeItem.question.followups.map((text, index) => (
                    <li key={index}>{text}</li>
                  ))}
                </ul>
              </div>
            )}

            {readOnly && activeItem.question?.reference_answer && (
              <div className="followup-block">
                <h3>参考答案</h3>
                <p className="q-body">{activeItem.question.reference_answer}</p>
              </div>
            )}

            {!readOnly && (
              <div className="followup-block">
                <div className="card-head">
                  <h3>AI 追问</h3>
                  {followupRunning ? (
                    <button className="btn ghost" onClick={cancelFollowup}>
                      取消
                    </button>
                  ) : (
                    <button className="btn" onClick={askFollowup} disabled={!aiEnabled}>
                      让 AI 追问
                    </button>
                  )}
                </div>

                {resumes.length > 0 && (
                  <label className="followup-resume">
                    <span>追问背景简历</span>
                    <select
                      className="mini-select"
                      value={followupResumeId}
                      onChange={(e) => changeFollowupResume(e.target.value)}
                    >
                      <option value="">不使用简历</option>
                      {resumes.map((resume) => (
                        <option key={resume.id} value={resume.id}>
                          {resume.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                {!aiEnabled && (
                  <p className="hint">AI 总开关已关闭，追问不可用；答题与计时不受影响。</p>
                )}
                {followupRunning && runningIndex >= 0 && (
                  <p className="hint">AI 正在为第 {runningIndex + 1} 题生成追问…</p>
                )}
                {followupError && <p className="feedback bad">{followupError}</p>}

                {(followupTexts[activeItem.id] || []).map((text, index) => (
                  <div key={index} className="followup-item">
                    {text}
                  </div>
                ))}
                {followupDraft[activeItem.id] && (
                  <div className="followup-item streaming">{followupDraft[activeItem.id]}</div>
                )}
                {aiEnabled &&
                  !followupRunning &&
                  !(followupTexts[activeItem.id] || []).length &&
                  !followupDraft[activeItem.id] && (
                    <p className="hint">作答后可以让 AI 基于你的回答继续追问，结果只保留在本次会话中。</p>
                  )}
              </div>
            )}
          </section>
        </aside>

        <section className="interview-main card">
          <div className="card-head">
            <h2>作答</h2>
            <div className="segmented">
              <button className={preview ? 'seg' : 'seg active'} onClick={() => setPreview(false)}>
                编辑
              </button>
              <button className={preview ? 'seg active' : 'seg'} onClick={() => setPreview(true)}>
                预览
              </button>
            </div>
          </div>

          {!readOnly && (
            <div className="voice-bar">
              <button
                className={voiceStatus === 'listening' ? 'btn primary' : 'btn'}
                onClick={voiceStatus === 'listening' ? stopVoice : startVoice}
                disabled={
                  voiceStatus === 'connecting' ||
                  voiceStatus === 'finishing' ||
                  (voiceStatus === 'idle' && !voiceAvailable)
                }
              >
                {voiceStatus === 'connecting'
                  ? '连接中…'
                  : voiceStatus === 'listening'
                    ? '停止语音'
                    : voiceStatus === 'finishing'
                      ? '识别收尾中…'
                      : '语音作答'}
              </button>

              {voiceActive && (
                <div className="mic-level">
                  <span style={{ width: `${Math.round(voiceLevel * 100)}%` }} />
                </div>
              )}

              <span className="hint">
                {voiceStatus === 'listening'
                  ? '正在聆听，识别结果会实时写入作答区'
                  : voiceStatus === 'connecting'
                    ? '正在连接语音识别…'
                    : voiceStatus === 'finishing'
                      ? '正在生成最终文本…'
                      : voiceAvailable
                        ? '音频只在内存中识别，不落盘'
                        : '语音作答未开启，请到设置页开启并配置豆包语音'}
              </span>
            </div>
          )}
          {voiceError && <p className="feedback bad">{voiceError}</p>}

          {preview ? (
            <div
              className="markdown answer-preview"
              dangerouslySetInnerHTML={{ __html: renderMarkdown(answerText) }}
            />
          ) : (
            <textarea
              className="answer-input"
              value={answerText}
              onChange={(e) => changeAnswer(e.target.value)}
              onBlur={() => flushSave()}
              readOnly={readOnly || voiceActive}
              placeholder={
                readOnly
                  ? '本题未作答'
                  : voiceActive
                    ? '语音识别中，停止后可编辑'
                    : '用键盘作答，支持 Markdown；输入后会自动保存'
              }
              spellCheck={false}
            />
          )}

          <div className="answer-foot">
            <span className="hint">
              {readOnly
                ? activeItem.answer_mode === 'skipped'
                  ? '本题已跳过'
                  : '已结束，只读回看'
                : voiceStatus === 'listening'
                  ? '语音识别中…'
                  : voiceStatus === 'finishing'
                    ? '识别收尾中…'
                    : saveState === 'saving'
                      ? '保存中…'
                      : saveState === 'saved'
                        ? '已自动保存'
                        : '输入后 800ms 自动保存'}
            </span>
            <span className="hint">
              {readOnly ? `${answerText.length} 字` : `${answerText.length} 字 · Ctrl+S 保存 · Alt+←/→ 切题 · Alt+P 暂停`}
            </span>
          </div>
        </section>
      </div>
    </main>
  )
}
