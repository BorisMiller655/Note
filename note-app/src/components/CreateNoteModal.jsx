// Popup создания заметки: название + выбор типа (график, текст, граф, напоминание)

import { useState } from 'react'
import { Modal } from './ui.jsx'
import { TYPES, TYPE_ICONS } from '../lib/storage.js'

export function CreateNoteModal({ onClose, onCreate, parent = null }) {
  const [title, setTitle] = useState('')
  const [type, setType] = useState('text')

  const submit = () => {
    onCreate({ title: title.trim(), type, parentId: parent ? parent.id : null })
    onClose()
  }

  return (
    <Modal title={parent ? `Новая заметка внутри «${parent.title}»` : 'Новая заметка'} onClose={onClose}>
      <label className="field">
        <span>Название</span>
        <input
          autoFocus
          value={title}
          placeholder="Например: Показания приборов"
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && submit()}
        />
      </label>

      <div className="field">
        <span>Тип заметки</span>
        <div className="type-grid">
          {Object.entries(TYPES).map(([key, label]) => (
            <button
              key={key}
              className={`type-card ${type === key ? 'active' : ''}`}
              onClick={() => setType(key)}
            >
              <span className="type-icon">{TYPE_ICONS[key]}</span>
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="modal-actions">
        <button className="btn ghost" onClick={onClose}>Отмена</button>
        <button className="btn primary" onClick={submit}>Создать</button>
      </div>
    </Modal>
  )
}
