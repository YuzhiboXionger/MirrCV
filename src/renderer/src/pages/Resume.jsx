import { useEffect, useState } from 'react'
import { NavLink } from 'react-router-dom'
import { formatDateTime } from '../lib/format'

const AI_MAX_CHARS = 30000
const RAW_MAX_CHARS = 50000

function emptyProfile() {
  return {
    basic: {
      name: '',
      phone: '',
      email: '',
      city: '',
      targetRole: '',
      yearsOfExperience: '',
      summary: ''
    },
    education: [],
    work: [],
    projects: [],
    skills: { languages: [], frameworks: [], tools: [] },
    certificates: []
  }
}

/** 兼容历史/不完整结构，保证表单字段始终存在 */
function normalizeProfile(profile) {
  const base = emptyProfile()
  const source = profile || {}
  return {
    basic: { ...base.basic, ...(source.basic || {}) },
    education: Array.isArray(source.education) ? source.education : [],
    work: Array.isArray(source.work) ? source.work : [],
    projects: Array.isArray(source.projects)
      ? source.projects.map((item) => ({ ...item, tech: Array.isArray(item.tech) ? item.tech : [] }))
      : [],
    skills: { ...base.skills, ...(source.skills || {}) },
    certificates: Array.isArray(source.certificates) ? source.certificates : []
  }
}

function splitList(text) {
  return String(text || '')
    .split(/[,，、;；\n]/)
    .map((item) => item.trim())
    .filter(Boolean)
}

function listToText(list) {
  return Array.isArray(list) ? list.join('、') : ''
}

function compactText(text, max = 120) {
  const value = String(text || '').replace(/\s+/g, ' ').trim()
  return value.length > max ? `${value.slice(0, max)}…` : value
}

/** 逗号分隔的数组输入：保留本地输入态，避免输入分隔符时被立即拆分丢字 */
function ListField({ label, value, onChange, placeholder }) {
  const [text, setText] = useState(() => listToText(value))
  return (
    <label className="field">
      <span>{label}</span>
      <input
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          onChange(splitList(e.target.value))
        }}
        placeholder={placeholder}
        spellCheck={false}
      />
    </label>
  )
}

function ProfileForm({ profile, onChange }) {
  const basic = profile.basic || {}
  const skills = profile.skills || {}

  function updateBasic(key, value) {
    onChange({ ...profile, basic: { ...profile.basic, [key]: value } })
  }

  function updateSkill(key, list) {
    onChange({ ...profile, skills: { ...profile.skills, [key]: list } })
  }

  function updateEntry(listKey, index, patch) {
    const list = (profile[listKey] || []).map((item, i) => (i === index ? { ...item, ...patch } : item))
    onChange({ ...profile, [listKey]: list })
  }

  function removeEntry(listKey, index) {
    onChange({ ...profile, [listKey]: (profile[listKey] || []).filter((_, i) => i !== index) })
  }

  function addEntry(listKey, blank) {
    onChange({ ...profile, [listKey]: [...(profile[listKey] || []), blank] })
  }

  return (
    <div className="resume-form">
      <div className="resume-section">
        <div className="card-head">
          <h3 className="subhead">基本信息</h3>
        </div>
        <div className="field-row">
          <label className="field">
            <span>姓名</span>
            <input value={basic.name} onChange={(e) => updateBasic('name', e.target.value)} spellCheck={false} />
          </label>
          <label className="field">
            <span>目标岗位</span>
            <input
              value={basic.targetRole}
              onChange={(e) => updateBasic('targetRole', e.target.value)}
              placeholder="例如：Java 后端开发"
              spellCheck={false}
            />
          </label>
        </div>
        <div className="field-row">
          <label className="field">
            <span>电话</span>
            <input value={basic.phone} onChange={(e) => updateBasic('phone', e.target.value)} spellCheck={false} />
          </label>
          <label className="field">
            <span>邮箱</span>
            <input value={basic.email} onChange={(e) => updateBasic('email', e.target.value)} spellCheck={false} />
          </label>
        </div>
        <div className="field-row">
          <label className="field">
            <span>城市</span>
            <input value={basic.city} onChange={(e) => updateBasic('city', e.target.value)} spellCheck={false} />
          </label>
          <label className="field">
            <span>工作年限</span>
            <input
              value={basic.yearsOfExperience}
              onChange={(e) => updateBasic('yearsOfExperience', e.target.value)}
              placeholder="例如：5 年"
              spellCheck={false}
            />
          </label>
        </div>
        <label className="field">
          <span>概述 / 自我评价</span>
          <textarea
            rows={3}
            value={basic.summary}
            onChange={(e) => updateBasic('summary', e.target.value)}
            placeholder="一句话概述候选人的方向与亮点"
            spellCheck={false}
          />
        </label>
      </div>

      <div className="resume-section">
        <div className="card-head">
          <h3 className="subhead">技能</h3>
        </div>
        <div className="field-row">
          <ListField
            label="编程语言"
            value={skills.languages}
            onChange={(list) => updateSkill('languages', list)}
            placeholder="例如：Java、Python"
          />
          <ListField
            label="框架 / 技术"
            value={skills.frameworks}
            onChange={(list) => updateSkill('frameworks', list)}
            placeholder="例如：Spring Boot、React"
          />
          <ListField
            label="工具 / 平台"
            value={skills.tools}
            onChange={(list) => updateSkill('tools', list)}
            placeholder="例如：Docker、MySQL"
          />
        </div>
      </div>

      <div className="resume-section">
        <div className="card-head">
          <h3 className="subhead">工作经历</h3>
          <button
            className="btn ghost"
            onClick={() => addEntry('work', { company: '', role: '', startDate: '', endDate: '', description: '' })}
          >
            添加工作经历
          </button>
        </div>
        {(profile.work || []).length === 0 && <p className="hint">暂无工作经历。</p>}
        {(profile.work || []).map((item, index) => (
          <div className="entry-box" key={index}>
            <div className="field-row">
              <label className="field">
                <span>公司</span>
                <input
                  value={item.company || ''}
                  onChange={(e) => updateEntry('work', index, { company: e.target.value })}
                  spellCheck={false}
                />
              </label>
              <label className="field">
                <span>职位</span>
                <input
                  value={item.role || ''}
                  onChange={(e) => updateEntry('work', index, { role: e.target.value })}
                  spellCheck={false}
                />
              </label>
            </div>
            <div className="field-row">
              <label className="field">
                <span>开始时间</span>
                <input
                  value={item.startDate || ''}
                  onChange={(e) => updateEntry('work', index, { startDate: e.target.value })}
                  placeholder="YYYY-MM"
                  spellCheck={false}
                />
              </label>
              <label className="field">
                <span>结束时间</span>
                <input
                  value={item.endDate || ''}
                  onChange={(e) => updateEntry('work', index, { endDate: e.target.value })}
                  placeholder="YYYY-MM 或 至今"
                  spellCheck={false}
                />
              </label>
            </div>
            <label className="field">
              <span>职责与成果</span>
              <textarea
                rows={3}
                value={item.description || ''}
                onChange={(e) => updateEntry('work', index, { description: e.target.value })}
                spellCheck={false}
              />
            </label>
            <div className="actions">
              <button className="btn ghost" onClick={() => removeEntry('work', index)}>
                删除此条
              </button>
            </div>
          </div>
        ))}
      </div>

      <div className="resume-section">
        <div className="card-head">
          <h3 className="subhead">项目经历</h3>
          <button
            className="btn ghost"
            onClick={() =>
              addEntry('projects', {
                name: '',
                role: '',
                startDate: '',
                endDate: '',
                tech: [],
                description: ''
              })
            }
          >
            添加项目经历
          </button>
        </div>
        {(profile.projects || []).length === 0 && <p className="hint">暂无项目经历。</p>}
        {(profile.projects || []).map((item, index) => (
          <div className="entry-box" key={index}>
            <div className="field-row">
              <label className="field">
                <span>项目名称</span>
                <input
                  value={item.name || ''}
                  onChange={(e) => updateEntry('projects', index, { name: e.target.value })}
                  spellCheck={false}
                />
              </label>
              <label className="field">
                <span>担任角色</span>
                <input
                  value={item.role || ''}
                  onChange={(e) => updateEntry('projects', index, { role: e.target.value })}
                  spellCheck={false}
                />
              </label>
            </div>
            <div className="field-row">
              <label className="field">
                <span>开始时间</span>
                <input
                  value={item.startDate || ''}
                  onChange={(e) => updateEntry('projects', index, { startDate: e.target.value })}
                  placeholder="YYYY-MM"
                  spellCheck={false}
                />
              </label>
              <label className="field">
                <span>结束时间</span>
                <input
                  value={item.endDate || ''}
                  onChange={(e) => updateEntry('projects', index, { endDate: e.target.value })}
                  placeholder="YYYY-MM 或 至今"
                  spellCheck={false}
                />
              </label>
            </div>
            <ListField
              label="技术栈"
              value={item.tech}
              onChange={(list) => updateEntry('projects', index, { tech: list })}
              placeholder="例如：Spring Boot、Redis"
            />
            <label className="field">
              <span>项目描述与成果</span>
              <textarea
                rows={3}
                value={item.description || ''}
                onChange={(e) => updateEntry('projects', index, { description: e.target.value })}
                spellCheck={false}
              />
            </label>
            <div className="actions">
              <button className="btn ghost" onClick={() => removeEntry('projects', index)}>
                删除此条
              </button>
            </div>
          </div>
        ))}
      </div>

      <div className="resume-section">
        <div className="card-head">
          <h3 className="subhead">教育经历</h3>
          <button
            className="btn ghost"
            onClick={() =>
              addEntry('education', { school: '', degree: '', major: '', startDate: '', endDate: '' })
            }
          >
            添加教育经历
          </button>
        </div>
        {(profile.education || []).length === 0 && <p className="hint">暂无教育经历。</p>}
        {(profile.education || []).map((item, index) => (
          <div className="entry-box" key={index}>
            <div className="field-row">
              <label className="field">
                <span>学校</span>
                <input
                  value={item.school || ''}
                  onChange={(e) => updateEntry('education', index, { school: e.target.value })}
                  spellCheck={false}
                />
              </label>
              <label className="field">
                <span>学历</span>
                <input
                  value={item.degree || ''}
                  onChange={(e) => updateEntry('education', index, { degree: e.target.value })}
                  placeholder="本科 / 硕士"
                  spellCheck={false}
                />
              </label>
            </div>
            <div className="field-row">
              <label className="field">
                <span>专业</span>
                <input
                  value={item.major || ''}
                  onChange={(e) => updateEntry('education', index, { major: e.target.value })}
                  spellCheck={false}
                />
              </label>
              <label className="field">
                <span>开始时间</span>
                <input
                  value={item.startDate || ''}
                  onChange={(e) => updateEntry('education', index, { startDate: e.target.value })}
                  placeholder="YYYY-MM"
                  spellCheck={false}
                />
              </label>
              <label className="field">
                <span>结束时间</span>
                <input
                  value={item.endDate || ''}
                  onChange={(e) => updateEntry('education', index, { endDate: e.target.value })}
                  placeholder="YYYY-MM"
                  spellCheck={false}
                />
              </label>
            </div>
            <div className="actions">
              <button className="btn ghost" onClick={() => removeEntry('education', index)}>
                删除此条
              </button>
            </div>
          </div>
        ))}
      </div>

      <div className="resume-section">
        <div className="card-head">
          <h3 className="subhead">证书 / 其他</h3>
          <button className="btn ghost" onClick={() => addEntry('certificates', { name: '', date: '' })}>
            添加证书
          </button>
        </div>
        {(profile.certificates || []).length === 0 && <p className="hint">暂无证书。</p>}
        {(profile.certificates || []).map((item, index) => (
          <div className="entry-box" key={index}>
            <div className="field-row">
              <label className="field">
                <span>证书名称</span>
                <input
                  value={item.name || ''}
                  onChange={(e) => updateEntry('certificates', index, { name: e.target.value })}
                  spellCheck={false}
                />
              </label>
              <label className="field">
                <span>获得时间</span>
                <input
                  value={item.date || ''}
                  onChange={(e) => updateEntry('certificates', index, { date: e.target.value })}
                  placeholder="YYYY-MM"
                  spellCheck={false}
                />
              </label>
            </div>
            <div className="actions">
              <button className="btn ghost" onClick={() => removeEntry('certificates', index)}>
                删除此条
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function ListBlock({ title, items }) {
  const list = Array.isArray(items) ? items : []
  return (
    <div className="review-box">
      <h3>{title}</h3>
      {list.length ? (
        <ul>
          {list.map((text, index) => (
            <li key={index}>{text}</li>
          ))}
        </ul>
      ) : (
        <p className="hint">无</p>
      )}
    </div>
  )
}

function MatchResult({ match }) {
  const result = match.result || {}
  const score = Math.round(Number(result.score) || 0)
  return (
    <div className="match-result">
      <div className="match-hero">
        <span className="score-big">{score}</span>
        <div>
          <strong>匹配度</strong>
          <p className="hint">
            {result.summary || '—'}
            {match.ai_model ? ` · ${match.ai_model}` : ''}
            {match.created_at ? ` · ${formatDateTime(match.created_at)}` : ''}
          </p>
        </div>
      </div>

      {result.matchedKeywords?.length > 0 && (
        <div className="tags match-tags">
          {result.matchedKeywords.map((keyword, index) => (
            <span key={index} className="tag accent">
              {keyword}
            </span>
          ))}
        </div>
      )}

      <div className="review-columns">
        <ListBlock title="主要优势" items={result.strengths} />
        <ListBlock title="关键差距" items={result.gaps} />
      </div>
      <div className="match-suggestions">
        <ListBlock title="准备建议" items={result.suggestions} />
      </div>
    </div>
  )
}

const EMPTY_DRAFT = { rawText: '', fileName: '', fileType: 'paste', totalChars: 0, truncated: false }

export default function Resume() {
  const [settings, setSettings] = useState(null)
  const [resumes, setResumes] = useState([])
  const [selectedId, setSelectedId] = useState(null)
  const [creating, setCreating] = useState(false)

  const [detail, setDetail] = useState(null)
  const [detailName, setDetailName] = useState('')
  const [detailProfile, setDetailProfile] = useState(null)
  const [detailFormKey, setDetailFormKey] = useState(0)
  const [matches, setMatches] = useState([])
  const [viewingMatch, setViewingMatch] = useState(null)
  const [matchJdText, setMatchJdText] = useState('')
  const [matching, setMatching] = useState(false)

  const [draft, setDraft] = useState(EMPTY_DRAFT)
  const [extractProfile, setExtractProfile] = useState(null)
  const [extractMeta, setExtractMeta] = useState(null)
  const [extractName, setExtractName] = useState('')
  const [createFormKey, setCreateFormKey] = useState(0)
  const [extracting, setExtracting] = useState(false)

  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    if (!window.api) return
    let alive = true

    async function init() {
      const [settingsRes, listRes] = await Promise.all([window.api.settings.load(), window.api.resumes.list()])
      if (!alive) return
      if (settingsRes.ok) setSettings(settingsRes.data.settings)
      if (listRes.ok) {
        setResumes(listRes.data)
        if (listRes.data.length > 0) {
          setSelectedId(listRes.data[0].id)
          loadDetail(listRes.data[0].id)
        } else {
          setCreating(true)
        }
      } else {
        setError(listRes.message)
      }
    }

    init()
    return () => {
      alive = false
    }
  }, [])

  async function refreshList() {
    const res = await window.api.resumes.list()
    if (res.ok) setResumes(res.data)
    return res.ok ? res.data : null
  }

  async function loadDetail(id) {
    setError('')
    setNotice('')
    const res = await window.api.resumes.get(id)
    if (!res.ok) {
      setError(res.message)
      return
    }
    if (!res.data) {
      setError('简历不存在或已被删除')
      return
    }
    setDetail(res.data)
    setDetailName(res.data.name)
    setDetailProfile(normalizeProfile(res.data.profile))
    setDetailFormKey((prev) => prev + 1)
    setViewingMatch(null)

    const matchRes = await window.api.resumes.listMatches(id)
    if (matchRes.ok) {
      setMatches(matchRes.data)
      setViewingMatch(matchRes.data[0] || null)
    } else {
      setMatches([])
    }
  }

  function resetCreate() {
    setDraft(EMPTY_DRAFT)
    setExtractProfile(null)
    setExtractMeta(null)
    setExtractName('')
  }

  function startCreate() {
    setError('')
    setNotice('')
    resetCreate()
    setCreateFormKey((prev) => prev + 1)
    setDetail(null)
    setMatches([])
    setViewingMatch(null)
    setMatchJdText('')
    setCreating(true)
  }

  function cancelCreate() {
    const previous = selectedId
    resetCreate()
    setCreating(false)
    if (previous) loadDetail(previous)
  }

  async function selectResume(id) {
    if (extracting || matching) return
    resetCreate()
    setCreating(false)
    setSelectedId(id)
    await loadDetail(id)
  }

  async function pickFile() {
    setError('')
    setNotice('')
    const res = await window.api.resumes.pickFile()
    if (!res.ok) {
      setError(res.message)
      return
    }
    if (!res.data) return
    const data = res.data
    setDraft({
      rawText: data.text,
      fileName: data.fileName,
      fileType: data.fileType,
      totalChars: data.totalChars,
      truncated: data.truncated
    })
    setExtractProfile(null)
    setExtractMeta(null)
    setExtractName('')
    setNotice(
      data.truncated
        ? `已读取 ${data.fileName}：内容较长，已截取前 ${RAW_MAX_CHARS} 字（原文共 ${data.totalChars} 字）`
        : `已读取 ${data.fileName}（${data.text.length} 字），可在下方检查或微调文本后再抽取`
    )
  }

  async function runExtract() {
    const raw = draft.rawText.trim()
    if (!raw) {
      setError('请先上传简历或粘贴文本')
      return
    }
    if (raw.length > RAW_MAX_CHARS) {
      setError(`简历文本超过 ${RAW_MAX_CHARS} 字，请精简后再抽取`)
      return
    }
    if (settings?.aiEnabled !== 'true') {
      setError('AI 总开关已关闭，请到设置页开启后再使用抽取')
      return
    }

    const needPrivacy = settings?.resumePrivacySeen !== 'true'
    const needTruncate = raw.length > AI_MAX_CHARS
    const tips = []
    if (needTruncate) {
      tips.push(
        `当前简历共 ${raw.length} 字，AI 抽取只会发送前 ${AI_MAX_CHARS} 字给模型，超出的 ${
          raw.length - AI_MAX_CHARS
        } 字不会发送（本地仍会完整保存，上限 ${RAW_MAX_CHARS} 字）。`
      )
    }
    if (needPrivacy) {
      tips.push(
        'AI 抽取会将简历文本发送给当前配置的服务商（DeepSeek / 豆包）；本地只保存解析后的文本与结构化信息，不保存简历原件。'
      )
    }
    if (tips.length > 0 && !window.confirm(`${tips.join('\n\n')}\n\n是否继续抽取？`)) return

    if (needPrivacy) {
      const saved = await window.api.settings.set('resumePrivacySeen', 'true')
      if (saved.ok) setSettings((prev) => ({ ...prev, resumePrivacySeen: 'true' }))
    }

    setExtracting(true)
    setError('')
    setNotice('')
    const res = await window.api.resumes.extract({ rawText: raw, fileName: draft.fileName || '' })
    setExtracting(false)

    if (!res.ok) {
      setError(res.message)
      return
    }
    const data = res.data
    setDraft((prev) => ({ ...prev, rawText: raw }))
    setExtractProfile(normalizeProfile(data.profile))
    setExtractMeta({
      truncated: data.truncated,
      totalChars: data.totalChars,
      usedChars: data.usedChars,
      model: data.model
    })
    setExtractName(data.profile?.basic?.name || draft.fileName.replace(/\.[^.]+$/, '') || '')
    setCreateFormKey((prev) => prev + 1)
    if (data.truncated) {
      setNotice(
        `抽取完成：简历共 ${data.totalChars} 字，本次仅发送前 ${data.usedChars} 字给模型（超出部分未发送）；请核对下方信息，遗漏内容可手动补充。`
      )
    } else {
      setNotice('抽取完成，请核对并编辑下方信息后保存。')
    }
  }

  function manualFill() {
    setError('')
    if (!draft.rawText.trim()) {
      setError('请先上传简历或粘贴文本')
      return
    }
    if (!extractProfile) {
      setExtractProfile(emptyProfile())
      setExtractMeta(null)
      setExtractName(draft.fileName.replace(/\.[^.]+$/, '') || '')
      setCreateFormKey((prev) => prev + 1)
      setNotice('已切换到手动填写：请补全下方信息后保存。')
    }
  }

  async function saveCreate() {
    const raw = draft.rawText.trim()
    if (!raw) {
      setError('请先上传简历或粘贴文本')
      return
    }
    if (!extractProfile) {
      setError('请先点击「AI 抽取信息」或「手动填写」')
      return
    }
    setSaving(true)
    setError('')
    setNotice('')
    const res = await window.api.resumes.create({
      name: extractName.trim(),
      fileName: draft.fileName,
      fileType: draft.fileType || 'paste',
      rawText: raw,
      profile: extractProfile
    })
    setSaving(false)
    if (!res.ok) {
      setError(res.message)
      return
    }
    await refreshList()
    resetCreate()
    setCreating(false)
    setSelectedId(res.data.id)
    await loadDetail(res.data.id)
    setNotice('简历已保存到本地（不保存原件）')
  }

  async function saveDetail() {
    if (!detail) return
    setSaving(true)
    setError('')
    setNotice('')
    const res = await window.api.resumes.update({
      id: detail.id,
      name: detailName.trim(),
      profile: detailProfile
    })
    setSaving(false)
    if (!res.ok) {
      setError(res.message)
      return
    }
    setDetail(res.data)
    setDetailName(res.data.name)
    await refreshList()
    setNotice('已保存修改')
  }

  async function removeResume(id) {
    if (
      !window.confirm(
        '删除这份简历？简历文本、结构化信息以及历史 JD 匹配记录都会一并删除，且无法恢复。'
      )
    ) {
      return
    }
    setError('')
    setNotice('')
    const res = await window.api.resumes.remove(id)
    if (!res.ok) {
      setError(res.message)
      return
    }
    const list = await refreshList()
    if (selectedId === id) {
      setDetail(null)
      setMatches([])
      setViewingMatch(null)
      if (list && list.length > 0) {
        setSelectedId(list[0].id)
        await loadDetail(list[0].id)
      } else {
        setSelectedId(null)
        setCreating(true)
      }
    }
    setNotice('简历已删除')
  }

  async function runMatch() {
    if (!detail) return
    const text = matchJdText.trim()
    if (text.length < 20) {
      setError('请粘贴至少 20 个字的 JD 文本')
      return
    }
    if (settings?.aiEnabled !== 'true') {
      setError('AI 总开关已关闭，请到设置页开启后再使用匹配分析')
      return
    }
    setMatching(true)
    setError('')
    setNotice('')
    const res = await window.api.resumes.matchJd({
      resumeId: detail.id,
      jdText: text,
      provider: settings?.defaultProvider
    })
    setMatching(false)
    if (!res.ok) {
      setError(res.message)
      return
    }
    setMatches((prev) => [res.data, ...prev])
    setViewingMatch(res.data)
    setNotice('JD 匹配分析完成')
  }

  const aiEnabled = settings?.aiEnabled === 'true'
  const rawLen = draft.rawText.trim().length

  function renderCreate() {
    return (
      <section className="card">
        <div className="card-head">
          <h2>新增简历</h2>
          {draft.fileName && <span className="tag">{draft.fileName}</span>}
        </div>

        <div className="actions">
          <button className="btn" onClick={pickFile} disabled={extracting || saving}>
            选择文件（PDF / DOCX / TXT / MD）
          </button>
          <span className="hint inline-hint">也可以直接在下方粘贴简历文本</span>
        </div>

        {draft.truncated && (
          <div className="warn-box">
            文件原文共 {draft.totalChars} 字，本地仅保留前 {RAW_MAX_CHARS} 字用于解析与保存。
          </div>
        )}

        <label className="field">
          <span>简历文本（可编辑，抽取与保存都基于此文本）</span>
          <textarea
            rows={12}
            value={draft.rawText}
            onChange={(e) => setDraft((prev) => ({ ...prev, rawText: e.target.value }))}
            placeholder="上传文件后这里会显示解析出的文本，也可以直接粘贴简历内容"
            spellCheck={false}
          />
        </label>
        <p className="hint">
          当前 {rawLen} 字 · 本地最多保存 {RAW_MAX_CHARS} 字 · AI 抽取最多发送前 {AI_MAX_CHARS} 字
        </p>

        {rawLen > AI_MAX_CHARS && rawLen <= RAW_MAX_CHARS && (
          <div className="warn-box">
            当前简历共 {rawLen} 字，AI 抽取只会发送前 {AI_MAX_CHARS} 字给模型，超出的 {rawLen - AI_MAX_CHARS}{' '}
            字不会发送；本地仍会保存（上限 {RAW_MAX_CHARS} 字）。
          </div>
        )}
        {rawLen > RAW_MAX_CHARS && (
          <div className="warn-box bad">
            简历文本超过本地保存上限 {RAW_MAX_CHARS} 字，请精简后再抽取或保存。
          </div>
        )}

        <p className="hint">
          AI 抽取会将文本发送给当前配置的服务商（DeepSeek / 豆包）；本地只保存解析文本与结构化信息，不保存简历原件。
        </p>

        <div className="actions">
          <button
            className="btn primary"
            onClick={runExtract}
            disabled={extracting || !aiEnabled || !draft.rawText.trim() || rawLen > RAW_MAX_CHARS}
          >
            {extracting ? 'AI 正在抽取…' : 'AI 抽取信息'}
          </button>
          {!extractProfile && (
            <button
              className="btn"
              onClick={manualFill}
              disabled={extracting || !draft.rawText.trim() || rawLen > RAW_MAX_CHARS}
            >
              手动填写
            </button>
          )}
          {resumes.length > 0 && (
            <button className="btn ghost" onClick={cancelCreate} disabled={extracting || saving}>
              取消
            </button>
          )}
        </div>

        {extractMeta && (
          <p className="hint">
            使用模型：{extractMeta.model}
            {extractMeta.truncated
              ? ` · 已截取前 ${extractMeta.usedChars} 字送模型（共 ${extractMeta.totalChars} 字）`
              : ''}
          </p>
        )}

        {extractProfile && (
          <>
            <div className="resume-section">
              <label className="field">
                <span>简历名称</span>
                <input
                  value={extractName}
                  onChange={(e) => setExtractName(e.target.value)}
                  placeholder="留空使用候选人姓名或文件名"
                  maxLength={80}
                  spellCheck={false}
                />
              </label>
              <ProfileForm key={createFormKey} profile={extractProfile} onChange={setExtractProfile} />
            </div>
            <div className="actions">
              <button className="btn primary" onClick={saveCreate} disabled={saving || extracting}>
                {saving ? '保存中…' : '保存简历'}
              </button>
              <button
                className="btn ghost"
                onClick={() => {
                  setExtractProfile(null)
                  setExtractMeta(null)
                }}
                disabled={saving || extracting}
              >
                清除抽取结果
              </button>
            </div>
          </>
        )}
      </section>
    )
  }

  function renderDetail() {
    return (
      <>
        <section className="card">
          <div className="card-head">
            <h2>简历信息</h2>
            <span className="tags">
              <span className="tag">
                {detail.file_name || (detail.file_type === 'paste' ? '粘贴文本' : String(detail.file_type).toUpperCase())}
              </span>
              <span className="tag">更新于 {formatDateTime(detail.updated_at)}</span>
            </span>
          </div>

          <label className="field">
            <span>简历名称</span>
            <input
              value={detailName}
              onChange={(e) => setDetailName(e.target.value)}
              maxLength={80}
              spellCheck={false}
            />
          </label>

          <ProfileForm
            key={`detail-${detail.id}-${detailFormKey}`}
            profile={detailProfile}
            onChange={setDetailProfile}
          />

          <div className="actions">
            <button className="btn primary" onClick={saveDetail} disabled={saving}>
              {saving ? '保存中…' : '保存修改'}
            </button>
          </div>

          <details className="raw-details">
            <summary>查看解析出的原始文本（{detail.raw_text?.length || 0} 字）</summary>
            <pre className="stream">{detail.raw_text}</pre>
          </details>
        </section>

        <section className="card">
          <div className="card-head">
            <h2>JD 匹配分析</h2>
            <span className="tag">{matches.length} 条记录</span>
          </div>

          <label className="field">
            <span>粘贴岗位描述（JD）</span>
            <textarea
              rows={6}
              value={matchJdText}
              onChange={(e) => setMatchJdText(e.target.value)}
              placeholder="粘贴目标岗位的 JD，AI 会对比简历给出匹配度、优势、差距与准备建议"
              spellCheck={false}
            />
          </label>

          <div className="actions">
            <button className="btn primary" onClick={runMatch} disabled={matching || !aiEnabled}>
              {matching ? '分析中…' : '开始匹配分析'}
            </button>
            {matching && <span className="hint inline-hint">AI 正在对比简历与 JD，请稍候…</span>}
          </div>

          {viewingMatch && <MatchResult match={viewingMatch} />}

          {matches.length > 1 && (
            <div className="resume-section">
              <h3 className="subhead">历史匹配</h3>
              <ul className="q-list">
                {matches.map((item) => (
                  <li key={item.id} className="q-item">
                    <div className="q-head">
                      <span className="q-title">匹配度 {Math.round(Number(item.result?.score) || 0)}</span>
                      <span className="hint">
                        {formatDateTime(item.created_at)}
                        {item.ai_model ? ` · ${item.ai_model}` : ''}
                      </span>
                    </div>
                    <p className="q-body">{compactText(item.result?.summary) || '（无概述）'}</p>
                    <div className="actions">
                      <button className="btn ghost" onClick={() => setViewingMatch(item)}>
                        查看详情
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </>
    )
  }

  return (
    <main className="page wide">
      <header className="header">
        <h1>简历</h1>
        <p className="subtitle">
          上传或粘贴简历，由 AI 抽取结构化信息，用于针对性出题、JD 匹配与面试追问背景；本地只保存解析文本与结构化结果，不保存原件。
        </p>
      </header>

      {settings && !aiEnabled && (
        <p className="error">
          AI 总开关已关闭，无法使用简历抽取与 JD 匹配。请到 <NavLink to="/settings">设置</NavLink> 中开启。
        </p>
      )}
      {error && <p className="error">{error}</p>}
      {notice && <p className="feedback ok">{notice}</p>}

      <div className="resume-layout">
        <aside className="card resume-side">
          <div className="card-head">
            <h2>我的简历</h2>
            <span className="tag">{resumes.length} 份</span>
          </div>
          <div className="actions">
            <button className="btn primary" onClick={startCreate} disabled={extracting || matching}>
              新增简历
            </button>
          </div>

          {resumes.length === 0 ? (
            <p className="hint">还没有简历，上传或粘贴一份开始吧。</p>
          ) : (
            <ul className="resume-list">
              {resumes.map((item) => {
                const active = !creating && selectedId === item.id
                const role = item.profile?.basic?.targetRole
                const years = item.profile?.basic?.yearsOfExperience
                const typeLabel =
                  item.file_type === 'paste' ? '粘贴文本' : String(item.file_type || '').toUpperCase()
                return (
                  <li key={item.id} className={active ? 'resume-item active' : 'resume-item'}>
                    <button
                      className="resume-open"
                      onClick={() => selectResume(item.id)}
                      disabled={extracting || matching}
                    >
                      <strong>{item.name}</strong>
                      <em>
                        {[role, years].filter(Boolean).join(' · ') || typeLabel}
                      </em>
                      <span>{formatDateTime(item.updated_at)}</span>
                    </button>
                    <button
                      className="btn ghost resume-remove"
                      onClick={() => removeResume(item.id)}
                      disabled={extracting || matching}
                    >
                      删除
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </aside>

        <div className="resume-main">
          {creating ? (
            renderCreate()
          ) : detail ? (
            renderDetail()
          ) : (
            <section className="card">
              <p className="hint">选择左侧简历查看，或点击「新增简历」。</p>
            </section>
          )}
        </div>
      </div>
    </main>
  )
}
