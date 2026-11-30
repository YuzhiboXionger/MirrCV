import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'

const TYPE_LABELS = { technical: '技术', behavioral: '行为', general: '通用' }
const DIFFICULTY_LABELS = { 1: '简单', 2: '中等', 3: '困难' }

const EMPTY_TEMPLATE = {
  name: '',
  mode: 'random',
  count: 5,
  type: '',
  difficulty: 0,
  tag: ''
}

const EMPTY_PLAN = {
  name: '',
  tag: '',
  days: 7,
  countPerDay: 5
}

function formatStamp() {
  return new Date().toLocaleString('zh-CN', { hour12: false })
}

export default function Plans() {
  const navigate = useNavigate()

  const [templates, setTemplates] = useState([])
  const [plans, setPlans] = useState([])
  const [tags, setTags] = useState([])
  const [templateForm, setTemplateForm] = useState(EMPTY_TEMPLATE)
  const [planForm, setPlanForm] = useState(EMPTY_PLAN)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    loadAll()
  }, [])

  async function loadAll() {
    setLoading(true)
    const [templateRes, planRes, tagRes] = await Promise.all([
      window.api.templates.list(),
      window.api.plans.list(),
      window.api.questions.tags()
    ])
    setLoading(false)
    if (templateRes.ok) setTemplates(templateRes.data)
    if (planRes.ok) setPlans(planRes.data)
    if (tagRes.ok) setTags(tagRes.data)
  }

  function patchTemplate(patch) {
    setTemplateForm((prev) => ({ ...prev, ...patch }))
  }

  function patchPlan(patch) {
    setPlanForm((prev) => ({ ...prev, ...patch }))
  }

  async function saveTemplate() {
    if (!templateForm.name.trim()) {
      setError('请填写模板名称')
      return
    }
    if (templateForm.mode === 'tag' && !templateForm.tag) {
      setError('按标签组卷时请选择一个标签')
      return
    }

    const config = {
      mode: templateForm.mode,
      count: Number(templateForm.count),
      timerEnabled: true
    }
    if (templateForm.type) config.type = templateForm.type
    if (templateForm.difficulty) config.difficulty = Number(templateForm.difficulty)
    if (templateForm.mode === 'tag') config.tag = templateForm.tag

    setBusy('template')
    setError('')
    const res = await window.api.templates.create({ name: templateForm.name.trim(), config })
    setBusy('')
    if (!res.ok) {
      setError(res.message)
      return
    }
    setTemplateForm(EMPTY_TEMPLATE)
    setNotice('卷模板已保存')
    loadAll()
  }

  async function removeTemplate(template) {
    if (!window.confirm(`删除模板「${template.name}」？`)) return
    const res = await window.api.templates.remove(template.id)
    if (!res.ok) {
      setError(res.message)
      return
    }
    setNotice('模板已删除')
    loadAll()
  }

  async function startTemplate(template) {
    setBusy(`template-${template.id}`)
    setError('')
    const config = template.config || {}
    const res = await window.api.sessions.compose({
      mode: config.mode || 'random',
      count: config.count || 5,
      type: config.type || undefined,
      difficulty: config.difficulty || undefined,
      tag: config.tag || undefined,
      timerEnabled: config.timerEnabled !== false,
      title: `${template.name} · ${formatStamp()}`
    })
    setBusy('')
    if (!res.ok) {
      setError(res.message)
      return
    }
    navigate(`/interview/${res.data.id}`)
  }

  async function createPlan() {
    if (!planForm.name.trim()) {
      setError('请填写计划名称')
      return
    }
    setBusy('plan')
    setError('')
    const res = await window.api.plans.create({
      name: planForm.name.trim(),
      tag: planForm.tag || undefined,
      days: Number(planForm.days),
      countPerDay: Number(planForm.countPerDay)
    })
    setBusy('')
    if (!res.ok) {
      setError(res.message)
      return
    }
    setPlanForm(EMPTY_PLAN)
    setNotice('复习计划已生成')
    loadAll()
  }

  async function removePlan(plan) {
    if (!window.confirm(`删除计划「${plan.name}」？已产生的面试记录不会被删除。`)) return
    const res = await window.api.plans.remove(plan.id)
    if (!res.ok) {
      setError(res.message)
      return
    }
    setNotice('计划已删除')
    loadAll()
  }

  async function startDay(plan, day) {
    if (day.questionIds.length === 0) {
      setError('这一天的题目已被删除，请重新生成计划')
      return
    }
    setBusy(`day-${plan.id}-${day.date}`)
    setError('')
    const res = await window.api.sessions.compose({
      mode: 'manual',
      questionIds: day.questionIds,
      title: `${plan.name} · ${day.date}`,
      timerEnabled: true
    })
    setBusy('')
    if (!res.ok) {
      setError(res.message)
      return
    }
    navigate(`/interview/${res.data.id}`)
  }

  async function toggleDay(plan, day) {
    const res = await window.api.plans.setDayDone(plan.id, day.date, !day.done)
    if (!res.ok) {
      setError(res.message)
      return
    }
    setPlans((prev) => prev.map((item) => (item.id === plan.id ? res.data : item)))
  }

  return (
    <main className="page wide">
      <header className="header">
        <h1>卷模板与复习计划</h1>
        <p className="subtitle">
          把常用的组卷配置存成模板，或按标签和天数生成每日复习安排，到点直接开练
        </p>
      </header>

      {error && <p className="error">{error}</p>}
      {notice && <p className="feedback ok">{notice}</p>}
      {loading && <p className="hint">正在加载…</p>}

      <section className="card">
        <div className="card-head">
          <h2>卷模板</h2>
          <span className="tag">{templates.length} 个</span>
        </div>

        <div className="field-row">
          <label className="field">
            <span>模板名称</span>
            <input
              value={templateForm.name}
              onChange={(e) => patchTemplate({ name: e.target.value })}
              placeholder="例如：Java 后端 · 高频八股"
              spellCheck={false}
            />
          </label>
          <label className="field">
            <span>组卷方式</span>
            <select value={templateForm.mode} onChange={(e) => patchTemplate({ mode: e.target.value })}>
              <option value="random">随机抽题</option>
              <option value="tag">按标签抽题</option>
            </select>
          </label>
        </div>

        <div className="field-row">
          <label className="field">
            <span>数量</span>
            <select
              value={templateForm.count}
              onChange={(e) => patchTemplate({ count: Number(e.target.value) })}
            >
              {[3, 5, 8, 10, 15].map((count) => (
                <option key={count} value={count}>
                  {count} 道
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>题型</span>
            <select value={templateForm.type} onChange={(e) => patchTemplate({ type: e.target.value })}>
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
              value={templateForm.difficulty}
              onChange={(e) => patchTemplate({ difficulty: Number(e.target.value) })}
            >
              <option value={0}>全部</option>
              {Object.entries(DIFFICULTY_LABELS).map(([value, label]) => (
                <option key={value} value={Number(value)}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {templateForm.mode === 'tag' && (
            <label className="field">
              <span>标签</span>
              <select value={templateForm.tag} onChange={(e) => patchTemplate({ tag: e.target.value })}>
                <option value="">请选择</option>
                {tags.map((item) => (
                  <option key={item.tag} value={item.tag}>
                    {item.tag}（{item.count}）
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        <div className="actions">
          <button className="btn primary" onClick={saveTemplate} disabled={busy === 'template'}>
            {busy === 'template' ? '保存中…' : '保存模板'}
          </button>
        </div>

        {templates.length === 0 ? (
          <p className="hint">还没有模板，保存一个后可以一键开考。</p>
        ) : (
          <ul className="q-list">
            {templates.map((template) => {
              const config = template.config || {}
              return (
                <li key={template.id} className="q-item">
                  <div className="q-head">
                    <span className="q-title">{template.name}</span>
                    <span className="tags">
                      <span className="tag">{config.mode === 'tag' ? `标签 ${config.tag}` : '随机'}</span>
                      <span className="tag">{config.count} 道</span>
                      {config.type && <span className="tag">{TYPE_LABELS[config.type]}</span>}
                      {config.difficulty && <span className="tag">{DIFFICULTY_LABELS[config.difficulty]}</span>}
                    </span>
                  </div>
                  <div className="actions">
                    <button
                      className="btn primary"
                      onClick={() => startTemplate(template)}
                      disabled={busy === `template-${template.id}`}
                    >
                      {busy === `template-${template.id}` ? '组卷中…' : '开始'}
                    </button>
                    <button className="btn ghost" onClick={() => removeTemplate(template)}>
                      删除
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <section className="card">
        <div className="card-head">
          <h2>复习计划</h2>
          <span className="tag">{plans.length} 个</span>
        </div>

        <div className="field-row">
          <label className="field">
            <span>计划名称</span>
            <input
              value={planForm.name}
              onChange={(e) => patchPlan({ name: e.target.value })}
              placeholder="例如：面试前两周突击"
              spellCheck={false}
            />
          </label>
          <label className="field">
            <span>标签（可选）</span>
            <select value={planForm.tag} onChange={(e) => patchPlan({ tag: e.target.value })}>
              <option value="">全部题目</option>
              {tags.map((item) => (
                <option key={item.tag} value={item.tag}>
                  {item.tag}（{item.count}）
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>天数</span>
            <input
              type="number"
              min="1"
              max="30"
              value={planForm.days}
              onChange={(e) => patchPlan({ days: Number(e.target.value) })}
            />
          </label>
          <label className="field">
            <span>每天题量</span>
            <input
              type="number"
              min="1"
              max="20"
              value={planForm.countPerDay}
              onChange={(e) => patchPlan({ countPerDay: Number(e.target.value) })}
            />
          </label>
        </div>

        <div className="actions">
          <button className="btn primary" onClick={createPlan} disabled={busy === 'plan'}>
            {busy === 'plan' ? '生成中…' : '生成计划'}
          </button>
        </div>

        {plans.length === 0 ? (
          <p className="hint">根据题库标签和题量自动排出每日练习，按天点「开始练习」即可。</p>
        ) : (
          plans.map((plan) => {
            const doneCount = plan.days.filter((day) => day.done).length
            return (
              <div key={plan.id} className="plan">
                <div className="card-head">
                  <h3>
                    {plan.name}
                    {plan.tag && <span className="tag">{plan.tag}</span>}
                  </h3>
                  <div className="inline-actions">
                    <span className="hint">
                      已完成 {doneCount} / {plan.days.length} 天
                    </span>
                    <button className="btn ghost" onClick={() => removePlan(plan)}>
                      删除计划
                    </button>
                  </div>
                </div>

                <ul className="q-list">
                  {plan.days.map((day) => (
                    <li key={day.date} className="q-item plan-day">
                      <div className="q-head">
                        <span className="q-title">{day.date}</span>
                        <span className="tags">
                          <span className="tag">{day.questionIds.length} 道</span>
                          {day.done && <span className="tag accent">已完成</span>}
                        </span>
                      </div>
                      <div className="actions">
                        <button
                          className="btn primary"
                          onClick={() => startDay(plan, day)}
                          disabled={busy === `day-${plan.id}-${day.date}`}
                        >
                          {busy === `day-${plan.id}-${day.date}` ? '准备中…' : '开始练习'}
                        </button>
                        <button className="btn ghost" onClick={() => toggleDay(plan, day)}>
                          {day.done ? '标记未完成' : '标记完成'}
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )
          })
        )}
      </section>
    </main>
  )
}
