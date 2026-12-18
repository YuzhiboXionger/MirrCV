import { useEffect, useRef, useState } from 'react'
import { NavLink } from 'react-router-dom'

const TYPE_OPTIONS = [
  { value: 'technical', label: '技术题' },
  { value: 'behavioral', label: '行为题' },
  { value: 'general', label: '通用题' }
]

const TYPE_LABELS = { technical: '技术', behavioral: '行为', general: '通用' }
const DIFFICULTY_LABELS = { 1: '简单', 2: '中等', 3: '困难' }

export default function Generate() {
  const [settings, setSettings] = useState(null)
  const [resumes, setResumes] = useState([])
  const [resumeId, setResumeId] = useState('')
  const [mode, setMode] = useState('position')
  const [jd, setJd] = useState({ text: '', fileName: '', truncated: false })
  const [form, setForm] = useState({
    position: '',
    stack: '',
    types: ['technical'],
    count: 5,
    difficulty: 0
  })
  const [running, setRunning] = useState(false)
  const [streamText, setStreamText] = useState('')
  const [result, setResult] = useState(null)
  const [drafts, setDrafts] = useState([])
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const requestRef = useRef('')
  const modeRef = useRef('position')
  const streamRef = useRef(null)

  useEffect(() => {
    if (!window.api) return
    window.api.settings.load().then((res) => {
      if (res.ok) setSettings(res.data.settings)
    })
    window.api.resumes.list().then((res) => {
      if (res.ok) setResumes(res.data)
    })
    refreshDrafts()

    const unsubscribe = window.api.ai.onEvent((payload) => {
      if (!payload || payload.requestId !== requestRef.current) return

      if (payload.type === 'delta') {
        setStreamText((prev) => prev + payload.text)
        return
      }
      requestRef.current = ''
      setRunning(false)

      if (payload.type === 'done') {
        setResult(payload)
        setNotice(
          `已入库 ${payload.questions.length} 道草稿` +
            (payload.dropped?.length ? `，${payload.dropped.length} 道未通过校验` : '')
        )
        refreshDrafts()
        return
      }
      if (payload.type === 'cancelled') {
        setNotice('已取消本次生成，已收到的内容不会入库')
        return
      }
      setError(payload.message || '生成失败')
    })

    return unsubscribe
  }, [])

  useEffect(() => {
    if (streamRef.current) streamRef.current.scrollTop = streamRef.current.scrollHeight
  }, [streamText])

  async function refreshDrafts() {
    const res = await window.api.questions.list({ source: 'ai', status: 'draft', limit: 30 })
    if (res.ok) setDrafts(res.data.items)
  }

  function selectResume(value) {
    setResumeId(value)
    if (!value) return
    const resume = resumes.find((item) => String(item.id) === String(value))
    if (!resume) return
    const basic = resume.profile?.basic || {}
    const skills = resume.profile?.skills || {}
    const skillText = [...(skills.languages || []), ...(skills.frameworks || []), ...(skills.tools || [])]
      .filter(Boolean)
      .join('、')
    setForm((prev) => ({
      ...prev,
      position: basic.targetRole || prev.position,
      stack: skillText || prev.stack
    }))
  }

  function toggleType(value) {
    setForm((prev) => {
      const types = prev.types.includes(value)
        ? prev.types.filter((type) => type !== value)
        : [...prev.types, value]
      return { ...prev, types }
    })
  }

  async function start() {
    if (mode === 'position' && !form.position.trim()) {
      setError('请先填写目标岗位')
      return
    }
    if (mode === 'jd' && jd.text.trim().length < 20) {
      setError('请粘贴至少 20 个字的 JD 文本')
      return
    }
    if (form.types.length === 0) {
      setError('至少选择一种题型')
      return
    }

    setError('')
    setNotice('')
    setResult(null)
    setStreamText('')

    const requestId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
    requestRef.current = requestId
    modeRef.current = mode
    setRunning(true)

    const common = {
      requestId,
      provider: settings?.defaultProvider,
      types: form.types,
      count: Number(form.count),
      difficulty: form.difficulty || undefined
    }

    const res =
      mode === 'jd'
        ? await window.api.ai.generateFromJd({
            ...common,
            jdText: jd.text.trim(),
            position: form.position.trim()
          })
        : await window.api.ai.generate({
            ...common,
            position: form.position.trim(),
            stack: form.stack.trim(),
            resumeId: resumeId ? Number(resumeId) : undefined
          })

    if (!res.ok && requestRef.current === requestId) {
      requestRef.current = ''
      setRunning(false)
      setError(res.message)
    }
  }

  async function cancel() {
    if (!requestRef.current) return
    if (modeRef.current === 'jd') {
      await window.api.ai.cancelJd(requestRef.current)
      return
    }
    await window.api.ai.cancel(requestRef.current)
  }

  async function importJdFile() {
    setError('')
    const res = await window.api.ai.pickJdFile()
    if (!res.ok) {
      setError(res.message)
      return
    }
    if (!res.data) return
    setJd({ text: res.data.text, fileName: res.data.fileName, truncated: res.data.truncated })
    setNotice(
      res.data.truncated
        ? `已读取 ${res.data.fileName}（内容较长，已截取前 20000 字）`
        : `已读取 ${res.data.fileName}`
    )
  }

  async function removeQuestion(id) {
    const res = await window.api.questions.remove(id)
    if (!res.ok) {
      setError(res.message)
      return
    }
    setResult((prev) =>
      prev ? { ...prev, questions: prev.questions.filter((question) => question.id !== id) } : prev
    )
    refreshDrafts()
  }

  async function toggleStatus(question) {
    const next = question.status === 'draft' ? 'active' : 'draft'
    const res = await window.api.questions.setStatus(question.id, next)
    if (!res.ok) {
      setError(res.message)
      return
    }
    const updated = res.data
    const patch = (list) => list.map((item) => (item.id === updated.id ? updated : item))
    setResult((prev) => (prev ? { ...prev, questions: patch(prev.questions) } : prev))
    refreshDrafts()
  }

  const aiEnabled = settings?.aiEnabled === 'true'

  return (
    <main className="page">
      <header className="header">
        <h1>AI 出题</h1>
        <p className="subtitle">
          输入岗位与方向，由模型流式生成题目，校验通过后以草稿入库；默认使用
          {settings ? ` ${settings.defaultProvider === 'doubao' ? '豆包（方舟）' : 'DeepSeek'}` : '默认 Provider'}。
        </p>
      </header>

      {settings && !aiEnabled && (
        <p className="error">
          AI 总开关已关闭，无法发起请求。请到 <NavLink to="/settings">设置</NavLink> 中开启。
        </p>
      )}

      <section className="card">
        <h2>生成参数</h2>

        <div className="actions">
          <button
            className={mode === 'position' ? 'btn primary' : 'btn'}
            onClick={() => setMode('position')}
            disabled={running}
          >
            按岗位出题
          </button>
          <button
            className={mode === 'jd' ? 'btn primary' : 'btn'}
            onClick={() => setMode('jd')}
            disabled={running}
          >
            按 JD 出题
          </button>
        </div>

        {mode === 'jd' ? (
          <>
            <label className="field">
              <span>岗位描述（JD）</span>
              <textarea
                rows={8}
                value={jd.text}
                onChange={(e) => setJd((prev) => ({ ...prev, text: e.target.value, fileName: '' }))}
                placeholder="粘贴完整的岗位描述，AI 会先提炼考察点，再据此出题"
              />
            </label>

            <div className="actions">
              <button className="btn" onClick={importJdFile} disabled={running}>
                从文件导入（txt / md）
              </button>
              {jd.fileName && <span className="tag">{jd.fileName}</span>}
              <span className="hint">也可以直接粘贴，内容只在点击生成时发送给 AI。</span>
            </div>

            <label className="field">
              <span>目标岗位（可选，用于标题）</span>
              <input
                value={form.position}
                onChange={(e) => setForm((prev) => ({ ...prev, position: e.target.value }))}
                placeholder="例如：Java 后端开发"
                spellCheck={false}
              />
            </label>
          </>
        ) : (
          <>
            {resumes.length > 0 && (
              <label className="field">
                <span>关联简历（可选，带入目标岗位与技能作为出题背景）</span>
                <select
                  value={resumeId}
                  onChange={(e) => selectResume(e.target.value)}
                  disabled={running}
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
            <div className="field-row">
            <label className="field">
              <span>目标岗位</span>
              <input
                value={form.position}
                onChange={(e) => setForm((prev) => ({ ...prev, position: e.target.value }))}
                placeholder="例如：Java 后端开发 / 前端工程师"
                spellCheck={false}
              />
            </label>
            <label className="field">
              <span>技术栈 / 业务方向（可选）</span>
              <input
                value={form.stack}
                onChange={(e) => setForm((prev) => ({ ...prev, stack: e.target.value }))}
                placeholder="例如：Spring Boot、MySQL、分布式"
                spellCheck={false}
              />
            </label>
            </div>
          </>
        )}

        <label className="field">
          <span>题型</span>
          <div className="chip-row">
            {TYPE_OPTIONS.map((option) => (
              <label
                key={option.value}
                className={form.types.includes(option.value) ? 'chip active' : 'chip'}
              >
                <input
                  type="checkbox"
                  checked={form.types.includes(option.value)}
                  onChange={() => toggleType(option.value)}
                />
                {option.label}
              </label>
            ))}
          </div>
        </label>

        <div className="field-row">
          <label className="field">
            <span>数量</span>
            <select
              value={form.count}
              onChange={(e) => setForm((prev) => ({ ...prev, count: Number(e.target.value) }))}
            >
              {[3, 5, 8, 10, 15].map((count) => (
                <option key={count} value={count}>
                  {count} 道
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>难度</span>
            <select
              value={form.difficulty}
              onChange={(e) => setForm((prev) => ({ ...prev, difficulty: Number(e.target.value) }))}
            >
              <option value={0}>自动分布</option>
              <option value={1}>简单</option>
              <option value={2}>中等</option>
              <option value={3}>困难</option>
            </select>
          </label>
        </div>

        <div className="actions">
          <button className="btn primary" onClick={start} disabled={running || !aiEnabled}>
            {running ? '生成中…' : '开始生成'}
          </button>
          {running && (
            <button className="btn" onClick={cancel}>
              取消
            </button>
          )}
        </div>

        {error && <p className="feedback bad">{error}</p>}
        {notice && <p className="feedback ok">{notice}</p>}
      </section>

      {(running || streamText) && (
        <section className="card">
          <h2>模型输出</h2>
          <pre className="stream" ref={streamRef}>
            {streamText || '等待模型返回…'}
          </pre>
          <p className="hint">原始输出仅用于观察生成过程，入库的是解析并通过校验的题目。</p>
        </section>
      )}

      {result && (
        <section className="card">
          <div className="card-head">
            <h2>本次生成</h2>
            <span className="tag">
              入库 {result.questions.length} 道
              {result.usage?.total_tokens ? ` · ${result.usage.total_tokens} tokens` : ''}
            </span>
          </div>

          {result.questions.length === 0 && <p className="hint">没有题目通过校验。</p>}

          <ul className="q-list">
            {result.questions.map((question) => (
              <li key={question.id} className="q-item">
                <div className="q-head">
                  <span className="q-title">{question.title}</span>
                  <span className="tags">
                    <span className="tag">{TYPE_LABELS[question.type] || question.type}</span>
                    <span className="tag">{DIFFICULTY_LABELS[question.difficulty] || question.difficulty}</span>
                    {question.status === 'draft' && <span className="tag accent">待编辑</span>}
                  </span>
                </div>
                <p className="q-body">{question.content}</p>
                <div className="actions">
                  <button className="btn ghost" onClick={() => toggleStatus(question)}>
                    {question.status === 'draft' ? '取消待编辑' : '标记待编辑'}
                  </button>
                  <button className="btn ghost" onClick={() => removeQuestion(question.id)}>
                    删除
                  </button>
                </div>
              </li>
            ))}
          </ul>

          {result.dropped?.length > 0 && (
            <div className="dropped">
              <p className="hint">以下题目未通过结构校验，未入库：</p>
              <ul>
                {result.dropped.map((item) => (
                  <li key={item.index}>
                    #{item.index + 1} {item.title || '（无标题）'} — {item.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      <section className="card">
        <div className="card-head">
          <h2>待编辑草稿</h2>
          <span className="tag">{drafts.length} 道</span>
        </div>
        {drafts.length === 0 ? (
          <p className="hint">还没有 AI 生成的草稿。</p>
        ) : (
          <ul className="q-list">
            {drafts.map((question) => (
              <li key={question.id} className="q-item">
                <div className="q-head">
                  <span className="q-title">{question.title}</span>
                  <span className="tags">
                    {question.tags.slice(0, 3).map((tag) => (
                      <span key={tag} className="tag">
                        {tag}
                      </span>
                    ))}
                  </span>
                </div>
                <div className="actions">
                  <button className="btn ghost" onClick={() => toggleStatus(question)}>
                    取消待编辑
                  </button>
                  <button className="btn ghost" onClick={() => removeQuestion(question.id)}>
                    删除
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  )
}
