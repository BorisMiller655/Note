// Просмотр/редактирование заметки + вложенные заметки (заметка внутри заметки)

import { useEffect, useMemo, useRef, useState } from 'react'
import {
  getContent, saveNote, deleteNote, getMeta, listNotes, getBlobUrl,
  TYPE_ICONS, TYPES, formatBytes, storageStats,
} from '../lib/storage.js'
import { TextEditor, renderNoteText } from './TextEditor.jsx'
import { GraphEditor } from './GraphEditor.jsx'
import { ChartEditor } from './ChartEditor.jsx'
import { ReminderEditor } from './ReminderEditor.jsx'
import { Modal } from './ui.jsx'

window.__blobUrl = getBlobUrl

export function NoteView({ note, version, bump, onOpenNote, onChanged, onCreateChild }) {
  const [content, setContent] = useState(null)
  const [title, setTitle] = useState(note.title)
  const [saveState, setSaveState] = useState('saved') // saved | dirty | saving
  const [showNest, setShowNest] = useState(false)
  const [confirmDel, setConfirmDel] = useState(false)
  const saveTimer = useRef(null)
  const loadedFor = useRef(null)

  // загрузка контента (из кэша или сжатого хранилища)
  useEffect(() => {
    let alive = true
    if (loadedFor.current !== note.id && content !== null) { /* flush не нужен — автосохранение */ }
    loadedFor.current = note.id
    setContent(null)
    getContent(note.id).then(c => { if (alive) { setContent(c); setTitle(note.title) } })
    return () => { alive = false }
  }, [note.id])

  // дебаунс-автосохранение
  const edit = (next) => {
    setContent(next)
    setSaveState('dirty')
    clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(async () => {
      setSaveState('saving')
      await saveNote(note.id, { content: next })
      setSaveState('saved')
      onChanged()
    }, 600)
  }

  const rename = async () => {
    const t = title.trim() || 'Без названия'
    if (t === note.title) return
    await saveNote(note.id, { title: t })
    onChanged()
  }

  const children = useMemo(
    () => listNotes().filter(n => n.parentId === note.id),
    [note.id, version]
  )

  const stats = useMemo(() => storageStats(), [version, note.id])

  if (content === null) return <div className="view"><div className="loading">Загрузка…</div></div>

  const editors = {
    text: <TextEditor content={content} onChange={edit} onAttachImage={() => onChanged()} />,
    graph: <GraphEditor content={content} onChange={edit} />,
    chart: <ChartEditor content={content} onChange={edit} />,
    reminder: <ReminderEditor content={content} onChange={edit} />,
  }

  return (
    <div className="view">
      <header className="view-head">
        <span className="type-badge">{TYPE_ICONS[note.type]} {TYPES[note.type]}</span>
        <input
          className="title-input"
          value={title}
          onChange={e => setTitle(e.target.value)}
          onBlur={rename}
          onKeyDown={e => e.key === 'Enter' && e.target.blur()}
        />
        <span className={`save-state s-${saveState}`}>
          {saveState === 'saved' ? '✓ сохранено' : saveState === 'saving' ? '… запись' : '● изменения'}
        </span>
        <button className="btn ghost" onClick={() => setShowNest(true)}>📎 Вложения ({children.length})</button>
        <button className="btn danger" onClick={() => setConfirmDel(true)}>Удалить</button>
      </header>

      <div className="view-body">{editors[note.type] || editors.text}</div>

      {children.length > 0 && (
        <footer className="view-foot">
          <span className="muted">Вложено заметок: {children.length}. Откройте через «📎 Вложения».</span>
        </footer>
      )}

      {showNest && (
        <NestedModal
          note={note}
          children={children}
          onClose={() => setShowNest(false)}
          onOpen={(id) => { setShowNest(false); onOpenNote(id) }}
          onCreateChild={() => { setShowNest(false); onCreateChild(note) }}
          onChanged={onChanged}
        />
      )}

      {confirmDel && (
        <Modal title="Удалить заметку?" onClose={() => setConfirmDel(false)} width={420}>
          <p>Заметка «{note.title}»{children.length ? ` и все вложенные в неё (${children.length})` : ''} будут удалены безвозвратно.</p>
          <div className="modal-actions">
            <button className="btn ghost" onClick={() => setConfirmDel(false)}>Отмена</button>
            <button className="btn danger" onClick={async () => { await deleteNote(note.id); setConfirmDel(false); onChanged() }}>Удалить</button>
          </div>
        </Modal>
      )}
    </div>
  )
}

// ---------- панель вложений ----------

function NestedModal({ note, children, onClose, onOpen, onCreateChild, onChanged }) {
  const [detached, setDetached] = useState([])
  const all = listNotes()

  // куда можно вложить текущую заметку (без циклов)
  const canBeParent = (cand) => {
    if (cand.id === note.id) return false
    let p = cand
    while (p) {
      if (p.id === note.id) return false // цикл
      p = p.parentId ? all.find(n => n.id === p.parentId) : null
    }
    return true
  }
  const targets = all.filter(canBeParent)

  const nestInto = async (targetId) => {
    await saveNote(note.id, { parentId: targetId })
    onChanged()
    onClose()
  }
  const detach = async (childId) => {
    await saveNote(childId, { parentId: null })
    onChanged()
    setDetached(d => [...d, childId])
  }

  return (
    <Modal title={`Вложения заметки «${note.title}»`} onClose={onClose} width={560}>
      <div className="nest-actions">
        <button className="btn primary" onClick={onCreateChild}>＋ Создать вложенную заметку</button>
        {targets.length > 0 && (
          <label className="field inline grow">
            <span>Вложить эту заметку в:</span>
            <select defaultValue="" onChange={e => e.target.value && nestInto(e.target.value)}>
              <option value="">— выберите —</option>
              {targets.map(t => <option key={t.id} value={t.id}>{TYPE_ICONS[t.type]} {t.title}</option>)}
            </select>
          </label>
        )}
      </div>

      <h4>Внутри этой заметки ({children.length})</h4>
      {children.length === 0 && <div className="empty-hint">Пока ничего не вложено. Создайте вложенную заметку или переместите существующую сюда через её панель «📎 Вложения».</div>}
      <ul className="nest-list">
        {children.filter(c => !detached.includes(c.id)).map(c => (
          <li key={c.id}>
            <button className="nest-open" onClick={() => onOpen(c.id)}>{TYPE_ICONS[c.type]} {c.title}</button>
            <button className="icon-btn" title="Извлечь наверх" onClick={() => detach(c.id)}>⤴</button>
          </li>
        ))}
      </ul>

      {note.parentId && getMeta(note.parentId) && (
        <div className="nest-parent muted">Родительская заметка: {getMeta(note.parentId).title}</div>
      )}
    </Modal>
  )
}
