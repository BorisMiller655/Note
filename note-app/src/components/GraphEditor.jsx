// Редактор графов зависимостей: узлы + рёбра, drag&drop, SVG-отрисовка

import { useRef, useState, useCallback } from 'react'
import { uid } from '../lib/storage.js'

export function GraphEditor({ content, onChange }) {
  let data
  try { data = JSON.parse(content) } catch { data = { nodes: [], edges: [] } }
  if (!data.nodes) data = { nodes: [], edges: [] }
  const svgRef = useRef(null)
  const [selNode, setSelNode] = useState(null)
  const [linkFrom, setLinkFrom] = useState(null)
  const drag = useRef(null)

  const W = 900, H = 560

  const toSvgPoint = useCallback((ev) => {
    const r = svgRef.current.getBoundingClientRect()
    return { x: (ev.clientX - r.left) / r.width * W, y: (ev.clientY - r.top) / r.height * H }
  }, [])

  const emit = (next) => onChange(JSON.stringify(next))

  const addNode = () => {
    const n = { id: uid(), label: 'Узел ' + (data.nodes.length + 1), x: .2 + Math.random() * .6, y: .2 + Math.random() * .6 }
    emit({ ...data, nodes: [...data.nodes, n] })
    setSelNode(n.id)
  }

  const onNodeDown = (id, ev) => {
    ev.stopPropagation()
    if (linkFrom && linkFrom !== id) {
      // соединяем выбранный источник с этим узлом
      if (!data.edges.some(e => e.from === linkFrom && e.to === id)) {
        emit({ ...data, edges: [...data.edges, { from: linkFrom, to: id }] })
      }
      setLinkFrom(null)
      return
    }
    drag.current = { id, moved: false }
    setSelNode(id)
  }

  const onMove = (ev) => {
    if (!drag.current) return
    const p = toSvgPoint(ev)
    drag.current.moved = true
    emit({
      ...data,
      nodes: data.nodes.map(n => n.id === drag.current.id
        ? { ...n, x: Math.min(.97, Math.max(.03, p.x / W)), y: Math.min(.95, Math.max(.05, p.y / H)) }
        : n),
    })
  }

  const onUp = () => { drag.current = null }

  const removeNode = (id) => {
    emit({ nodes: data.nodes.filter(n => n.id !== id), edges: data.edges.filter(e => e.from !== id && e.to !== id) })
    if (selNode === id) setSelNode(null)
    if (linkFrom === id) setLinkFrom(null)
  }

  const renameNode = (id, label) => emit({ ...data, nodes: data.nodes.map(n => n.id === id ? { ...n, label } : n) })

  const px = (n) => ({ x: n.x * W, y: n.y * H })
  const sel = data.nodes.find(n => n.id === selNode)

  return (
    <div className="graph-editor">
      <div className="toolbar">
        <button onClick={addNode}>＋ Узел</button>
        <button
          className={linkFrom ? 'active' : ''}
          onClick={() => setLinkFrom(linkFrom ? null : selNode || (data.nodes[0] && data.nodes[0].id))}
          disabled={!data.nodes.length}
          title="Выберите узел и нажмите «Ребро», затем кликните по целевому узлу"
        >
          ↗ Ребро {linkFrom ? '(кликните цель)' : ''}
        </button>
        <button onClick={() => { if (sel) removeNode(sel.id) }} disabled={!sel}>🗑 Узел</button>
        <span className="spacer" />
        <span className="muted">Перетаскивайте узлы. {linkFrom ? 'Клик — соединить.' : 'Клик по узлу — выделить.'}</span>
      </div>

      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        className="graph-svg"
        onMouseMove={onMove}
        onMouseUp={onUp}
        onMouseLeave={onUp}
        onClick={() => { setSelNode(null); setLinkFrom(null) }}
      >
        <defs>
          <marker id="arrow" viewBox="0 0 10 10" refX="26" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" fill="#7aa2ff" />
          </marker>
        </defs>
        {data.edges.map((e, i) => {
          const a = data.nodes.find(n => n.id === e.from)
          const b = data.nodes.find(n => n.id === e.to)
          if (!a || !b) return null
          const pa = px(a), pb = px(b)
          return <line key={i} x1={pa.x} y1={pa.y} x2={pb.x} y2={pb.y} className="g-edge" markerEnd="url(#arrow)" />
        })}
        {data.nodes.map(n => {
          const p = px(n)
          return (
            <g key={n.id} transform={`translate(${p.x},${p.y})`} className="g-node"
               onMouseDown={(ev) => onNodeDown(n.id, ev)}>
              <circle r={18} className={n.id === selNode ? 'sel' : ''} />
              {n.id === linkFrom && <circle r={24} className="ring" />}
              <text dy={4}>{(n.label || '?')[0].toUpperCase()}</text>
              <text dy={38} className="g-label">{n.label}</text>
            </g>
          )
        })}
        {!data.nodes.length && <text x={W / 2} y={H / 2} textAnchor="middle" className="g-empty">Пусто — добавьте узлы</text>}
      </svg>

      {sel && (
        <div className="graph-inspect">
          <input value={sel.label} onChange={e => renameNode(sel.id, e.target.value)} placeholder="Имя узла" />
          <button className="btn ghost" onClick={() => setLinkFrom(sel.id)}>→ связать с…</button>
        </div>
      )}
    </div>
  )
}
