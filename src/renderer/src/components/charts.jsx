/** 轻量 SVG 图表：不引入图表库，配色跟随 CSS 变量，暗色模式自动适配 */

export function LineChart({ points, max = 100 }) {
  if (!points.length) return null

  const width = 720
  const height = 240
  const pad = { top: 18, right: 18, bottom: 30, left: 38 }
  const innerW = width - pad.left - pad.right
  const innerH = height - pad.top - pad.bottom

  const x = (index) =>
    points.length === 1 ? pad.left + innerW / 2 : pad.left + (index * innerW) / (points.length - 1)
  const y = (value) => pad.top + innerH - (Math.min(max, Math.max(0, value)) / max) * innerH

  const path = points
    .map((point, index) => `${index === 0 ? 'M' : 'L'}${x(index).toFixed(1)},${y(point.value).toFixed(1)}`)
    .join(' ')
  const gridValues = [0, 25, 50, 75, 100]
  const labelStep = Math.ceil(points.length / 6)
  const showValues = points.length <= 12

  return (
    <svg className="chart-svg" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="总分趋势">
      {gridValues.map((value) => (
        <g key={value}>
          <line
            className="chart-grid"
            x1={pad.left}
            x2={width - pad.right}
            y1={y(value)}
            y2={y(value)}
          />
          <text className="chart-axis-label" x={pad.left - 8} y={y(value) + 4} textAnchor="end">
            {value}
          </text>
        </g>
      ))}

      <path className="chart-line" d={path} />

      {points.map((point, index) => (
        <g key={`${point.label}-${index}`}>
          <circle
            className="chart-dot"
            cx={x(index)}
            cy={y(point.value)}
            r={4}
          >
            <title>{`${point.title || point.label} · ${point.value} 分`}</title>
          </circle>
          {showValues && (
            <text className="chart-value" x={x(index)} y={y(point.value) - 10} textAnchor="middle">
              {point.value}
            </text>
          )}
          {(index % labelStep === 0 || index === points.length - 1) && (
            <text className="chart-axis-label" x={x(index)} y={height - 10} textAnchor="middle">
              {point.label}
            </text>
          )}
        </g>
      ))}
    </svg>
  )
}

export function RadarChart({ axes, max = 25 }) {
  if (!axes.length) return null

  const size = 320
  const center = size / 2
  const radius = center - 64
  const angle = (index) => (Math.PI * 2 * index) / axes.length - Math.PI / 2
  const point = (index, ratio) => [
    center + Math.cos(angle(index)) * radius * ratio,
    center + Math.sin(angle(index)) * radius * ratio
  ]
  const polygon = (ratioList) =>
    ratioList
      .map((ratio, index) => point(index, ratio).map((value) => value.toFixed(1)).join(','))
      .join(' ')

  return (
    <svg className="chart-svg radar-svg" viewBox={`0 0 ${size} ${size}`} role="img" aria-label="维度雷达">
      {[0.25, 0.5, 0.75, 1].map((ratio) => (
        <polygon
          key={ratio}
          className="chart-grid radar-grid"
          points={polygon(axes.map(() => ratio))}
        />
      ))}

      {axes.map((axis, index) => {
        const [x, y] = point(index, 1)
        return (
          <line
            key={axis.name}
            className="chart-grid"
            x1={center}
            y1={center}
            x2={x}
            y2={y}
          />
        )
      })}

      <polygon
        className="radar-area"
        points={polygon(axes.map((axis) => Math.min(1, Math.max(0, axis.value / max))))}
      />

      {axes.map((axis, index) => {
        const ratio = Math.min(1, Math.max(0, axis.value / max))
        const [x, y] = point(index, ratio)
        return <circle key={`${axis.name}-dot`} className="chart-dot" cx={x} cy={y} r={3.5} />
      })}

      {axes.map((axis, index) => {
        const [x, y] = point(index, 1.18)
        return (
          <text key={`${axis.name}-label`} className="radar-label" x={x} y={y + 4} textAnchor="middle">
            {axis.name}
            <tspan className="radar-label-score" dx="4">
              {axis.value}
            </tspan>
          </text>
        )
      })}
    </svg>
  )
}

/** 横向条形列表：value / max 决定长度，note 显示在右侧 */
export function BarList({ items, max, emptyText = '暂无数据' }) {
  if (!items.length) return <p className="hint">{emptyText}</p>
  const safeMax = max > 0 ? max : 1

  return (
    <ul className="bar-list">
      {items.map((item) => (
        <li key={item.key} className="bar-item">
          <span className="bar-label" title={item.label}>
            {item.label}
          </span>
          <span className="bar-track">
            <span
              className="bar-fill"
              style={{ width: `${Math.max(2, (item.value / safeMax) * 100)}%` }}
            />
          </span>
          <span className="bar-value">{item.note ?? item.value}</span>
        </li>
      ))}
    </ul>
  )
}
