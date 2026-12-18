import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { formatDateTime, formatDuration } from '../lib/format'

const TYPE_LABELS = { technical: '技术题', behavioral: '行为题', general: '通用题' }
const DIFFICULTY_LABELS = { 1: '简单', 2: '中等', 3: '困难' }

const MODES = [
  { value: 'random', label: '随机抽题', desc: '从正式题目中随机抽取' },
  { value: 'tag', label: '按标签', desc: '围绕一个标签抽题' },
  { value: 'manual', label: '手动选题', desc: '自己挑选题目与顺序' },
  { value: 'ai', label: 'AI 整场题单', desc: '按岗位现场生成整套题' }
]

const EMPTY_FORM = {
  mode: 'random',
  title: '',
  timerEnabled: true,
  count: 5,
  type: '',
  difficulty: 0,
  tag: '',
  questionIds: [],
  position: '',
  stack: '',
  types: ['technical'],
  aiDifficulty: 0,
  resumeId: ''
}

export default function Interview() {
  const navigate = useNavigate()
  const [settings, setSettings] = useState(null)
  const [resumes, setResumes] = useState([])
  const [tags, setTags] = useState([])
  const [bank, setBank] = useState({ items: [], total: 0 })
  const [keyword, setKeyword] = useState('')
  const [form, setForm] = useState(EMPTY_FORM)
  const [current, setCurrent] = useState(null)
  const [history, setHistory] = useState({ items: [], total: 0 })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    if (!window.api) return
    window.api.settings.load().then((res) => {
      if (res.ok) setSettings(res.data.settings)
    })
    window.api.questions.tags().then((res) => {
      if (res.ok) setTags(res.data)
    })
    window.api.resumes.list().then((res) => {
      if (res.ok) setResumes(res.data)
    })
    refreshCurrent()
    refreshHistory()
  }, [])

  useEffect(() => {
    if (form.mode !== 'manual') return
    const timer = setTimeout(() => loadBank(keyword.trim()), 300)
    return () => clearTimeout(timer)
  }, [form.mode, keyword])

  async function refreshCurrent() {
    const res = await window.api.sessions.current()
    if (res.ok) setCurrent(res.data)
  }

  async function refreshHistory() {
    const res = await window.api.sessions.list({ limit: 20 })
    if (res.ok) setHistory(res.data)
  }

  async function loadBank(search) {
    const res = await window.api.questions.list({
      status: 'active',
      limit: 100,
      keyword: search || undefined
    })
    if (res.ok) setBank(res.data)
  }

  function updateForm(patch) {
    setForm((prev) => ({ ...prev, ...patch }))
  }

  function selectResume(value) {
    if (!value) {
      updateForm({ resumeId: '' })
      return
    }
    const resume = resumes.find((item) => String(item.id) === String(value))
    if (!resume) {
      updateForm({ resumeId: '' })
      return
    }
    const basic = resume.profile?.basic || {}
    const skills = resume.profile?.skills || {}
    const skillText = [...(skills.languages || []), ...(skills.frameworks || []), ...(skills.tools || [])]
      .filter(Boolean)
      .join('、')
    setForm((prev) => ({
      ...prev,
      resumeId: value,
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

  function toggleQuestion(id) {
    setForm((prev) => {
      const selected = prev.questionIds.includes(id)
        ? prev.questionIds.filter((item) => item !== id)
        : [...prev.questionIds, id]
      return { ...prev, questionIds: selected }
    })
  }

  async function start() {
    setError('')
    setNotice('')

    if (form.mode === 'manual' && form.questionIds.length === 0) {
      setError('请至少选择一道题')
      return
    }
    if (form.mode === 'tag' && !form.tag) {
      setError('请选择一个标签')
      return
    }
    if (form.mode === 'ai') {
      if (!form.position.trim()) {
        setError('请填写目标岗位')
        return
      }
      if (form.types.length === 0) {
        setError('至少选择一种题型')
        return
      }
    }

    const payload = {
      mode: form.mode,
      title: form.title.trim(),
      timerEnabled: form.timerEnabled,
      count: Number(form.count)
    }

    if (form.mode === 'random') {
      if (form.type) payload.type = form.type
      if (form.difficulty) payload.difficulty = form.difficulty
    }
    if (form.mode === 'tag') payload.tag = form.tag
    if (form.mode === 'manual') payload.questionIds = form.questionIds
    if (form.mode === 'ai') {
      payload.provider = settings?.defaultProvider
      payload.position = form.position.trim()
      payload.stack = form.stack.trim()
      payload.types = form.types
      if (form.resumeId) payload.resumeId = Number(form.resumeId)
      if (form.aiDifficulty) payload.difficulty = form.aiDifficulty
    }

    setBusy(true)
    const res = await window.api.sessions.compose(payload)
    setBusy(false)

    if (!res.ok) {
      setError(res.message)
      return
    }
    navigate(`/interview/${res.data.id}`)
  }

  const aiEnabled = settings?.aiEnabled === 'true'
  const currentAnswered = current?.items?.filter((item) => item.answer_text?.trim()).length || 0

  return (
    <main className="page wide">
      <header className="header">
        <h1>模拟面试</h1>
        <p className="subtitle">组卷 → 计时作答 → 断点续答 → 结束；AI 追问只在本次会话中保留</p>
      </header>

      {current && (
        <section className="card resume-card">
          <div className="card-head">
            <h2>继续上次面试</h2>
            <span className="tag accent">进行中</span>
          </div>
          <p className="q-title">{current.title}</p>
          <p className="hint">
            已答 {currentAnswered} / {current.items?.length || 0} 题 · 开始于 {formatDateTime(current.started_at)}
          </p>
          <div className="actions">
            <Link className="btn primary" to={`/interview/${current.id}`}>
              继续作答
            </Link>
          </div>
        </section>
      )}

      {error && <p className="error">{error}</p>}
      {notice && <p className="feedback ok">{notice}</p>}

      <section className="card">
        <div className="card-head">
          <h2>组卷</h2>
          <span className="tag">
            计时{form.timerEnabled ? '开启' : '关闭'} · {form.mode === 'manual' ? `${form.questionIds.length} 题` : `${form.count} 题`}
          </span>
        </div>

        <label className="switch-row">
          <input
            type="checkbox"
            checked={form.timerEnabled}
            onChange={(e) => updateForm({ timerEnabled: e.target.checked })}
          />
          <span>
            <strong>启用计时</strong>
            <em>关闭后仍会记录每题耗时，只是不在作答界面显示走时</em>
          </span>
        </label>

        <div className="chip-row mode-row">
          {MODES.map((mode) => (
            <button
              key={mode.value}
              className={form.mode === mode.value ? 'chip active' : 'chip'}
              onClick={() => updateForm({ mode: mode.value })}
              disabled={mode.value === 'ai' && !aiEnabled}
              title={mode.value === 'ai' && !aiEnabled ? 'AI 总开关已关闭' : mode.desc}
            >
              {mode.label}
            </button>
          ))}
        </div>
        {form.mode === 'ai' && !aiEnabled && (
          <p className="hint">
            AI 总开关已关闭，无法使用 AI 整场题单。可到 <Link to="/settings">设置</Link> 中开启。
          </p>
        )}

        <label className="field">
          <span>本场标题（可选）</span>
          <input
            value={form.title}
            onChange={(e) => updateForm({ title: e.target.value })}
            placeholder="留空自动按岗位与时间生成"
            spellCheck={false}
          />
        </label>

        {form.mode === 'random' && (
          <div className="field-row">
            <label className="field">
              <span>题型</span>
              <select value={form.type} onChange={(e) => updateForm({ type: e.target.value })}>
                <option value="">全部</option>
                {Object.entries(TYPE_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>难度</span>
              <select
                value={form.difficulty}
                onChange={(e) => updateForm({ difficulty: Number(e.target.value) })}
              >
                <option value={0}>全部</option>
                {Object.entries(DIFFICULTY_LABELS).map(([value, label]) => (
                  <option key={value} value={Number(value)}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>题量</span>
              <select value={form.count} onChange={(e) => updateForm({ count: Number(e.target.value) })}>
                {[3, 5, 8, 10, 15].map((count) => (
                  <option key={count} value={count}>
                    {count} 道
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}

        {form.mode === 'tag' && (
          <div className="field-row">
            <label className="field">
              <span>标签</span>
              <select value={form.tag} onChange={(e) => updateForm({ tag: e.target.value })}>
                <option value="">请选择标签</option>
                {tags.map((item) => (
                  <option key={item.tag} value={item.tag}>
                    {item.tag}（{item.count}）
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>题量</span>
              <select value={form.count} onChange={(e) => updateForm({ count: Number(e.target.value) })}>
                {[3, 5, 8, 10].map((count) => (
                  <option key={count} value={count}>
                    {count} 道
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}

        {form.mode === 'manual' && (
          <div className="manual-picker">
            <label className="field">
              <span>搜索题目</span>
              <input
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="标题或题干关键词"
                spellCheck={false}
              />
            </label>
            <p className="hint">
              已选 {form.questionIds.length} 道 · 共 {bank.total} 道正式题目
            </p>
            <ul className="pick-list">
              {bank.items.map((question) => {
                const checked = form.questionIds.includes(question.id)
                return (
                  <li key={question.id} className={checked ? 'pick-item checked' : 'pick-item'}>
                    <label>
                      <input type="checkbox" checked={checked} onChange={() => toggleQuestion(question.id)} />
                      <span className="pick-text">
                        <strong>{question.title}</strong>
                        <em>
                          {TYPE_LABELS[question.type]} · {DIFFICULTY_LABELS[question.difficulty]}
                          {question.tags.length ? ` · ${question.tags.join(' / ')}` : ''}
                        </em>
                      </span>
                    </label>
                  </li>
                )
              })}
            </ul>
            {bank.items.length === 0 && <p className="hint">没有匹配的正式题目。</p>}
          </div>
        )}

        {form.mode === 'ai' && (
          <>
            {resumes.length > 0 && (
              <label className="field">
                <span>关联简历（可选，带入岗位与技能作为出题背景）</span>
                <select value={form.resumeId} onChange={(e) => selectResume(e.target.value)}>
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
                  onChange={(e) => updateForm({ position: e.target.value })}
                  placeholder="例如：Java 后端开发"
                  spellCheck={false}
                />
              </label>
              <label className="field">
                <span>技术栈 / 方向（可选）</span>
                <input
                  value={form.stack}
                  onChange={(e) => updateForm({ stack: e.target.value })}
                  placeholder="例如：Spring Boot、MySQL"
                  spellCheck={false}
                />
              </label>
            </div>

            <label className="field">
              <span>题型</span>
              <div className="chip-row">
                {Object.entries(TYPE_LABELS).map(([value, label]) => (
                  <label key={value} className={form.types.includes(value) ? 'chip active' : 'chip'}>
                    <input
                      type="checkbox"
                      checked={form.types.includes(value)}
                      onChange={() => toggleType(value)}
                    />
                    {label}
                  </label>
                ))}
              </div>
            </label>

            <div className="field-row">
              <label className="field">
                <span>题量</span>
                <select value={form.count} onChange={(e) => updateForm({ count: Number(e.target.value) })}>
                  {[3, 5, 8, 10].map((count) => (
                    <option key={count} value={count}>
                      {count} 道
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>难度</span>
                <select
                  value={form.aiDifficulty}
                  onChange={(e) => updateForm({ aiDifficulty: Number(e.target.value) })}
                >
                  <option value={0}>自动分布</option>
                  {Object.entries(DIFFICULTY_LABELS).map(([value, label]) => (
                    <option key={value} value={Number(value)}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <p className="hint">
              AI 生成的题单只进入本场面试，不写入题库；请稍候，生成完成会自动进入作答页。
            </p>
          </>
        )}

        <div className="actions">
          <button className="btn primary" onClick={start} disabled={busy || (form.mode === 'ai' && !aiEnabled)}>
            {busy ? (form.mode === 'ai' ? 'AI 正在出题…' : '正在组卷…') : '开始面试'}
          </button>
        </div>
      </section>

      <section className="card">
        <div className="card-head">
          <h2>面试记录</h2>
          <span className="tag">{history.total} 场</span>
        </div>

        {history.items.length === 0 ? (
          <p className="hint">还没有面试记录，先组一场卷吧。</p>
        ) : (
          <ul className="session-list">
            {history.items.map((session) => {
              const finished = session.status === 'finished'
              return (
                <li key={session.id} className="session-item">
                  <div className="session-main">
                    <span className="q-title">{session.title}</span>
                    <span className="tags">
                      <span className={finished ? 'tag' : 'tag accent'}>{finished ? '已结束' : '进行中'}</span>
                      <span className="tag">{session.item_count} 题</span>
                      {session.skipped_count > 0 && <span className="tag">跳过 {session.skipped_count}</span>}
                      <span className="tag">耗时 {formatDuration(session.total_duration)}</span>
                      {finished && session.total_score != null && (
                        <span className="tag accent">总分 {session.total_score}</span>
                      )}
                    </span>
                  </div>
                  <div className="session-side">
                    <span className="hint">{formatDateTime(session.started_at)}</span>
                    <Link className="btn ghost" to={`/interview/${session.id}`}>
                      {finished ? '回看' : '继续'}
                    </Link>
                    {finished && (
                      <Link className="btn primary" to={`/review/${session.id}`}>
                        复盘
                      </Link>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </main>
  )
}
