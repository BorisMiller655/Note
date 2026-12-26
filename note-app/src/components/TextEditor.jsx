// Редактор текстовых заметок:
// - Markdown-подобный синтаксис + математика KaTeX ($...$, $$...$$)
// - вставка таблиц, картинок (дедупликация), спецсимволов, формул
// - автосохранение с дебаунсом

import { useState, useRef, useEffect, useCallback, memo } from 'react'
import katex from 'katex'
import 'katex/dist/katex.min.css'
import { Popover } from './ui.jsx'
import { SYMBOL_GROUPS, KATEX_SNIPPETS } from '../lib/symbols.js'
import { putBlob } from '../lib/storage.js'

// ---------- рендер текста ----------

function escapeHtml(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function inline(text) {
  let out = escapeHtml(text)
  // math внутри строк: $...$
  out = out.replace(/\$([^$\n]+?)\$/g, (_, tex) => {
    try { return katex.renderToString(tex, { throwOnError: false }) } catch { return `<code>${tex}</code>` }
  })
  out = out
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    .replace(/~~([^~]+)~~/g, '<s>$1</s>')
    .replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (m, alt, hash) => {
      const url = hash.startsWith('data:') || hash.startsWith('http') ? hash : window.__blobUrl(hash)
      return `<img src="${url}" alt="${alt}" loading="lazy" />`
    })
    .replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>')
  return out
}

function parseTable(lines, start) {
  // | a | b |
  // |---|---|
  const rows = []
  let i = start
  while (i < lines.length && lines[i].trim().startsWith('|')) {
    const cells = lines[i].split('|').slice(1)
    if (lines[i].trim().endsWith('|')) cells.pop()
    rows.push(cells.map(c => c.trim()))
    i++
  }
  if (rows.length < 2) return null
  const isSep = rows[1].every(c => /^:?-{2,}:?$/.test(c))
  if (!isSep) return null
  const head = rows[0]
  const body = rows.slice(2)
  let html = '<table><thead><tr>' + head.map(h => `<th>${inline(h)}</th>`).join('') + '</tr></thead><tbody>'
  for (const r of body) html += '<tr>' + r.map(c => `<td>${inline(c)}</td>`).join('') + '</tr>'
  html += '</tbody></table>'
  return { html, next: i }
}

export function renderNoteText(src) {
  const lines = (src || '').split('\n')
  const blocks = []
  let para = []
  const flush = () => {
    if (para.length) {
      const t = para.join('<br/>')
      // чек-боксы
      blocks.push(t.replace(/^☐\s*/, '<span class="todo">☐</span> ').replace(/^☑\s*/, '<span class="todo done">☑</span> '))
      para = []
    }
  }
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const t = line.trim()
    if (!t) { flush(); continue }
    if (t === '$$') {
      flush()
      const buf = []
      i++
      while (i < lines.length && lines[i].trim() !== '$$') { buf.push(lines[i]); i++ }
      try { blocks.push(katex.renderToString(buf.join('\n'), { displayMode: true, throwOnError: false })) }
      catch { blocks.push(`<pre>${escapeHtml(buf.join('\n'))}</pre>`) }
      continue
    }
    if (t.startsWith('|')) {
      const tb = parseTable(lines, i)
      if (tb) { flush(); blocks.push(tb.html); i = tb.next - 1; continue }
    }
    if (t.startsWith('#')) {
      flush()
      const lvl = Math.min(t.match(/^#+/)[0].length, 4)
      blocks.push(`<h${lvl}>${inline(t.replace(/^#+\s*/, ''))}</h${lvl}>`)
      continue
    }
    if (t.startsWith('> ')) { flush(); blocks.push(`<blockquote>${inline(t.slice(2))}</blockquote>`); continue }
    if (t.startsWith('- ') || t.startsWith('* ')) {
      flush()
      const buf = []
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) { buf.push(lines[i].replace(/^\s*[-*]\s+/, '')); i++ }
      i--
      blocks.push('<ul>' + buf.map(b => `<li>${inline(b)}</li>`).join('') + '</ul>')
      continue
    }
    if (/^---+$/.test(t)) { flush(); blocks.push('<hr/>'); continue }
    para.push(inline(line))
  }
  flush()
  return blocks.join('\n')
}

const Rendered = memo(function Rendered({ text }) {
  const html = useCallback(() => ({ __html: renderNoteText(text) }), [text])()
  return <div className="rendered" dangerouslySetInnerHTML={html} />
})

// ---------- редактор ----------

export function TextEditor({ content, onChange, onAttachImage }) {
  const taRef = useRef(null)
  const fileRef = useRef(null)
  const [mode, setMode] = useState('split') // edit | split | preview
  const [pop, setPop] = useState(null) // 'symbols' | 'table' | null
  const [tbl, setTbl] = useState({ rows: 3, cols: 3 })

  const insertAtCursor = (text, selStart = null, selEnd = null) => {
    const ta = taRef.current
    if (!ta) { onChange(content + text); return }
    const s = ta.selectionStart, e = ta.selectionEnd
    const next = content.slice(0, s) + text + content.slice(e)
    onChange(next)
    requestAnimationFrame(() => {
      ta.focus()
      const ss = selStart != null ? s + selStart : s + text.length
      ta.setSelectionRange(ss, selEnd != null ? s + selEnd : ss)
    })
  }

  const wrapSelection = (before, after) => {
    const ta = taRef.current
    if (!ta) return
    const s = ta.selectionStart, e = ta.selectionEnd
    const sel = content.slice(s, e) || 'текст'
    onChange(content.slice(0, s) + before + sel + after + content.slice(e))
    requestAnimationFrame(() => { ta.focus(); ta.setSelectionRange(s + before.length, s + before.length + sel.length) })
  }

  const onPickImage = async (ev) => {
    const f = ev.target.files?.[0]
    if (!f) return
    const reader = new FileReader()
    reader.onload = async () => {
      // сжимаем большие картинки через canvas (экономия веса хранилища)
      let dataUrl = reader.result
      dataUrl = await shrinkImage(dataUrl, 1600, 0.85)
      const hash = await putBlob(dataUrl)
      onAttachImage(f.name, hash)
      insertAtCursor(`![${f.name}](${hash})`)
    }
    reader.readAsDataURL(f)
    ev.target.value = ''
  }

  // drag & drop / paste изображений
  const onDrop = (ev) => {
    const f = [...(ev.dataTransfer?.files || [])].find(x => x.type.startsWith('image/'))
    if (f) {
      ev.preventDefault()
      const dt = new DataTransfer(); dt.items.add(f)
      fileRef.current.files = dt.files
      fileRef.current.dispatchEvent(new Event('change', { bubbles: true }))
    }
  }
  const onPaste = (ev) => {
    const item = [...(ev.clipboardData?.items || [])].find(i => i.type.startsWith('image/'))
    if (item) {
      ev.preventDefault()
      const f = item.getAsFile()
      const dt = new DataTransfer(); dt.items.add(f)
      fileRef.current.files = dt.files
      fileRef.current.dispatchEvent(new Event('change', { bubbles: true }))
    }
  }

  const insertTable = () => {
    const head = '|' + Array.from({ length: tbl.cols }, (_, i) => ` Кол ${i + 1} `).join('|') + '|'
    const sep = '|' + Array.from({ length: tbl.cols }, () => ' --- ').join('|') + '|'
    const row = '|' + Array.from({ length: tbl.cols }, () => '   ').join('|') + '|'
    insertAtCursor('\n' + head + '\n' + sep + '\n' + Array.from({ length: tbl.rows - 1 }, () => row).join('\n') + '\n')
    setPop(null)
  }

  return (
    <div className={`editor mode-${mode}`}>
      <div className="toolbar">
        <button onClick={() => wrapSelection('**', '**')} title="Жирный"><b>Б</b></button>
        <button onClick={() => wrapSelection('*', '*')} title="Курсив"><i>К</i></button>
        <button onClick={() => wrapSelection('~~', '~~')} title="Зачёркнутый"><s>Ч</s></button>
        <button onClick={() => wrapSelection('`', '`')} title="Код">&lt;/&gt;</button>
        <span className="tb-sep" />
        <button onClick={() => insertAtCursor('\n# ', 3, 3)} title="Заголовок">H1</button>
        <button onClick={() => insertAtCursor('\n- ', 2, 2)} title="Список">•</button>
        <button onClick={() => insertAtCursor('\n> ', 2, 2)} title="Цитата">❝</button>
        <button onClick={() => insertAtCursor('\n☐ ', 2, 2)} title="Чекбокс">☐</button>
        <span className="tb-sep" />
        <button onClick={() => wrapSelection('$', '$')} title="Формула (KaTeX)">∑</button>
        <button onClick={() => insertAtCursor('\n$$\n\\int_a^b f(x)\\,dx\n$$\n')} title="Блочная формула">∫</button>
        <button onClick={() => setPop(pop === 'symbols' ? null : 'symbols')} title="Словарь спецсимволов">Ω</button>
        <button onClick={() => setPop(pop === 'table' ? null : 'table')} title="Вставить таблицу">▦</button>
        <button onClick={() => fileRef.current.click()} title="Вставить картинку">🖼</button>
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={onPickImage} />
        <span className="spacer" />
        <div className="mode-switch">
          {['edit', 'split', 'preview'].map(m => (
            <button key={m} className={mode === m ? 'active' : ''} onClick={() => setMode(m)}>
              {m === 'edit' ? '✏️' : m === 'split' ? '⬒' : '👁'}
            </button>
          ))}
        </div>
      </div>

      {pop === 'symbols' && (
        <Popover onClose={() => setPop(null)} width={420}>
          <div className="sym-tabs">
            {SYMBOL_GROUPS.map((g, gi) => (
              <details key={g.name} open={gi === 0} className="sym-group">
                <summary>{g.name}</summary>
                <div className="sym-grid">
                  {g.items.map((s, i) => (
                    <button key={g.name + i} className="sym-btn" onMouseDown={(e) => { e.preventDefault(); insertAtCursor(s) }}>{s}</button>
                  ))}
                </div>
              </details>
            ))}
          </div>
          <div className="sym-snippets">
            <div className="muted">Шаблоны формул:</div>
            {KATEX_SNIPPETS.map(sn => (
              <button key={sn.label} className="chip" onMouseDown={(e) => { e.preventDefault(); insertAtCursor('$' + sn.tex + '$') }}>
                {sn.label}
              </button>
            ))}
          </div>
        </Popover>
      )}

      {pop === 'table' && (
        <Popover onClose={() => setPop(null)} width={240}>
          <div className="field"><span>Строки</span>
            <input type="number" min="1" max="20" value={tbl.rows} onChange={e => setTbl({ ...tbl, rows: +e.target.value || 1 })} /></div>
          <div className="field"><span>Столбцы</span>
            <input type="number" min="1" max="12" value={tbl.cols} onChange={e => setTbl({ ...tbl, cols: +e.target.value || 1 })} /></div>
          <button className="btn primary block" onClick={insertTable}>Вставить таблицу</button>
        </Popover>
      )}

      <div className="editor-panes">
        {(mode === 'edit' || mode === 'split') && (
          <textarea
            ref={taRef}
            className="editor-ta"
            value={content}
            placeholder="Пишите текст… # заголовки, |таблицы|, $E=mc^2$ — формулы, ![img](...) — картинки. Можно перетаскивать изображения."
            onChange={e => onChange(e.target.value)}
            onDrop={onDrop}
            onDragOver={e => e.preventDefault()}
            onPaste={onPaste}
            spellCheck={false}
          />
        )}
        {(mode === 'preview' || mode === 'split') && (
          <div className="editor-preview"><Rendered text={content} /></div>
        )}
      </div>
    </div>
  )
}

// сжатие изображения перед сохранением (оптимизация веса)
function shrinkImage(dataUrl, maxSide, quality) {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height))
      if (scale >= 1 && dataUrl.length < 200_000) { resolve(dataUrl); return }
      const c = document.createElement('canvas')
      c.width = Math.round(img.width * scale)
      c.height = Math.round(img.height * scale)
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
      resolve(c.toDataURL('image/jpeg', quality))
    }
    img.onerror = () => resolve(dataUrl)
    img.src = dataUrl
  })
}
