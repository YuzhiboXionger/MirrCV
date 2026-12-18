import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

const SECURITY_ITEMS = [
  { key: 'contextIsolation', label: 'contextIsolation' },
  { key: 'nodeIntegration', label: 'nodeIntegration' },
  { key: 'sandbox', label: 'sandbox' }
]

export default function Home() {
  const [info, setInfo] = useState(null)
  const [latencyMs, setLatencyMs] = useState(null)
  const [error, setError] = useState('')
  const [current, setCurrent] = useState(null)

  useEffect(() => {
    if (!window.api) {
      setError('preload 未注入 window.api')
      return
    }
    const startedAt = performance.now()
    window.api
      .ping()
      .then((res) => {
        if (!res.ok) throw new Error(`${res.code}: ${res.message}`)
        setInfo(res.data)
        setLatencyMs(Math.round(performance.now() - startedAt))
      })
      .catch((err) => setError(err?.message || String(err)))

    window.api.sessions.current().then((res) => {
      if (res.ok) setCurrent(res.data)
    })
  }, [])

  return (
    <main className="page">
      <header className="header">
        <h1>MirrCV</h1>
        <p className="subtitle">v{info?.appVersion || '1.0.0'} · 本地模拟面试</p>
      </header>

      {current && (
        <section className="card resume-card">
          <div className="card-head">
            <h2>继续上次面试</h2>
            <span className="tag accent">进行中</span>
          </div>
          <p className="q-title">{current.title}</p>
          <p className="hint">
            已答 {current.items?.filter((item) => item.answer_text?.trim()).length || 0} /{' '}
            {current.items?.length || 0} 题
          </p>
          <div className="actions">
            <Link className="btn primary" to={`/interview/${current.id}`}>
              继续作答
            </Link>
          </div>
        </section>
      )}

      {error && <p className="error">IPC 调用失败：{error}</p>}

      {info && info.dbReady === false && (
        <section className="card">
          <div className="card-head">
            <h2>数据不可用</h2>
            <span className="tag bad">需要修复</span>
          </div>
          <p className="hint">{info.dbError || '数据库未能打开，可能已损坏。'}</p>
          <div className="actions">
            <Link className="btn primary" to="/settings">
              从备份还原
            </Link>
          </div>
        </section>
      )}

      {!info && !error && <p className="hint">正在读取运行环境…</p>}

      {info && (
        <div className="grid">
          <section className="card">
            <h2>运行环境</h2>
            <dl className="rows">
              <div className="row">
                <dt>应用版本</dt>
                <dd>{info.appVersion}</dd>
              </div>
              <div className="row">
                <dt>Electron</dt>
                <dd>{info.electron}</dd>
              </div>
              <div className="row">
                <dt>Chromium</dt>
                <dd>{info.chromium}</dd>
              </div>
              <div className="row">
                <dt>Node.js</dt>
                <dd>{info.node}</dd>
              </div>
              <div className="row">
                <dt>平台</dt>
                <dd>{info.platform}</dd>
              </div>
            </dl>
          </section>

          <section className="card">
            <h2>IPC 桥接</h2>
            <p className="status ok">接通正常</p>
            <p className="hint">往返耗时 {latencyMs} ms</p>
            <p className="hint">所有通道统一返回 {'{ ok, data }'} 或 {'{ ok:false, code, message }'}。</p>
          </section>

          <section className="card">
            <h2>安全基线</h2>
            <ul className="checklist">
              {SECURITY_ITEMS.map((item) => {
                const enabled = item.key === 'nodeIntegration' ? !info.security[item.key] : info.security[item.key]
                return (
                  <li key={item.key} className={enabled ? 'ok' : 'bad'}>
                    {item.label}
                    <span>{item.key === 'nodeIntegration' ? (enabled ? '已关闭' : '已开启') : enabled ? '已开启' : '已关闭'}</span>
                  </li>
                )
              })}
            </ul>
            <p className="hint">CSP、外链拦截、权限白名单（仅麦克风）已同时启用。</p>
          </section>
        </div>
      )}
    </main>
  )
}
