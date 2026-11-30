import { useEffect, useState } from 'react'
import { formatDateTime } from '../lib/format'
import { applyTheme } from '../lib/theme'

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

  const testConnection = async () => {
    setBusy(true)
    setFeedback(null)
    const res = await window.api.ai.testConnection({
      provider: meta.id,
      baseUrl: baseUrl.trim() || undefined,
      model: model.trim() || undefined
    })
    setBusy(false)
    if (res.ok) {
      setFeedback({
        type: 'ok',
        text: `连通正常 · ${res.data.model} · 耗时 ${res.data.latencyMs} ms`
      })
    } else {
      setFeedback({ type: 'bad', text: res.message })
    }
  }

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
        <button className="btn" onClick={testConnection} disabled={busy}>
          连接测试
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
        连接测试会用当前输入框里的 Base URL / 模型与已保存的 Key 发起一次最小请求；Key 用系统加密服务（Windows
        DPAPI）加密后保存在本机，界面与数据库都读不到明文。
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

const ASR_RESOURCES = [
  { value: 'volc.seedasr.sauc.duration', label: '豆包流式语音识别 2.0 · 小时版' },
  { value: 'volc.seedasr.sauc.concurrent', label: '豆包流式语音识别 2.0 · 并发版' },
  { value: 'volc.bigasr.sauc.duration', label: '豆包流式语音识别 1.0 · 小时版' },
  { value: 'volc.bigasr.sauc.concurrent', label: '豆包流式语音识别 1.0 · 并发版' }
]

function VoiceCard({ settings, secret, onSecretChange }) {
  const [resourceId, setResourceId] = useState(settings['doubao.asr.resourceId'] ?? ASR_RESOURCES[0].value)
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
      const res = await window.api.settings.set('doubao.asr.resourceId', resourceId)
      return res.ok ? { ok: true } : res
    }, '语音配置已保存')

  const testConnection = async () => {
    setBusy(true)
    setFeedback(null)
    const res = await window.api.voice.test({ resourceId })
    setBusy(false)
    if (res.ok) {
      setFeedback({
        type: 'ok',
        text: `连通正常 · 耗时 ${res.data.latencyMs} ms · ${res.data.resourceId}`
      })
    } else {
      setFeedback({ type: 'bad', text: res.message })
    }
  }

  const saveKey = () =>
    run(async () => {
      if (!apiKey.trim()) return { ok: false, message: '请先粘贴 API Key' }
      const res = await window.api.secrets.set('doubaoAsr', apiKey.trim())
      if (res.ok) {
        onSecretChange(res.data)
        setApiKey('')
      }
      return res
    }, 'API Key 已加密保存')

  const clearKey = () =>
    run(async () => {
      const res = await window.api.secrets.clear('doubaoAsr')
      if (res.ok) onSecretChange(res.data)
      return res
    }, 'API Key 已清除')

  return (
    <section className="card">
      <header className="card-head">
        <h2>语音识别（豆包）</h2>
        <span className={secret?.configured ? 'tag ok' : 'tag'}>
          {secret?.configured ? `已配置 ${secret.masked}` : '未配置'}
        </span>
      </header>

      <label className="field">
        <span>模型版本 / 计费方式</span>
        <select value={resourceId} onChange={(e) => setResourceId(e.target.value)}>
          {ASR_RESOURCES.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
      </label>

      <div className="actions">
        <button className="btn" onClick={saveConfig} disabled={busy}>
          保存配置
        </button>
        <button className="btn" onClick={testConnection} disabled={busy || !secret?.configured}>
          连接测试
        </button>
      </div>

      <label className="field">
        <span>API Key</span>
        <input
          type="password"
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
          placeholder={secret?.configured ? '已保存，留空则不变' : '粘贴新版控制台「API Key 管理」中的 Key'}
          spellCheck={false}
          autoComplete="off"
        />
      </label>

      <div className="actions">
        <button className="btn primary" onClick={saveKey} disabled={busy || !apiKey.trim()}>
          {secret?.configured ? '替换 API Key' : '保存 API Key'}
        </button>
        {secret?.configured && (
          <button className="btn ghost" onClick={clearKey} disabled={busy}>
            清除
          </button>
        )}
      </div>

      <p className="hint">
        使用新版控制台 API Key 鉴权，接入豆包流式语音识别 2.0（bigmodel_async）。麦克风音频在内存中重采样为 16kHz /
        16bit / 单声道后直接发送，不写任何音频文件；识别文本只保存最终结果。需先在上方打开「语音作答」开关。
      </p>

      {feedback && <p className={`feedback ${feedback.type}`}>{feedback.text}</p>}
    </section>
  )
}

function formatSize(bytes) {
  if (!bytes) return '0 B'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

function BackupCard({ settings }) {
  const [status, setStatus] = useState(null)
  const [preview, setPreview] = useState(null)
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState(null)

  async function refresh() {
    const res = await window.api.backup.status()
    if (res.ok) setStatus(res.data)
  }

  useEffect(() => {
    refresh()
  }, [])

  const exportFile = async () => {
    setBusy(true)
    setFeedback(null)
    const res = await window.api.backup.export()
    setBusy(false)
    if (!res.ok) {
      setFeedback({ type: 'bad', text: res.message })
      return
    }
    if (res.data.canceled) return
    setFeedback({ type: 'ok', text: `已导出：${res.data.filePath}` })
  }

  const chooseImport = async () => {
    setFeedback(null)
    setBusy(true)
    const res = await window.api.backup.chooseImport()
    setBusy(false)
    if (!res.ok) {
      setFeedback({ type: 'bad', text: res.message })
      return
    }
    if (!res.data.canceled) setPreview(res.data)
  }

  const confirmRestore = async () => {
    setBusy(true)
    setFeedback(null)
    const res = await window.api.backup.restore()
    setBusy(false)
    if (!res.ok) {
      setFeedback({ type: 'bad', text: res.message })
      return
    }
    setPreview(null)
    setFeedback({ type: 'ok', text: '还原完成，正在刷新界面…' })
    setTimeout(() => window.location.reload(), 800)
  }

  const toggleAuto = async (checked) => {
    setBusy(true)
    setFeedback(null)
    const res = await window.api.settings.set('autoBackup', String(checked))
    setBusy(false)
    if (!res.ok) {
      setFeedback({ type: 'bad', text: res.message })
      return
    }
    await refresh()
    setFeedback({
      type: 'ok',
      text: checked ? '已开启：每周首次启动自动备份一次，保留最近 5 份' : '已关闭每周自动备份'
    })
  }

  const dbReady = status?.dbReady !== false
  // 以备份状态里的实时值为准：settings 是页面加载时的快照，切换后会过期
  const autoBackup = (status?.autoBackup ?? settings?.autoBackup) === 'true'

  return (
    <section className="card backup-card">
      <header className="card-head">
        <h2>备份与还原</h2>
        <span className={dbReady ? 'tag ok' : 'tag bad'}>{dbReady ? '数据库正常' : '数据库不可用'}</span>
      </header>

      <dl className="rows">
        <div className="row">
          <dt>数据目录</dt>
          <dd className="path">{status?.dataDir || '读取中…'}</dd>
        </div>
        <div className="row">
          <dt>最近自动备份</dt>
          <dd>{status?.lastAutoBackupAt ? formatDateTime(status.lastAutoBackupAt) : '尚未执行'}</dd>
        </div>
      </dl>

      {!dbReady && (
        <p className="feedback bad">
          数据库未能打开：{status?.dbError || '未知原因'}。可直接选择备份文件还原，无需先修好数据库。
        </p>
      )}

      <div className="actions">
        <button className="btn primary" onClick={exportFile} disabled={busy || !dbReady}>
          导出备份
        </button>
        <button className="btn" onClick={chooseImport} disabled={busy}>
          从备份还原
        </button>
        <button className="btn ghost" onClick={refresh} disabled={busy}>
          刷新状态
        </button>
      </div>

      <SwitchRow
        label="每周自动备份"
        description="启动时检查，距上次超过 7 天则自动导出一份到 userData/backups，仅保留最近 5 份"
        checked={autoBackup}
        onChange={toggleAuto}
      />

      {preview && (
        <div className="backup-preview">
          <h3>待还原备份</h3>
          <dl className="rows">
            <div className="row">
              <dt>文件</dt>
              <dd className="path">{preview.fileName}</dd>
            </div>
            <div className="row">
              <dt>导出版本</dt>
              <dd>
                v{preview.appVersion} · 数据结构 v{preview.schemaVersion}
              </dd>
            </div>
            <div className="row">
              <dt>导出时间</dt>
              <dd>{preview.exportedAt ? formatDateTime(preview.exportedAt) : '未知'}</dd>
            </div>
            <div className="row">
              <dt>数据量</dt>
              <dd>
                {preview.counts.sessions ?? 0} 场面试 · {preview.counts.questions ?? 0} 道题
              </dd>
            </div>
          </dl>
          {preview.warning && <p className="feedback bad">{preview.warning}</p>}
          <p className="hint">还原会覆盖当前数据库（含面试记录、题库与设置），确认前请先导出当前数据。</p>
          <div className="actions">
            <button className="btn primary" onClick={confirmRestore} disabled={busy}>
              {busy ? '还原中…' : '覆盖并还原'}
            </button>
            <button className="btn ghost" onClick={() => setPreview(null)} disabled={busy}>
              取消
            </button>
          </div>
        </div>
      )}

      {status?.backups?.length > 0 && (
        <div className="backup-list">
          <h3>自动备份文件</h3>
          <ul>
            {status.backups.map((backup) => (
              <li key={backup.name}>
                <span className="path">{backup.name}</span>
                <span className="hint">
                  {formatDateTime(backup.mtime)} · {formatSize(backup.size)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {feedback && <p className={`feedback ${feedback.type}`}>{feedback.text}</p>}
    </section>
  )
}

export default function Settings() {
  const [settings, setSettings] = useState(null)
  const [secrets, setSecrets] = useState(null)
  const [paths, setPaths] = useState(null)
  const [appVersion, setAppVersion] = useState('')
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
      applyTheme(res.data.settings.theme)
    })
    window.api.ping().then((res) => {
      if (res.ok) setAppVersion(res.data.appVersion)
    })
  }, [])

  async function updateSetting(key, value) {
    const previous = settings[key]
    setSettings((s) => ({ ...s, [key]: value }))
    if (key === 'theme') applyTheme(value)
    const res = await window.api.settings.set(key, value)
    if (!res.ok) {
      setSettings((s) => ({ ...s, [key]: previous }))
      if (key === 'theme') applyTheme(previous)
      setError(`保存失败：${res.message}`)
    }
  }

  async function openDataDir() {
    const res = await window.api.settings.openDataDir()
    setNotice(res.ok ? `已打开：${res.data}` : `打开失败：${res.message}`)
  }

  return (
    <main className="page">
      <header className="header">
        <h1>设置</h1>
        <p className="subtitle">修改后立即写入本地数据库，重启不丢失</p>
      </header>

      {error && <p className="error">{error}</p>}

      <BackupCard settings={settings} />

      {!settings && <p className="hint">正在读取设置…</p>}

      {settings && (
        <>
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
        <p className="hint">「跟随系统」会随系统深浅色实时切换，选择浅色 / 深色后固定不变。</p>

        <label className="field">
          <span>默认 Provider</span>
          <select value={settings.defaultProvider} onChange={(e) => updateSetting('defaultProvider', e.target.value)}>
            <option value="deepseek">DeepSeek</option>
            <option value="doubao">豆包（方舟）</option>
          </select>
        </label>
        <p className="hint">AI 出题默认使用该 Provider，可在出题时临时切换的入口留到后续版本。</p>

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
        <p className="hint">AI 总开关关闭后出题、追问、评分都会被拦截；语音开关关闭后面试页不能启动语音作答。</p>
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

      <div className="section-title">
        <h2>语音识别</h2>
        <p className="hint">用于面试中的语音作答，与方舟模型 Key 分开配置；不配置时键盘作答不受影响。</p>
      </div>

      <VoiceCard settings={settings} secret={secrets.doubaoAsr} onSecretChange={setSecrets} />

      <section className="card about-card">
        <h2>关于</h2>
        <dl className="rows">
          <div className="row">
            <dt>版本</dt>
            <dd>v{appVersion || '—'}</dd>
          </div>
          <div className="row">
            <dt>数据目录</dt>
            <dd className="path">{paths.dataDir}</dd>
          </div>
          <div className="row">
            <dt>数据库</dt>
            <dd className="path">{paths.dbFile}</dd>
          </div>
          <div className="row">
            <dt>日志目录</dt>
            <dd className="path">{paths.logsDir}</dd>
          </div>
        </dl>

        <div className="about-block">
          <h3>第三方服务</h3>
          <ul>
            <li>DeepSeek：AI 出题、追问与评分，仅在启用并配置 Key 后调用</li>
            <li>豆包 · 方舟：AI 出题、追问与评分，同上</li>
            <li>豆包 · 流式语音识别：语音作答，音频只在内存中处理</li>
          </ul>
        </div>

        <div className="about-block">
          <h3>数据与卸载</h3>
          <p className="hint">
            卸载应用默认保留数据目录（含数据库与自动备份），重新安装后可直接继续使用；需要彻底清理时手动删除上述目录。
          </p>
        </div>

        <p className="hint">日志只记录错误堆栈与 AI 调用耗时 / token 数，不包含题目与答案正文。</p>
      </section>
        </>
      )}
    </main>
  )
}
