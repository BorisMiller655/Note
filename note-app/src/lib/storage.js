// ============================================================
// Хранилище заметок: localStorage + сжатие (CompressionStream deflate-raw)
// + in-memory кэш, дедупликация картинок по SHA-256, каскадное удаление
// ============================================================

const STORE_KEY = 'note.db.v1'
const INDEX_KEY = 'note.index.v1'
const BLOBS_PREFIX = 'note.blob.'

// ---------- сжатие / кодирование ----------

const te = new TextEncoder()
const td = new TextDecoder()

function b64encode(bytes) {
  let bin = ''
  const CH = 0x8000
  for (let i = 0; i < bytes.length; i += CH) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CH))
  }
  return btoa(bin)
}

function b64decode(b64) {
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

export async function compress(str) {
  const data = te.encode(str)
  if (typeof CompressionStream !== 'undefined') {
    try {
      const cs = new Blob([data]).stream().pipeThrough(new CompressionStream('deflate-raw'))
      const buf = new Uint8Array(await new Response(cs).arrayBuffer())
      // если сжатие не выигрышно — храним как есть
      if (buf.length < data.length) return { algo: 'deflate', payload: b64encode(buf) }
    } catch (e) { /* fallback ниже */ }
  }
  return { algo: 'none', payload: b64encode(data) }
}

export async function decompress(rec) {
  const raw = b64decode(rec.payload)
  if (rec.algo === 'deflate' && typeof DecompressionStream !== 'undefined') {
    const ds = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
    return td.decode(await new Response(ds).arrayBuffer())
  }
  return td.decode(raw)
}

// ---------- хеш (для дедупликации картинок) ----------

async function sha256hex(bytes) {
  if (crypto?.subtle) {
    const h = await crypto.subtle.digest('SHA-256', bytes)
    return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('')
  }
  // fallback: быстрый некриптографический хеш
  let h = 2166136261
  for (let i = 0; i < bytes.length; i++) { h ^= bytes[i]; h = Math.imul(h, 16777619) }
  return 'fnv-' + (h >>> 0).toString(16)
}

// ---------- модель ----------

export const TYPES = { text: 'Текст', graph: 'Граф', chart: 'График', reminder: 'Напоминание' }
export const TYPE_ICONS = { text: '📝', graph: '🕸️', chart: '📈', reminder: '⏰' }

export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8)
}

export function defaultContent(type) {
  switch (type) {
    case 'graph':
      return JSON.stringify({ nodes: [{ id: 'a', label: 'A', x: .3, y: .4 }, { id: 'b', label: 'B', x: .7, y: .6 }], edges: [{ from: 'a', to: 'b' }] })
    case 'chart':
      return JSON.stringify({ fn: 'sin(x)', min: -6.28, max: 6.28 })
    case 'reminder':
      return JSON.stringify({ text: '', date: new Date(Date.now() + 3600e3).toISOString().slice(0, 16), done: false })
    default:
      return ''
  }
}

// ---------- индекс (лёгкий, без контента — для списка/дерева) ----------

let _index = null          // cache: массив метаданных
let _contentCache = new Map() // cache: id -> content (string)

function loadIndex() {
  if (_index) return _index
  try { _index = JSON.parse(localStorage.getItem(INDEX_KEY)) || [] }
  catch { _index = [] }
  return _index
}

function saveIndex() {
  localStorage.setItem(INDEX_KEY, JSON.stringify(_index))
}

// ---------- blob-хранилище картинок (дедупликация) ----------

export async function putBlob(base64DataUrl) {
  const bytes = b64decode(base64DataUrl.split(',')[1] || '')
  const hash = await sha256hex(bytes)
  const key = BLOBS_PREFIX + hash
  if (!localStorage.getItem(key)) {
    localStorage.setItem(key, base64DataUrl) // base64 уже в тексте — доп. сжатие не нужно
  }
  return hash
}

export function getBlobUrl(hash) {
  return localStorage.getItem(BLOBS_PREFIX + hash) || ''
}

// ---------- CRUD ----------

export async function createNote({ title, type, parentId = null }) {
  const now = Date.now()
  const meta = { id: uid(), title: title || 'Без названия', type, parentId, createdAt: now, updatedAt: now }
  const content = defaultContent(type)
  _contentCache.set(meta.id, content)
  const packed = await compress(content)
  const rec = { m: meta, c: packed, size: content.length }
  localStorage.setItem(STORE_KEY + meta.id, JSON.stringify(rec))
  loadIndex().push(meta)
  saveIndex()
  return meta
}

export function listNotes() {
  return loadIndex().slice().sort((a, b) => b.updatedAt - a.updatedAt)
}

export function getMeta(id) {
  return loadIndex().find(n => n.id === id) || null
}

export async function getContent(id) {
  if (_contentCache.has(id)) return _contentCache.get(id)
  const raw = localStorage.getItem(STORE_KEY + id)
  if (!raw) return ''
  try {
    const rec = JSON.parse(raw)
    const content = await decompress(rec.c)
    // LRU-кэш контента (до 50 открытых заметок)
    if (_contentCache.size >= 50) _contentCache.delete(_contentCache.keys().next().value)
    _contentCache.set(id, content)
    return content
  } catch { return '' }
}

export async function saveNote(id, patch) {
  const idx = loadIndex()
  const meta = idx.find(n => n.id === id)
  if (!meta) return
  if (patch.title != null) meta.title = patch.title
  if (patch.parentId !== undefined) meta.parentId = patch.parentId
  meta.updatedAt = Date.now()

  if (patch.content !== undefined) {
    _contentCache.set(id, patch.content)
    const packed = await compress(patch.content)
    const rec = { m: meta, c: packed, size: patch.content.length }
    localStorage.setItem(STORE_KEY + id, JSON.stringify(rec))
  }
  saveIndex()
}

export async function deleteNote(id) {
  // каскадно удаляем все вложенные заметки
  const idx = loadIndex()
  const doomed = [id]
  let grew = true
  while (grew) {
    grew = false
    for (const n of idx) {
      if (doomed.includes(n.parentId) && !doomed.includes(n.id)) { doomed.push(n.id); grew = true }
    }
  }
  for (const d of doomed) {
    localStorage.removeItem(STORE_KEY + d)
    _contentCache.delete(d)
  }
  _index = idx.filter(n => !doomed.includes(n.id))
  saveIndex()
}

// ---------- аналитика веса хранилища ----------

export function storageStats() {
  let notesBytes = 0, blobBytes = 0, plainBytes = 0, count = 0
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)
    if (!k.startsWith('note.')) continue
    const v = localStorage.getItem(k) || ''
    if (k.startsWith(STORE_KEY)) {
      notesBytes += v.length
      try { plainBytes += JSON.parse(v).size || 0 } catch {}
      count++
    } else if (k.startsWith(BLOBS_PREFIX)) blobBytes += v.length
  }
  return { notesBytes, blobBytes, plainBytes, count }
}

export function formatBytes(n) {
  if (n < 1024) return n + ' Б'
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' КБ'
  return (n / 1024 / 1024).toFixed(2) + ' МБ'
}
