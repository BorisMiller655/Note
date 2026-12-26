// Список заметок с деревом вложений (заметки внутри заметок)

import { memo } from 'react'
import { TYPE_ICONS, formatBytes } from '../lib/storage.js'

const Row = memo(function Row({ note, children, activeId, onSelect, depth }) {
  return (
    <div
      className={`note-row ${activeId === note.id ? 'active' : ''}`}
      style={{ paddingLeft: 10 + depth * 16 }}
      onClick={() => onSelect(note.id)}
      title={note.title}
    >
      <span className="note-ico">{TYPE_ICONS[note.type]}</span>
      <span className="note-title">{note.title}</span>
      {children && children.count > 0 && <span className="badge" title="Вложенные заметки">📎{children.count}</span>}
      {note.size != null && <span className="note-size">{formatBytes(note.size)}</span>}
    </div>
  )
})

export function Sidebar({ notes, activeId, onSelect, stats }) {
  // строим дерево по parentId
  const byParent = new Map()
  const ids = new Set(notes.map(n => n.id))
  for (const n of notes) {
    const p = ids.has(n.parentId) ? n.parentId : '__root__'
    if (!byParent.has(p)) byParent.set(p, [])
    byParent.get(p).push(n)
  }
  // размеры для бейджей
  const sizeOf = new Map(notes.map(n => [n.id, n.size || 0]))

  const rendered = []
  const walk = (parentId, depth) => {
    const kids = (byParent.get(parentId) || []).sort((a, b) => b.updatedAt - a.updatedAt)
    for (const n of kids) {
      const childList = byParent.get(n.id) || []
      rendered.push(
        <Row key={n.id} note={n} depth={depth} onSelect={onSelect} activeId={activeId}
          children={{ count: childList.length }} />
      )
      walk(n.id, depth + 1)
    }
  }
  walk('__root__', 0)

  const saved = stats.plainBytes > 0 ? Math.max(0, Math.round((1 - stats.notesBytes / stats.plainBytes) * 100)) : 0

  return (
    <aside className="sidebar">
      <div className="sidebar-head">
        <span className="logo">📝 Note</span>
        <span className="muted">{notes.length} з.</span>
      </div>
      <div className="note-list">
        {rendered.length === 0 && <div className="empty-hint">Пока пусто.<br />Нажмите «+ Создать».</div>}
        {rendered}
      </div>
      <div className="sidebar-foot" title="Оптимизация: deflate-сжатие контента + дедупликация картинок">
        🗜 Сжатие: −{saved}% · вес БД {formatBytes(stats.notesBytes + stats.blobBytes)}
      </div>
    </aside>
  )
}
