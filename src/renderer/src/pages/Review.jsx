import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { formatDateTime, formatDuration } from '../lib/format'
import { renderMarkdown } from '../lib/markdown'

const TYPE_LABELS = { technical: '技术', behavioral: '行为', general: '通用' }
const DIFFICULTY_LABELS = { 1: '简单', 2: '中等', 3: '困难' }
const PROVIDERS = [
  { value: 'deepseek', label: 'DeepSeek' },
  { value: 'doubao', label: '豆包（方舟）' }
]

function parseDetail(value) {
  if (!value) return null
  try {
    return JSON.parse(value)
  } catch {
    return null
  }
}

export default function Review() {
  const { id } = useParams()
  const navigate = useNavigate()

  const [session, setSession] = useState(null)
  const [settings, setSettings] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const [selfForms, setSelfForms] = useState({})
  const [selfBusy, setSelfBusy] = useState({})
  const [providers, setProviders] = useState({})
  const [aiBusy, setAiBusy] = useState({})
  const [aiErrors, setAiErrors] = useState({})

  const [summaryProvider, setSummaryProvider] = useState('deepseek')
  const [summaryBusy, setSummaryBusy] = useState(false)
  const [summaryError, setSummaryError] = useState('')

  const [deleteConfirm, setDeleteConfirm] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [exporting, setExporting] = useState('')

  useEffect(() => {
    let alive = true

    async function load() {
      setLoading(true)
      const [sessionRes, settingsRes] = await Promise.all([
        window.api.sessions.get(Number(id)),
        window.api.settings.load()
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
      const defaultProvider = settingsRes.ok ? settingsRes.data.settings.defaultProvider : 'deepseek'
      const forms = {}
      const provs = {}
      data.items.forEach((item) => {
        forms[item.id] = {
          score: item.self_score == null ? '' : String(item.self_score),
          note: item.self_note || ''
        }
        provs[item.id] = defaultProvider
      })

      setSession(data)
      setSelfForms(forms)
      setProviders(provs)
      setSummaryProvider(defaultProvider)
      if (settingsRes.ok) setSettings(settingsRes.data)
    }

    load()
    return () => {
      alive = false
    }
  }, [id])

  function updateSelf(itemId, patch) {
    setSelfForms((prev) => ({ ...prev, [itemId]: { ...prev[itemId], ...patch } }))
  }

  async function saveSelf(item) {
    const form = selfForms[item.id] || { score: '', note: '' }
    let selfScore = null

    if (String(form.score).trim() !== '') {
      const value = Number(form.score)
      if (!Number.isInteger(value) || value < 0 || value > 100) {
        setError('自评分需为 0-100 的整数')
        return
      }
      selfScore = value
    }

    setError('')
    setSelfBusy((prev) => ({ ...prev, [item.id]: true }))
    const res = await window.api.review.saveSelf({
      itemId: item.id,
      selfScore,
      selfNote: form.note
    })
    setSelfBusy((prev) => ({ ...prev, [item.id]: false }))

    if (!res.ok) {
      setError(res.message)
      return
    }

    setSession((prev) => ({
      ...prev,
      total_score: res.data.totalScore,
      items: prev.items.map((row) => (row.id === item.id ? res.data.item : row))
    }))
    setNotice('自评已保存，场次总分已更新')
  }

  async function scoreItem(item) {
    const provider = providers[item.id] || 'deepseek'
    setAiErrors((prev) => ({ ...prev, [item.id]: '' }))
    setAiBusy((prev) => ({ ...prev, [item.id]: true }))

    const res = await window.api.review.scoreItem({ itemId: item.id, provider })
    setAiBusy((prev) => ({ ...prev, [item.id]: false }))

    if (!res.ok) {
      setAiErrors((prev) => ({ ...prev, [item.id]: res.message }))
      return
    }

    setSession((prev) => ({
      ...prev,
      items: prev.items.map((row) => (row.id === item.id ? res.data : row))
    }))
    setNotice('AI 评分已更新')
  }

  async function generateSummary() {
    setSummaryBusy(true)
    setSummaryError('')
    const res = await window.api.review.summarize({ sessionId: session.id, provider: summaryProvider })
    setSummaryBusy(false)

    if (!res.ok) {
      setSummaryError(res.message)
      return
    }
    setSession(res.data)
    setNotice('整场总结已生成')
  }

  async function removeSession() {
    setDeleting(true)
    const res = await window.api.sessions.remove(session.id)
    setDeleting(false)

    if (!res.ok) {
      setError(res.message)
      return
    }
    navigate('/interview')
  }

  async function exportReport(format) {
    setExporting(format)
    setError('')
    const res = await window.api.review.exportReport({ sessionId: session.id, format })
    setExporting('')
    if (!res.ok) {
      setError(res.message)
      return
    }
    if (res.data) {
      setNotice(`已导出${format === 'pdf' ? ' PDF' : ' Markdown'}：${res.data.filePath}`)
    }
  }

  if (loading) {
    return (
      <main className="page wide">
        <p className="hint">正在加载复盘数据…</p>
      </main>
    )
  }

  if (!session) {
    return (
      <main className="page wide">
        <p className="error">{error || '面试不存在'}</p>
        <Link className="btn" to="/interview">
          返回面试列表
        </Link>
      </main>
    )
  }

  if (session.status !== 'finished') {
    return (
      <main className="page wide">
        <header className="header">
          <h1>复盘</h1>
          <p className="subtitle">{session.title}</p>
        </header>
        <section className="card">
          <h2>本场尚未结束</h2>
          <p className="hint">完成面试后即可查看复盘、自评与 AI 评分。</p>
          <div className="actions">
            <Link className="btn primary" to={`/interview/${session.id}`}>
              继续作答
            </Link>
            <Link className="btn ghost" to="/interview">
              返回面试列表
            </Link>
          </div>
        </section>
      </main>
    )
  }

  const aiEnabled = settings?.settings?.aiEnabled === 'true'
  const secrets = settings?.secrets || {}
  const providerReady = (provider) => Boolean(secrets[provider]?.configured)
  const answeredCount = session.items.filter((item) => item.answer_text?.trim()).length
  const skippedCount = session.items.filter((item) => item.answer_mode === 'skipped').length
  const totalDuration = session.items.reduce((sum, item) => sum + (Number(item.duration_sec) || 0), 0)

  return (
    <main className="page wide">
      <header className="header">
        <h1>复盘</h1>
        <p className="subtitle">{session.title}</p>
      </header>

      {error && <p className="error">{error}</p>}
      {notice && <p className="feedback ok">{notice}</p>}

      <section className="card review-hero">
        <div className="review-score">
          <span className="score-big">{session.total_score == null ? '—' : session.total_score}</span>
          <span className="hint">场次总分（自评分平均，未评分题目不计入）</span>
        </div>

        <div className="review-meta">
          <span className="tag">{session.items.length} 题</span>
          <span className="tag">已答 {answeredCount}</span>
          {skippedCount > 0 && <span className="tag">跳过 {skippedCount}</span>}
          <span className="tag">总耗时 {formatDuration(totalDuration)}</span>
          <span className="tag">结束于 {formatDateTime(session.finished_at)}</span>
        </div>

        <div className="actions">
          <Link className="btn primary" to={`/interview/${session.id}`}>
            只读回看
          </Link>
          <button className="btn" onClick={() => exportReport('markdown')} disabled={Boolean(exporting)}>
            {exporting === 'markdown' ? '导出中…' : '导出 Markdown'}
          </button>
          <button className="btn" onClick={() => exportReport('pdf')} disabled={Boolean(exporting)}>
            {exporting === 'pdf' ? '导出中…' : '导出 PDF'}
          </button>
          <Link className="btn ghost" to="/interview">
            返回历史
          </Link>
          {deleteConfirm ? (
            <>
              <button className="btn primary" onClick={removeSession} disabled={deleting}>
                {deleting ? '删除中…' : '确认删除'}
              </button>
              <button className="btn ghost" onClick={() => setDeleteConfirm(false)} disabled={deleting}>
                取消
              </button>
            </>
          ) : (
            <button className="btn ghost" onClick={() => setDeleteConfirm(true)}>
              删除本场
            </button>
          )}
        </div>
        <p className="hint">删除会连带清除本场全部作答记录，题库题目不受影响。</p>
      </section>

      <section className="card">
        <div className="card-head">
          <h2>整场总结</h2>
          <div className="inline-actions">
            <select
              className="mini-select"
              value={summaryProvider}
              onChange={(e) => setSummaryProvider(e.target.value)}
            >
              {PROVIDERS.map((provider) => (
                <option key={provider.value} value={provider.value}>
                  {provider.label}
                </option>
              ))}
            </select>
            <button
              className="btn"
              onClick={generateSummary}
              disabled={summaryBusy || !aiEnabled || !providerReady(summaryProvider) || answeredCount === 0}
            >
              {summaryBusy ? '生成中…' : session.summary ? '重新生成' : '生成总结'}
            </button>
          </div>
        </div>

        {!aiEnabled && <p className="hint">AI 总开关已关闭，整场总结不可用；自评与笔记不受影响。</p>}
        {aiEnabled && !providerReady(summaryProvider) && (
          <p className="hint">该 Provider 尚未配置 API Key，请到设置页填写。</p>
        )}
        {aiEnabled && answeredCount === 0 && <p className="hint">本场没有作答内容，无法生成整场总结。</p>}
        {summaryError && <p className="feedback bad">{summaryError}</p>}

        {session.summary ? (
          <div
            className="markdown summary-text"
            dangerouslySetInnerHTML={{ __html: renderMarkdown(session.summary) }}
          />
        ) : (
          <p className="hint">生成后会汇总本场的整体表现、主要问题与下一步建议。</p>
        )}
      </section>

      {session.items.map((item, index) => {
        const ai = parseDetail(item.ai_detail)
        const form = selfForms[item.id] || { score: '', note: '' }
        const provider = providers[item.id] || 'deepseek'
        const hasAnswer = Boolean(item.answer_text?.trim()) && item.answer_mode !== 'skipped'

        return (
          <article key={item.id} className="card review-item">
            <div className="q-head">
              <div className="q-title-wrap">
                <span className="q-title">
                  第 {index + 1} 题 · {item.question?.title}
                </span>
                <span className="tags">
                  <span className="tag">{TYPE_LABELS[item.question?.type] || '题目'}</span>
                  <span className="tag">{DIFFICULTY_LABELS[item.question?.difficulty] || '中等'}</span>
                  <span className="tag">耗时 {formatDuration(item.duration_sec)}</span>
                  {item.answer_mode === 'skipped' && <span className="tag">跳过</span>}
                  {item.self_score != null && <span className="tag accent">自评 {item.self_score}</span>}
                  {item.ai_score != null && <span className="tag accent">AI {item.ai_score}</span>}
                </span>
              </div>
            </div>

            <p className="q-body question-content">{item.question?.content}</p>

            <div className="review-columns">
              <div className="review-box">
                <h3>我的回答</h3>
                <p>{item.answer_text?.trim() || '（未作答）'}</p>
              </div>
              <div className="review-box">
                <h3>参考答案</h3>
                <p>{item.question?.reference_answer || '（无）'}</p>
              </div>
            </div>

            <div className="review-box self-review">
              <div className="card-head">
                <h3>自评</h3>
                <div className="inline-actions">
                  <input
                    className="score-input"
                    type="number"
                    min="0"
                    max="100"
                    step="1"
                    value={form.score}
                    onChange={(e) => updateSelf(item.id, { score: e.target.value })}
                    placeholder="0-100"
                  />
                  <span className="hint">分</span>
                  <button className="btn" onClick={() => saveSelf(item)} disabled={selfBusy[item.id]}>
                    {selfBusy[item.id] ? '保存中…' : '保存自评'}
                  </button>
                </div>
              </div>
              <textarea
                rows={3}
                className="note-input"
                value={form.note}
                onChange={(e) => updateSelf(item.id, { note: e.target.value })}
                placeholder="记录这题的思路、卡点或待改进之处"
              />
              {item.self_score != null && <p className="hint">当前已保存：{item.self_score} 分</p>}
            </div>

            <div className="ai-review">
              <div className="card-head">
                <h3>
                  AI 评分
                  {item.ai_model && <span className="tag">{item.ai_model}</span>}
                </h3>
                <div className="inline-actions">
                  <select
                    className="mini-select"
                    value={provider}
                    onChange={(e) => setProviders((prev) => ({ ...prev, [item.id]: e.target.value }))}
                  >
                    {PROVIDERS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                  <button
                    className="btn primary"
                    onClick={() => scoreItem(item)}
                    disabled={aiBusy[item.id] || !aiEnabled || !providerReady(provider) || !hasAnswer}
                  >
                    {aiBusy[item.id] ? '评分中…' : item.ai_score != null ? '换模型重评' : 'AI 评分'}
                  </button>
                </div>
              </div>

              {!aiEnabled && <p className="hint">AI 总开关已关闭，评分不可用；自评与笔记不受影响。</p>}
              {aiEnabled && !providerReady(provider) && (
                <p className="hint">该 Provider 尚未配置 API Key，请到设置页填写。</p>
              )}
              {!hasAnswer && <p className="hint">本题未作答，无法 AI 评分。</p>}
              {aiErrors[item.id] && <p className="feedback bad">{aiErrors[item.id]}</p>}

              {ai ? (
                <div className="ai-result">
                  <div className="ai-score-line">
                    <span className="ai-score">{ai.score}</span>
                    <span className="hint">/ 100 · {ai.verdict || '无结论'}</span>
                  </div>

                  {ai.dimensions.map((dimension) => (
                    <div key={dimension.name} className="dimension-row">
                      <span className="dimension-name">{dimension.name}</span>
                      <div className="dimension-bar">
                        <span style={{ width: `${Math.min(100, (dimension.score / 25) * 100)}%` }} />
                      </div>
                      <span className="dimension-score">{dimension.score} / 25</span>
                      {dimension.comment && <span className="dimension-comment">{dimension.comment}</span>}
                    </div>
                  ))}

                  <div className="ai-lists">
                    <div>
                      <h4>优点</h4>
                      <ul>
                        {ai.strengths?.length ? (
                          ai.strengths.map((text, i) => <li key={i}>{text}</li>)
                        ) : (
                          <li>无</li>
                        )}
                      </ul>
                    </div>
                    <div>
                      <h4>差距</h4>
                      <ul>
                        {ai.gaps?.length ? ai.gaps.map((text, i) => <li key={i}>{text}</li>) : <li>无</li>}
                      </ul>
                    </div>
                    <div>
                      <h4>改进建议</h4>
                      <ul>
                        {ai.improvements?.length ? (
                          ai.improvements.map((text, i) => <li key={i}>{text}</li>)
                        ) : (
                          <li>无</li>
                        )}
                      </ul>
                    </div>
                  </div>
                </div>
              ) : (
                <p className="hint">尚未评分。AI 会按准确性、完整性、结构性、表达力四个维度各 25 分打分。</p>
              )}
            </div>
          </article>
        )
      })}
    </main>
  )
}
