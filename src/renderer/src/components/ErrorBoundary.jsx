import React from 'react'

/**
 * 渲染层错误边界：任一页面渲染抛错时显示可恢复界面，而不是整窗白屏。
 * 上报内容只包含错误类型与堆栈，不含页面数据（题干 / 作答正文）。
 */
export default class ErrorBoundary extends React.Component {
  state = { error: null }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, info) {
    window.api?.log?.rendererError?.({
      message: String(error?.message || 'unknown').slice(0, 2000),
      stack: String(error?.stack || '').slice(0, 8000),
      componentStack: String(info?.componentStack || '').slice(0, 8000)
    })
  }

  render() {
    if (!this.state.error) return this.props.children

    return (
      <main className="page">
        <div className="error-fallback">
          <h1>界面遇到问题</h1>
          <p className="hint">
            数据已保存在本地，重新加载不会丢失。如果反复出现，请重启应用，或在设置页从备份还原。
          </p>
          <pre className="error-detail">{this.state.error?.message || '未知错误'}</pre>
          <div className="actions">
            <button className="btn primary" onClick={() => window.location.reload()}>
              重新加载
            </button>
          </div>
        </div>
      </main>
    )
  }
}
