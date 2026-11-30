import { useEffect, useState } from 'react'
import { NavLink } from 'react-router-dom'

const PAGE_SIZE = 20
const TYPE_LABELS = { technical: '技术', behavioral: '行为', general: '通用' }
const DIFFICULTY_LABELS = { 1: '简单', 2: '中等', 3: '困难' }

const EMPTY_FORM = {
  title: '',
  type: 'technical',
  difficulty: 2,
  tags: '',
  content: '',
  reference_answer: '',
  followups: ''
}

function splitList(value, separator = /[,，]/) {
  return value
    .split(separator)
    .map((item) => item.trim())
    .filter(Boolean)
}

function parseQuality(value) {
  if (!value) return null
  try {
    return JSON.parse(value)
  } catch {
    return null
  }
}

export default function Bank() {
  const [filters, setFilters] = useState({
    type: '',
    difficulty: 0,
    status: '',
    tag: '',
    favorite: false,
    keyword: ''
  })
  const [keywordInput, setKeywordInput] = useState('')
  const [page, setPage] = useState(1)
  const [data, setData] = useState({ items: [], total: 0 })
  const [tags, setTags] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [editing, setEditing] = useState(null)
  const [saving, setSaving] = useState(false)
  const [confirmId, setConfirmId] = useState(null)
  const [busy, setBusy] = useState(false)
  const [importPreview, setImportPreview] = useState(null)
  const [dupGroups, setDupGroups] = useState(null)
  const [dupBusy, setDupBusy] = useState(false)
  const [qualityBusy, setQualityBusy] = useState(false)

  useEffect(() => {
    const timer = setTimeout(() => {
      const keyword = keywordInput.trim()
      setFilters((prev) => (prev.keyword === keyword ? prev : { ...prev, keyword }))
      setPage(1)
    }, 300)
    return () => clearTimeout(timer)
  }, [keywordInput])

  useEffect(() => {
    refresh()
  }, [filters, page])

  useEffect(() => {
    loadTags()
  }, [])

  async function refresh() {
    setLoading(true)
    const query = { limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE }
    if (filters.type) query.type = filters.type
    if (filters.difficulty) query.difficulty = filters.difficulty
    if (filters.status) query.status = filters.status
    if (filters.tag) query.tag = filters.tag
    if (filters.favorite) query.favorite = true
    if (filters.keyword) query.keyword = filters.keyword

    const res = await window.api.questions.list(query)
    setLoading(false)
    if (!res.ok) {
      setError(res.message)
      return
    }
    setData(res.data)
  }

  async function loadTags() {
    const res = await window.api.questions.tags()
    if (res.ok) setTags(res.data)
  }

  function patchFilters(patch) {
    setPage(1)
    setFilters((prev) => ({ ...prev, ...patch }))
  }

  function openCreate() {
    setEditing({ mode: 'create', form: { ...EMPTY_FORM } })
  }

  function openEdit(question) {
    setEditing({
      mode: 'edit',
      id: question.id,
      form: {
        title: question.title,
        type: question.type,
        difficulty: question.difficulty,
        tags: question.tags.join('，'),
        content: question.content,
        reference_answer: question.reference_answer || '',
        followups: (question.followups || []).join('\n')
      }
    })
  }

  function updateForm(patch) {
    setEditing((prev) => (prev ? { ...prev, form: { ...prev.form, ...patch } } : prev))
  }

  async function save() {
    if (!editing) return
    const { form } = editing
    if (!form.title.trim()) {
      setError('标题不能为空')
      return
    }
    if (!form.content.trim()) {
      setError('题干不能为空')
      return
    }

    const payload = {
      title: form.title.trim(),
      type: form.type,
      difficulty: Number(form.difficulty),
      tags: splitList(form.tags),
      content: form.content.trim(),
      reference_answer: form.reference_answer.trim(),
      followups: splitList(form.followups, /\n/)
    }

    setSaving(true)
    const res =
      editing.mode === 'create'
        ? await window.api.questions.create(payload)
        : await window.api.questions.update({ id: editing.id, ...payload })
    setSaving(false)

    if (!res.ok) {
      setError(res.message)
      return
    }
    setError('')
    setEditing(null)
    setNotice(editing.mode === 'create' ? '题目已创建' : '题目已更新')
    refresh()
    loadTags()
  }

  async function removeQuestion(id) {
    const res = await window.api.questions.remove(id)
    if (!res.ok) {
      setError(res.message)
      return
    }
    setConfirmId(null)
    setNotice('题目已删除')
    refresh()
    loadTags()
  }

  async function publish(question) {
    const res = await window.api.questions.setStatus(question.id, 'active')
    if (!res.ok) {
      setError(res.message)
      return
    }
    setNotice('已转为正式题目')
    refresh()
  }

  async function toggleFavorite(question) {
    const res = await window.api.questions.toggleFavorite(question.id)
    if (!res.ok) {
      setError(res.message)
      return
    }
    refresh()
  }

  async function startImport() {
    setBusy(true)
    setError('')
    const res = await window.api.questions.importPreview()
    setBusy(false)
    if (!res.ok) {
      setError(res.message)
      return
    }
    if (!res.data) return
    if (res.data.conflictCount > 0) {
      setImportPreview(res.data)
      return
    }
    await commitImport(res.data.importId, 'skip')
  }

  async function commitImport(importId, onConflict) {
    setBusy(true)
    const res = await window.api.questions.importCommit({ importId, onConflict })
    setBusy(false)
    setImportPreview(null)
    if (!res.ok) {
      setError(res.message)
      return
    }
    const result = res.data
    setNotice(`导入完成：新增 ${result.created}，覆盖 ${result.updated}，跳过 ${result.skipped}`)
    refresh()
    loadTags()
  }

  async function exportQuestions() {
    setBusy(true)
    const res = await window.api.questions.exportFile()
    setBusy(false)
    if (!res.ok) {
      setError(res.message)
      return
    }
    if (res.data) setNotice(`已导出 ${res.data.count} 道题到 ${res.data.filePath}`)
  }

  async function scanDuplicates() {
    setDupBusy(true)
    setError('')
    const res = await window.api.questions.findDuplicates()
    setDupBusy(false)
    if (!res.ok) {
      setError(res.message)
      return
    }
    setDupGroups(res.data)
    setNotice(res.data.length > 0 ? `发现 ${res.data.length} 组疑似重复题目` : '未发现重复题目')
  }

  async function removeDuplicateGroup(group) {
    const keep = group.items[0]
    const removeIds = group.items.slice(1).map((item) => item.id)
    setDupBusy(true)
    const res = await window.api.questions.removeDuplicates({ keepId: keep.id, removeIds })
    setDupBusy(false)
    if (!res.ok) {
      setError(res.message)
      return
    }
    setDupGroups((prev) => (prev ? prev.filter((item) => item.id !== group.id) : prev))
    setNotice(`已删除 ${res.data.removed} 道重复题，保留「${keep.title}」`)
    refresh()
    loadTags()
  }

  async function scorePageQuality() {
    if (data.items.length === 0) return
    setQualityBusy(true)
    setError('')
    const res = await window.api.questions.scoreQuality({
      questionIds: data.items.map((question) => question.id)
    })
    setQualityBusy(false)
    if (!res.ok) {
      setError(res.message)
      return
    }
    setNotice(`已完成 ${res.data.length} 道题的质量评分`)
    refresh()
  }

  const totalPages = Math.max(1, Math.ceil(data.total / PAGE_SIZE))

  return (
    <main className="page wide">
      <header className="header">
        <h1>题库</h1>
        <p className="subtitle">
          共 {data.total} 道题 · 支持筛选、搜索、编辑与导入导出，AI 生成的题目以草稿形式在这里转正
        </p>
      </header>

      {error && <p className="error">{error}</p>}
      {notice && <p className="feedback ok">{notice}</p>}

      <div className="bank">
        <aside className="bank-side">
          <section className="card">
            <h2>筛选</h2>

            <label className="field">
              <span>搜索</span>
              <input
                value={keywordInput}
                onChange={(e) => setKeywordInput(e.target.value)}
                placeholder="标题或题干关键词"
                spellCheck={false}
              />
            </label>

            <label className="field">
              <span>类型</span>
              <select value={filters.type} onChange={(e) => patchFilters({ type: e.target.value })}>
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
                value={filters.difficulty}
                onChange={(e) => patchFilters({ difficulty: Number(e.target.value) })}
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
              <span>状态</span>
              <select value={filters.status} onChange={(e) => patchFilters({ status: e.target.value })}>
                <option value="">全部</option>
                <option value="active">正式</option>
                <option value="draft">草稿</option>
              </select>
            </label>

            <label className="field">
              <span>标签</span>
              <select value={filters.tag} onChange={(e) => patchFilters({ tag: e.target.value })}>
                <option value="">全部</option>
                {tags.map((item) => (
                  <option key={item.tag} value={item.tag}>
                    {item.tag}（{item.count}）
                  </option>
                ))}
              </select>
            </label>

            <label className="switch-row">
              <input
                type="checkbox"
                checked={filters.favorite}
                onChange={(e) => patchFilters({ favorite: e.target.checked })}
              />
              <span>
                <strong>只看收藏</strong>
              </span>
            </label>
          </section>

          <div className="actions stacked">
            <button className="btn primary" onClick={openCreate}>
              新建题目
            </button>
            <button className="btn" onClick={startImport} disabled={busy}>
              导入 JSON
            </button>
            <button className="btn" onClick={exportQuestions} disabled={busy}>
              导出 JSON
            </button>
            <button className="btn" onClick={scanDuplicates} disabled={dupBusy}>
              {dupBusy ? '扫描中…' : '扫描重复题'}
            </button>
            <button
              className="btn"
              onClick={scorePageQuality}
              disabled={qualityBusy || loading}
            >
              {qualityBusy ? '评分中…' : 'AI 质量评分（本页）'}
            </button>
            <NavLink className="btn" to="/generate">
              AI 出题
            </NavLink>
          </div>
        </aside>

        <section className="bank-main">
          {dupGroups && (
            <div className="card">
              <div className="card-head">
                <h2>重复题检查</h2>
                <span className="tag">{dupGroups.length} 组</span>
              </div>
              {dupGroups.length === 0 ? (
                <p className="hint">当前题库没有发现标题或题干高度相似的题目。</p>
              ) : (
                dupGroups.map((group) => (
                  <div key={group.id} className="dup-group">
                    <p className="hint">
                      第 {group.id} 组 · {group.similarity}% 相似 · 共 {group.items.length} 道
                    </p>
                    <ul className="q-list">
                      {group.items.map((item, index) => (
                        <li key={item.id} className="q-item">
                          <div className="q-head">
                            <span className="q-title">{item.title}</span>
                            <span className="tags">
                              <span className="tag">{index === 0 ? '保留' : '将删除'}</span>
                              <span className="tag">{item.status === 'draft' ? '草稿' : '正式'}</span>
                            </span>
                          </div>
                        </li>
                      ))}
                    </ul>
                    <div className="actions">
                      <button
                        className="btn primary"
                        onClick={() => removeDuplicateGroup(group)}
                        disabled={dupBusy}
                      >
                        保留第 1 条并删除其余
                      </button>
                    </div>
                  </div>
                ))
              )}
              <div className="actions">
                <button className="btn ghost" onClick={() => setDupGroups(null)}>
                  关闭
                </button>
              </div>
            </div>
          )}

          {importPreview && (
            <div className="card">
              <div className="card-head">
                <h2>导入确认</h2>
                <span className="tag">{importPreview.fileName}</span>
              </div>
              <p className="hint">
                共 {importPreview.total} 条，可导入 {importPreview.validCount} 条，其中{' '}
                {importPreview.conflictCount} 条与题库重复（标题 + 题干相同），{importPreview.invalidCount}{' '}
                条格式不合法。
              </p>
              {importPreview.conflicts.length > 0 && (
                <p className="hint">重复示例：{importPreview.conflicts.join('、')}</p>
              )}
              <div className="actions">
                <button
                  className="btn primary"
                  onClick={() => commitImport(importPreview.importId, 'skip')}
                  disabled={busy}
                >
                  跳过重复导入
                </button>
                <button
                  className="btn"
                  onClick={() => commitImport(importPreview.importId, 'overwrite')}
                  disabled={busy}
                >
                  覆盖已有题目
                </button>
                <button className="btn ghost" onClick={() => setImportPreview(null)} disabled={busy}>
                  取消
                </button>
              </div>
            </div>
          )}

          {loading && <p className="hint">正在加载题目…</p>}

          {!loading && data.items.length === 0 && (
            <div className="card empty">
              <h2>没有匹配的题目</h2>
              <p className="hint">调整筛选条件，或新建/导入一些题目。</p>
            </div>
          )}

          {!loading &&
            data.items.map((question) => (
              <article key={question.id} className="card q-card">
                <div className="q-head">
                  <div className="q-title-wrap">
                    <span className="q-title">{question.title}</span>
                    <span className="tags">
                      <span className="tag">{TYPE_LABELS[question.type]}</span>
                      <span className="tag">{DIFFICULTY_LABELS[question.difficulty]}</span>
                      {question.status === 'draft' && <span className="tag accent">草稿</span>}
                      {question.source === 'ai' && <span className="tag">AI</span>}
                      {question.quality_score != null && (
                        <span
                          className="tag accent"
                          title={parseQuality(question.quality_detail)?.comment || 'AI 质量评分'}
                        >
                          质量 {question.quality_score}
                        </span>
                      )}
                      {question.tags.map((tag) => (
                        <span key={tag} className="tag">
                          {tag}
                        </span>
                      ))}
                    </span>
                  </div>
                  <button
                    className={question.favorite ? 'star on' : 'star'}
                    onClick={() => toggleFavorite(question)}
                    title={question.favorite ? '取消收藏' : '收藏'}
                  >
                    {question.favorite ? '★' : '☆'}
                  </button>
                </div>

                <p className="q-body">{question.content}</p>

                {parseQuality(question.quality_detail)?.comment && (
                  <p className="hint">AI 点评：{parseQuality(question.quality_detail).comment}</p>
                )}

                <div className="actions">
                  <button className="btn ghost" onClick={() => openEdit(question)}>
                    编辑
                  </button>
                  {question.status === 'draft' && (
                    <button className="btn" onClick={() => publish(question)}>
                      转为正式
                    </button>
                  )}
                  {confirmId === question.id ? (
                    <>
                      <button className="btn primary" onClick={() => removeQuestion(question.id)}>
                        确认删除
                      </button>
                      <button className="btn ghost" onClick={() => setConfirmId(null)}>
                        取消
                      </button>
                    </>
                  ) : (
                    <button className="btn ghost" onClick={() => setConfirmId(question.id)}>
                      删除
                    </button>
                  )}
                </div>
              </article>
            ))}

          {!loading && data.total > 0 && (
            <div className="pager">
              <button className="btn" disabled={page <= 1} onClick={() => setPage((prev) => prev - 1)}>
                上一页
              </button>
              <span className="hint">
                第 {page} / {totalPages} 页 · 共 {data.total} 道
              </span>
              <button
                className="btn"
                disabled={page >= totalPages}
                onClick={() => setPage((prev) => prev + 1)}
              >
                下一页
              </button>
            </div>
          )}
        </section>
      </div>

      {editing && (
        <div className="drawer-mask" onClick={() => setEditing(null)}>
          <aside className="drawer" onClick={(event) => event.stopPropagation()}>
            <header className="card-head">
              <h2>{editing.mode === 'create' ? '新建题目' : '编辑题目'}</h2>
              <button className="btn ghost" onClick={() => setEditing(null)}>
                关闭
              </button>
            </header>

            <label className="field">
              <span>标题</span>
              <input
                value={editing.form.title}
                onChange={(e) => updateForm({ title: e.target.value })}
                placeholder="一句话概括题目"
              />
            </label>

            <div className="field-row">
              <label className="field">
                <span>类型</span>
                <select value={editing.form.type} onChange={(e) => updateForm({ type: e.target.value })}>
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
                  value={editing.form.difficulty}
                  onChange={(e) => updateForm({ difficulty: Number(e.target.value) })}
                >
                  {Object.entries(DIFFICULTY_LABELS).map(([value, label]) => (
                    <option key={value} value={Number(value)}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="field">
              <span>标签（逗号分隔）</span>
              <input
                value={editing.form.tags}
                onChange={(e) => updateForm({ tags: e.target.value })}
                placeholder="Java，并发"
              />
            </label>

            <label className="field">
              <span>题干</span>
              <textarea
                rows={5}
                value={editing.form.content}
                onChange={(e) => updateForm({ content: e.target.value })}
                placeholder="完整题干"
              />
            </label>

            <label className="field">
              <span>参考答案</span>
              <textarea
                rows={6}
                value={editing.form.reference_answer}
                onChange={(e) => updateForm({ reference_answer: e.target.value })}
                placeholder="要点式回答，一行一条"
              />
            </label>

            <label className="field">
              <span>追问（一行一个）</span>
              <textarea
                rows={3}
                value={editing.form.followups}
                onChange={(e) => updateForm({ followups: e.target.value })}
                placeholder="面试官可能的追问"
              />
            </label>

            <div className="actions">
              <button className="btn primary" onClick={save} disabled={saving}>
                {saving ? '保存中…' : '保存'}
              </button>
              <button className="btn ghost" onClick={() => setEditing(null)} disabled={saving}>
                取消
              </button>
            </div>
          </aside>
        </div>
      )}
    </main>
  )
}
