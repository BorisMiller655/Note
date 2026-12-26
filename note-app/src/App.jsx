// Точка входа приложения Note

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Sidebar } from './components/Sidebar.jsx'
import { NoteView } from './components/NoteView.jsx'
import { CreateNoteModal } from './components/CreateNoteModal.jsx'
import { createNote, listNotes, storageStats, getMeta } from './lib/storage.js'

export default function App() {
  const [version, setVersion] = useState(0)   // инвалидация списков после изменений
  const [activeId, setActiveId] = useState(null)
  const [creating, setCreating] = useState(null) // null | {parent}

  const bump = useCallback(() => setVersion(v => v + 1), [])

  const notes = useMemo(() => listNotes(), [version])
  const stats = useMemo(() => storageStats(), [version])
  const active = activeId ? getMeta(activeId) : null

  // первая заметка-пример при пустом запуске
  useEffect(() => {
    if (notes.length === 0 && !localStorage.getItem('note.seeded')) {
      localStorage.setItem('note.seeded', '1')
      seed().then(bump)
    }
  }, [notes.length])

  async function seed() {
    const report = await createNote({ title: 'Общий отчёт', type: 'text' })
    const readings = await createNote({ title: 'Показания', type: 'text', parentId: report.id })
    await saveContent(readings.id, '# Показания за неделю\n\n| День | T, °C | P, кПа |\n|------|-------|----------|\n| Пн | 21.4 | 101.2 |\n| Вт | 22.1 | 100.8 |\n\nСредняя температура: $\\bar{T} = \\frac{21.4 + 22.1}{2} \\approx 21.75\\,^\\circ C$\n\n☐ Проверить датчик №3\n')
    const chart = await createNote({ title: 'График давления', type: 'chart', parentId: report.id })
    await saveContent(chart.id, JSON.stringify({ fn: '101 + sin(x)/2', min: 0, max: 12.56 }))
    const dep = await createNote({ title: 'Граф зависимостей', type: 'graph' })
    await saveContent(dep.id, JSON.stringify({
      nodes: [
        { id: 'a', label: 'Датчики', x: .15, y: .5 },
        { id: 'b', label: 'Показания', x: .45, y: .3 },
        { id: 'c', label: 'Отчёт', x: .8, y: .5 },
        { id: 'd', label: 'Графики', x: .45, y: .72 },
      ],
      edges: [{ from: 'a', to: 'b' }, { from: 'b', to: 'c' }, { from: 'b', to: 'd' }, { from: 'd', to: 'c' }],
    }))
    await createNote({ title: 'Сдать отчёт', type: 'reminder', parentId: report.id })
  }

  async function saveContent(id, content) {
    const { saveNote } = await import('./lib/storage.js')
    await saveNote(id, { content })
  }

  const handleCreate = async ({ title, type, parentId }) => {
    const meta = await createNote({ title, type, parentId })
    setActiveId(meta.id)
    bump()
  }

  return (
    <div className="app">
      <Sidebar notes={notes} activeId={activeId} onSelect={setActiveId} stats={stats} />
      <main className="main">
        <div className="topbar">
          <button className="btn primary" onClick={() => setCreating({ parent: null })}>＋ Создать</button>
          <span className="topbar-hint">Заметки · графики · графы · формулы · напоминания</span>
        </div>
        {active
          ? <NoteView
              key={active.id}
              note={active}
              version={version}
              bump={bump}
              onOpenNote={setActiveId}
              onChanged={bump}
              onCreateChild={(p) => setCreating({ parent: p })}
            />
          : <div className="welcome">
              <div className="welcome-card">
                <h1>📝 Note</h1>
                <p>Продвинутые заметки: текст с формулами <span className="katex-inline">KaTeX</span>, таблицы, картинки,
                  графики функций, графы зависимостей и напоминания.</p>
                <ul>
                  <li><b>＋ Создать</b> — popup с названием и выбором типа</li>
                  <li><b>📎 Вложения</b> — заметки внутри заметок («Показания» → «Общий отчёт»)</li>
                  <li><b>🗜 Оптимизация</b> — контент сжимается (deflate), картинки дедуплицируются по SHA-256, открытые заметки кэшируются</li>
                </ul>
                <button className="btn primary big" onClick={() => setCreating({ parent: null })}>Создать первую заметку</button>
              </div>
            </div>}
      </main>

      {creating && (
        <CreateNoteModal
          parent={creating.parent}
          onClose={() => setCreating(null)}
          onCreate={handleCreate}
        />
      )}
    </div>
  )
}
