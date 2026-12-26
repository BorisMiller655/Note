// Заметка-напоминание: текст + дата/время, статус, уведомление в браузере

import { useEffect, useMemo } from 'react'

export function ReminderEditor({ content, onChange }) {
  let data
  try { data = JSON.parse(content) } catch { data = {} }
  const text = data.text ?? ''
  const date = data.date ?? ''
  const done = !!data.done

  const patch = (p) => onChange(JSON.stringify({ ...data, ...p }))

  const status = useMemo(() => {
    if (!date) return { cls: '', label: 'Дата не указана' }
    const t = new Date(date).getTime() - Date.now()
    if (done) return { cls: 'ok', label: '✔ Выполнено' }
    if (t < 0) return { cls: 'over', label: '⚠ Просрочено' }
    const m = Math.floor(t / 60000)
    if (m < 60) return { cls: 'soon', label: `Через ${m} мин` }
    if (m < 60 * 24) return { cls: 'soon', label: `Через ${Math.floor(m / 60)} ч ${m % 60} мин` }
    return { cls: '', label: `Через ${Math.floor(m / 1440)} дн` }
  }, [date, done])

  // тик раз в 30с для обновления статуса + браузерное уведомление к сроку
  useEffect(() => {
    const iv = setInterval(() => {
      if (!done && date && new Date(date).getTime() <= Date.now()) {
        if ('Notification' in window && Notification.permission === 'granted') {
          new Notification('⏰ Note: напоминание', { body: text || 'Пора!' })
        }
      }
    }, 30000)
    return () => clearInterval(iv)
  }, [date, done, text])

  const askNotify = async () => {
    if ('Notification' in window && Notification.permission === 'default') await Notification.requestPermission()
  }

  return (
    <div className="reminder">
      <label className="field">
        <span>Что напомнить</span>
        <textarea className="rem-text" value={text} rows={4} placeholder="Например: сдать отчёт по показаниям"
          onChange={e => patch({ text: e.target.value })} />
      </label>
      <div className="rem-row">
        <label className="field"><span>Дата и время</span>
          <input type="datetime-local" value={date} onChange={e => patch({ date: e.target.value })} onFocus={askNotify} /></label>
        <div className="rem-status">
          <span className={`pill ${status.cls}`}>{status.label}</span>
          <button className={`btn ${done ? 'ghost' : 'primary'}`} onClick={() => patch({ done: !done })}>
            {done ? '↩ Вернуть в работу' : '✔ Отметить выполненным'}
          </button>
        </div>
      </div>
      <div className="muted small-hint">Уведомления работают, пока вкладка открыта. Разрешите уведомления при запросе браузера.</div>
    </div>
  )
}
