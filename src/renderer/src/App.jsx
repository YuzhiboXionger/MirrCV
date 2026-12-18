import { useEffect, useState } from 'react'
import { NavLink, Route, Routes } from 'react-router-dom'
import { applyTheme } from './lib/theme'
import Home from './pages/Home'
import Bank from './pages/Bank'
import Generate from './pages/Generate'
import Resume from './pages/Resume'
import Interview from './pages/Interview'
import InterviewRoom from './pages/InterviewRoom'
import Plans from './pages/Plans'
import Review from './pages/Review'
import Settings from './pages/Settings'
import Stats from './pages/Stats'

function FirstRunGuide({ paths, onClose }) {
  const [opening, setOpening] = useState(false)

  async function openDataDir() {
    setOpening(true)
    await window.api.settings.openDataDir()
    setOpening(false)
  }

  return (
    <div className="guide-backdrop" role="dialog" aria-modal="true" aria-labelledby="guide-title">
      <div className="guide-dialog">
        <h2 id="guide-title">欢迎使用 MirrCV</h2>
        <p className="hint">本地优先的模拟面试工具，先花一分钟了解数据与隐私边界。</p>

        <ul className="guide-list">
          <li>
            <strong>数据都在本机</strong>
            <span>面试记录、题库与设置保存在 {paths?.dataDir || '应用数据目录'}，不会上传到任何服务器。</span>
          </li>
          <li>
            <strong>AI 出题与追问</strong>
            <span>
              仅在你主动点击时，把题干与作答发送给设置中所选的服务商（DeepSeek / 豆包）；API Key 用系统加密后保存在本机。
            </span>
          </li>
          <li>
            <strong>语音作答</strong>
            <span>麦克风音频只在内存中分帧识别，不写音频文件；只有识别出的文本会作为作答保存。</span>
          </li>
          <li>
            <strong>备份由你掌握</strong>
            <span>设置页可随时导出 zip 备份；卸载应用默认保留数据目录，方便升级或重装后继续使用。</span>
          </li>
        </ul>

        <div className="actions">
          <button className="btn" onClick={openDataDir} disabled={opening}>
            打开数据目录
          </button>
          <button className="btn primary" onClick={onClose}>
            我知道了
          </button>
        </div>
      </div>
    </div>
  )
}

export default function App() {
  const [guide, setGuide] = useState(null)

  useEffect(() => {
    if (!window.api) return
    let alive = true

    window.api.settings.load().then((res) => {
      if (!alive || !res.ok) return
      applyTheme(res.data.settings.theme)
      if (res.data.settings.guideSeen !== 'true') setGuide({ paths: res.data.paths })
    })

    return () => {
      alive = false
    }
  }, [])

  async function closeGuide() {
    setGuide(null)
    await window.api.settings.set('guideSeen', 'true')
  }

  return (
    <div className="shell">
      <nav className="nav">
        <span className="brand">MirrCV</span>
        <NavLink to="/" end>
          概览
        </NavLink>
        <NavLink to="/bank">题库</NavLink>
        <NavLink to="/resume">简历</NavLink>
        <NavLink to="/generate">AI 出题</NavLink>
        <NavLink to="/interview">面试</NavLink>
        <NavLink to="/plans">计划</NavLink>
        <NavLink to="/stats">统计</NavLink>
        <NavLink to="/settings">设置</NavLink>
      </nav>

      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/bank" element={<Bank />} />
        <Route path="/resume" element={<Resume />} />
        <Route path="/generate" element={<Generate />} />
        <Route path="/interview" element={<Interview />} />
        <Route path="/interview/:id" element={<InterviewRoom />} />
        <Route path="/review/:id" element={<Review />} />
        <Route path="/plans" element={<Plans />} />
        <Route path="/stats" element={<Stats />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="*" element={<Home />} />
      </Routes>

      {guide && <FirstRunGuide paths={guide.paths} onClose={closeGuide} />}
    </div>
  )
}
