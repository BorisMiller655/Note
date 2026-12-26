// Заметка-график: строит y=f(x) по математическому выражению (свой парсер)

import { useMemo, useState } from 'react'
import { compile } from '../lib/math.js'
import { renderNoteText } from './TextEditor.jsx'

const W = 900, H = 460, PAD = 46

export function ChartEditor({ content, onChange }) {
  let data
  try { data = JSON.parse(content) } catch { data = {} }
  const fnSrc = data.fn ?? 'sin(x)'
  const min = data.min ?? -6.28
  const max = data.max ?? 6.28

  const [err, setErr] = useState(null)

  const { path, pts, yMin, yMax } = useMemo(() => {
    try {
      const f = compile(fnSrc)
      setErr(null)
      const N = 400
      const ys = []
      for (let i = 0; i <= N; i++) {
        const x = min + (max - min) * i / N
        let y = f(x)
        if (!Number.isFinite(y)) y = NaN
        ys.push(y)
      }
      const finite = ys.filter(Number.isFinite)
      let lo = finite.length ? Math.min(...finite) : -1
      let hi = finite.length ? Math.max(...finite) : 1
      if (hi - lo < 1e-9) { lo -= 1; hi += 1 }
      const sx = (x) => PAD + (x - min) / (max - min) * (W - 2 * PAD)
      const sy = (y) => H - PAD - (y - lo) / (hi - lo) * (H - 2 * PAD)
      let d = ''
      let pen = false
      for (let i = 0; i <= N; i++) {
        const x = min + (max - min) * i / N
        const y = ys[i]
        if (!Number.isFinite(y) || Math.abs(y) > 1e7) { pen = false; continue }
        d += (pen ? 'L' : 'M') + sx(x).toFixed(1) + ' ' + sy(y).toFixed(1) + ' '
        pen = true
      }
      return { path: d, pts: { sx, sy }, yMin: lo, yMax: hi }
    } catch (e) {
      setErr(e.message)
      return { path: '', yMin: -1, yMax: 1 }
    }
  }, [fnSrc, min, max])

  const patch = (p) => onChange(JSON.stringify({ ...data, ...p }))

  // сетка + оси
  const gridX = 10, gridY = 6
  const zeroY = Number.isFinite(pts?.sy) ? null : null

  return (
    <div className="chart-editor">
      <div className="chart-controls">
        <label className="field inline">
          <span>f(x) =</span>
          <input value={fnSrc} onChange={e => patch({ fn: e.target.value })} spellCheck={false}
            placeholder="например: x^3 - 3*x" />
        </label>
        <label className="field inline small"><span>x от</span>
          <input type="number" value={min} step="any" onChange={e => patch({ min: parseFloat(e.target.value) })} /></label>
        <label className="field inline small"><span>до</span>
          <input type="number" value={max} step="any" onChange={e => patch({ max: parseFloat(e.target.value) })} /></label>
      </div>
      {err && <div className="error-line">⚠ {err}</div>}
      <svg viewBox={`0 0 ${W} ${H}`} className="chart-svg">
        {/* сетка */}
        {Array.from({ length: gridX + 1 }, (_, i) => {
          const x = PAD + i * (W - 2 * PAD) / gridX
          const xv = min + (max - min) * i / gridX
          return (
            <g key={'x' + i}>
              <line x1={x} y1={PAD} x2={x} y2={H - PAD} className="c-grid" />
              <text x={x} y={H - PAD + 16} textAnchor="middle" className="c-tick">{fmt(xv)}</text>
            </g>
          )
        })}
        {Array.from({ length: gridY + 1 }, (_, i) => {
          const y = PAD + i * (H - 2 * PAD) / gridY
          const yv = yMax - (yMax - yMin) * i / gridY
          return (
            <g key={'y' + i}>
              <line x1={PAD} y1={y} x2={W - PAD} y2={y} className="c-grid" />
              <text x={PAD - 6} y={y + 4} textAnchor="end" className="c-tick">{fmt(yv)}</text>
            </g>
          )
        })}
        {/* ось y=0 */}
        {yMin < 0 && yMax > 0 && (
          <line x1={PAD} x2={W - PAD} y1={pts.sy(0)} y2={pts.sy(0)} className="c-axis" />
        )}
        <rect x={PAD} y={PAD} width={W - 2 * PAD} height={H - 2 * PAD} className="c-frame" />
        <path d={path} className="c-curve" />
        <text x={W / 2} y={20} textAnchor="middle" className="c-title">f(x) = {fnSrc}</text>
      </svg>
      <div className="chart-hint muted">
        Поддерживаются: + − * / ^ % !, скобки, sin cos tan asin acos atan sinh ln log sqrt abs exp floor ceil min max,
        константы pi e tau phi, факториал n!. Примеры: <code>x^2*sin(pi*x)</code>, <code>sqrt(abs(x))</code>, <code>e^(-x^2)</code>
      </div>
    </div>
  )
}

function fmt(v) {
  if (!Number.isFinite(v)) return ''
  if (Math.abs(v) >= 1000 || (Math.abs(v) < 0.01 && v !== 0)) return v.toExponential(1)
  return (+v.toFixed(2)).toString()
}
