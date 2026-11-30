import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { BarList, LineChart, RadarChart } from '../components/charts'

const RANGES = [
  { value: '5', label: '近 5 场' },
  { value: '10', label: '近 10 场' },
  { value: '20', label: '近 20 场' },
  { value: 'all', label: '全部' }
]

function shortDate(iso) {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' })
}

export default function Stats() {
  const [range, setRange] = useState('10')
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!window.api) {
      setError('preload 未注入 window.api')
      return
    }
    let alive = true
    setLoading(true)
    setError('')

    window.api.stats.overview(range).then((res) => {
      if (!alive) return
      setLoading(false)
      if (!res.ok) {
        setError(res.message)
        return
      }
      setData(res.data)
    })

    return () => {
      alive = false
    }
  }, [range])

  const linePoints = (data?.sessions || [])
    .filter((session) => session.totalScore != null)
    .map((session) => ({
      label: shortDate(session.date),
      title: session.title,
      value: session.totalScore
    }))

  const radarAxes = (data?.radar?.dimensions || []).map((dimension) => ({
    name: dimension.name,
    value: dimension.average
  }))

  const tagItems = (data?.tags || []).map((item) => ({
    key: item.tag,
    label: item.tag,
    value: item.average,
    note: `${item.average} 分 · ${item.count} 题`
  }))

  const coverage = data?.coverage
  const coverageItems = (coverage?.practiced || []).map((item) => ({
    key: item.tag,
    label: item.tag,
    value: item.practiced,
    note: `${item.practiced} 次 · 题库 ${item.questions} 题`
  }))
  const coverageMax = Math.max(1, ...coverageItems.map((item) => item.value))

  return (
    <main className="page wide">
      <header className="header">
        <h1>统计</h1>
        <p className="subtitle">基于已结束面试的自评与 AI 评分，范围切换后所有图表同步刷新</p>
      </header>

      <section className="card">
        <div className="card-head">
          <h2>统计范围</h2>
          <span className="tag">{data ? `${data.totals.sessionCount} 场已结束` : '读取中'}</span>
        </div>
        <div className="chip-row">
          {RANGES.map((item) => (
            <button
              key={item.value}
              className={range === item.value ? 'chip active' : 'chip'}
              onClick={() => setRange(item.value)}
              disabled={loading}
            >
              {item.label}
            </button>
          ))}
        </div>

        {data && (
          <p className="hint">
            范围平均总分 {data.totals.averageTotalScore == null ? '—' : data.totals.averageTotalScore} · 已答{' '}
            {data.totals.answeredItems} 题 · 其中 AI 评分 {data.totals.aiScoredItems} 题
          </p>
        )}
      </section>

      {error && <p className="error">{error}</p>}
      {loading && !data && <p className="hint">正在汇总统计数据…</p>}

      {data && (
        <>
          <section className="card">
            <div className="card-head">
              <h2>总分趋势</h2>
              <span className="tag">{linePoints.length} 个有效成绩</span>
            </div>
            {linePoints.length ? (
              <LineChart points={linePoints} />
            ) : (
              <p className="hint">范围内还没有带自评总分的已结束面试。</p>
            )}
          </section>

          <div className="stats-grid">
            <section className="card">
              <div className="card-head">
                <h2>维度雷达</h2>
                <span className="tag">满分 25 / 维</span>
              </div>
              {data.radar.sampleCount ? (
                <>
                  <RadarChart axes={radarAxes} max={data.radar.max} />
                  <p className="hint">基于 {data.radar.sampleCount} 道题的 AI 评分取平均。</p>
                </>
              ) : (
                <p className="hint">范围内还没有 AI 评分记录，先到复盘页给作答打分。</p>
              )}
            </section>

            <section className="card">
              <div className="card-head">
                <h2>标签平均分</h2>
                <span className="tag">AI 分优先，其次自评</span>
              </div>
              <BarList
                items={tagItems}
                max={100}
                emptyText="还没有可用于统计的评分记录。"
              />
            </section>
          </div>

          <section className="card">
            <div className="card-head">
              <h2>高频失分点 Top 5</h2>
              <span className="tag">来自 AI 评分的差距项</span>
            </div>
            {data.gaps.length ? (
              <ol className="gap-list">
                {data.gaps.map((item) => (
                  <li key={item.text}>
                    <span className="gap-count">{item.count} 次</span>
                    <span className="gap-text">{item.text}</span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="hint">暂无 AI 评分差距记录。</p>
            )}
          </section>

          <section className="card">
            <div className="card-head">
              <h2>题库标签覆盖率</h2>
              <span className="tag">
                {coverage?.covered || 0} / {coverage?.totalTags || 0} 个标签练过
              </span>
            </div>

            <div className="stats-grid">
              <div>
                <h3 className="subhead">练得多的标签</h3>
                <BarList items={coverageItems} max={coverageMax} emptyText="还没有练习过的标签。" />
              </div>
              <div>
                <h3 className="subhead">还没练过的标签</h3>
                {(coverage?.never || []).length ? (
                  <div className="tag-list">
                    {coverage.never.map((item) => (
                      <span key={item.tag} className="tag-pill">
                        {item.tag}
                        <em>{item.questions}</em>
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="hint">所有题库标签都已覆盖。</p>
                )}
              </div>
            </div>
          </section>

          {data.totals.sessionCount === 0 && (
            <p className="hint">
              还没有已结束的面试，先完成一场再来看统计。可以去 <Link to="/interview">面试</Link> 组卷。
            </p>
          )}
        </>
      )}
    </main>
  )
}
