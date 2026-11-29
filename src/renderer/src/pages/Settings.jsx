import { useEffect, useState } from 'react'

const PROVIDERS = [
  { id: 'deepseek', label: 'DeepSeek', baseUrlHint: 'https://api.deepseek.com/v1', modelHint: 'deepseek-chat' },
  { id: 'doubao', label: '豆包（方舟）', baseUrlHint: 'https://ark.cn-beijing.volces.com/api/v3', modelHint: 'ep-xxxxxxxx 或模型名' }
]

function ProviderCard({ meta, settings, secret, onSecretChange }) {
  const [baseUrl, setBaseUrl] = useState(settings[`${meta.id}.baseUrl`] ?? '')
  const [model, setModel] = useState(settings[`${meta.id}.model`] ?? '')
  const [apiKey, setApiKey] = useState('')
  const [feedback, setFeedback] = useState(null)
  const [busy, setBusy] = useState(false)

  async function run(task, successText) {
    setBusy(true)
    setFeedback(null)
    const res = await task()
    setBusy(false)
    setFeedback({ type: res.ok ? 'ok' : 'bad', text: res.ok ? successText : res.message })
  }

  const saveConfig = () =>
    run(async () => {
      for (const [key, value] of [
        [`${meta.id}.baseUrl`, baseUrl.trim()],
        [`${meta.id}.model`, model.trim()]
      ]) {
        const res = await window.api.settings.set(key, value)
        if (!res.ok) return res
      }
      return { ok: true }
    }, '配置已保存')

  const saveKey = () =>
    run(async () => {
      if (!apiKey.trim()) return { ok: false, message: '请先粘贴 API Key' }
      const res = await window.api.secrets.set(meta.id, apiKey.trim())
      if (res.ok) {
        onSecretChange(res.data)
        setApiKey('')
      }
      return res
    }, 'API Key 已加密保存')

  const clearKey = () =>
    run(async () => {
      const res = await window.api.secrets.clear(meta.id)
      if (res.ok) onSecretChange(res.data)
      return res
    }, 'API Key 已清除')

  return (
    <section className="card">
      <header className="card-head">
        <h2>{meta.label}</h2>
        <span className={secret.configured ? 'tag ok' : 'tag'}>
          {secret.configured ? `已配置 ${secret.masked}` : '未配置'}
        </span>
      </header>

      <label className="field">
        <span>Base URL</span>
        <input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder={meta.baseUrlHint} spellCheck={false} />
      </label>

      <label className="field">
        <span>默认模型</span>
        <input value={model} onChange={(e) => setModel(e.target.value)} placeholder={meta.modelHint} spellCheck={false} />
      </label>

      <div className="actions">
        <button className="btn" onClick={saveConfig} disabled={busy}>
          保存配置
        </button>
      </div>

      <label className="field">
        <span>API Key</span>
        <input
          type="password"
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
          placeholder={secret.configured ? '已保存，留空则不变' : '粘贴 API Key'}
          spellCheck={false}
          autoComplete="off"
        />
      </label>

      <div className="actions">
        <button className="btn primary" onClick={saveKey} disabled={busy || !apiKey.trim()}>
          {secret.configured ? '替换 API Key' : '保存 API Key'}
        </button>
        {secret.configured && (
          <button className="btn ghost" onClick={clearKey} disabled={busy}>
            清除
          </button>
        )}
      </div>

      <p className="hint">
        Key 用系统加密服务（Windows DPAPI）加密后保存在本机，界面与数据库都读不到明文；连接测试与出题在 v0.3 接入。
      </p>

      {feedback && <p className={`feedback ${feedback.type}`}>{feedback.text}</p>}
    </section>
  )
}

function SwitchRow({ label, description, checked, onChange }) {
  return (
    <label className="switch-row">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <strong>{label}</strong>
        <em>{description}</em>
      </span>
    </label>
  )
}

export default function Settings() {
  const [settings, setSettings] = useState(null)
  const [secrets, setSecrets] = useState(null)
  const [paths, setPaths] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    if (!window.api) {
      setError('preload 未注入 window.api')
      return
    }
    window.api.settings.load().then((res) => {
      if (!res.ok) {
        setError(`${res.code}: ${res.message}`)
        return
      }
      setSettings(res.data.settings)
      setSecrets(res.data.secrets)
      setPaths(res.data.paths)
    })
  }, [])

  async function updateSetting(key, value) {
    const previous = settings[key]
    setSettings((s) => ({ ...s, [key]: value }))
    const res = await window.api.settings.set(key, value)
    if (!res.ok) {
      setSettings((s) => ({ ...s, [key]: previous }))
      setError(`保存失败：${res.message}`)
    }
  }

  async function openDataDir() {
    const res = await window.api.settings.openDataDir()
    setNotice(res.ok ? `已打开：${res.data}` : `打开失败：${res.message}`)
  }

  if (error) return <main className="page"><p className="error">{error}</p></main>
  if (!settings) return <main className="page"><p className="hint">正在读取设置…</p></main>

  return (
    <main className="page">
      <header className="header">
        <h1>设置</h1>
        <p className="subtitle">修改后立即写入本地数据库，重启不丢失</p>
      </header>

      <section className="card">
        <h2>数据目录</h2>
        <dl className="rows">
          <div className="row">
            <dt>根目录</dt>
            <dd className="path">{paths.dataDir}</dd>
          </div>
          <div className="row">
            <dt>数据库</dt>
            <dd className="path">{paths.dbFile}</dd>
          </div>
        </dl>
        <div className="actions">
          <button className="btn" onClick={openDataDir}>
            打开数据目录
          </button>
        </div>
        {notice && <p className="hint">{notice}</p>}
      </section>

      <section className="card">
        <h2>通用</h2>

        <label className="field">
          <span>主题</span>
          <select value={settings.theme} onChange={(e) => updateSetting('theme', e.target.value)}>
            <option value="system">跟随系统</option>
            <option value="light">浅色</option>
            <option value="dark">深色</option>
          </select>
        </label>
        <p className="hint">主题目前只保存偏好，实际换肤在 v0.9 落地。</p>

        <SwitchRow
          label="AI 总开关"
          description="关闭后不发起任何外部 AI 请求，应用退化为纯本地工具"
          checked={settings.aiEnabled === 'true'}
          onChange={(checked) => updateSetting('aiEnabled', String(checked))}
        />

        <SwitchRow
          label="语音作答"
          description="开启后可在面试中用麦克风作答，音频不落盘"
          checked={settings.voiceEnabled === 'true'}
          onChange={(checked) => updateSetting('voiceEnabled', String(checked))}
        />
        <p className="hint">这两个开关在 v0.2 只保存取值，实际拦截与录音在 v0.3 / v0.7 生效。</p>
      </section>

      <div className="section-title">
        <h2>AI Provider</h2>
        <p className="hint">两家均走 OpenAI 兼容协议，可只配其中一家；Base URL 与模型名可随时修改。</p>
      </div>

      {PROVIDERS.map((meta) => (
        <ProviderCard
          key={meta.id}
          meta={meta}
          settings={settings}
          secret={secrets[meta.id]}
          onSecretChange={setSecrets}
        />
      ))}
    </main>
  )
}
