import { NavLink, Route, Routes } from 'react-router-dom'
import Home from './pages/Home'
import Settings from './pages/Settings'

export default function App() {
  return (
    <div className="shell">
      <nav className="nav">
        <span className="brand">MirrCV</span>
        <NavLink to="/" end>
          概览
        </NavLink>
        <NavLink to="/settings">设置</NavLink>
      </nav>

      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="*" element={<Home />} />
      </Routes>
    </div>
  )
}
