import { NavLink, Route, Routes } from 'react-router-dom'
import Home from './pages/Home'
import Bank from './pages/Bank'
import Generate from './pages/Generate'
import Settings from './pages/Settings'

export default function App() {
  return (
    <div className="shell">
      <nav className="nav">
        <span className="brand">MirrCV</span>
        <NavLink to="/" end>
          概览
        </NavLink>
        <NavLink to="/bank">题库</NavLink>
        <NavLink to="/generate">AI 出题</NavLink>
        <NavLink to="/settings">设置</NavLink>
      </nav>

      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/bank" element={<Bank />} />
        <Route path="/generate" element={<Generate />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="*" element={<Home />} />
      </Routes>
    </div>
  )
}
