// src/components/RoomCalendar.jsx — 14-day room chart: red = staying, amber = reserved
import { useState } from 'react'

const day = d => new Date(d).toLocaleDateString('en-CA', { timeZone: 'Asia/Colombo' })
const add = (k, n) => new Date(Date.parse(k) + n * 864e5).toISOString().slice(0, 10)
const max = (...a) => a.filter(Boolean).sort().pop()

export default function RoomCalendar({ rooms, stays, res, onPick }) {
  const [from, setFrom] = useState(day(Date.now()))
  const today = day(Date.now())
  const days = Array.from({ length: 14 }, (_, i) => add(from, i))
  function cell(room, d) {
    const s = stays.find(x => x.room_id === room.id && day(x.check_in) <= d &&
      d < (x.expected_out ? max(x.expected_out, add(day(x.check_in), 1), today) : add(today, 1)))
    if (s) return { name: s.guest_name, bg: '#dc2626' }
    const r = res.find(x => x.room_id === room.id && day(x.date_from) <= d &&
      d < max(x.date_to && day(x.date_to), add(day(x.date_from), 1)))
    return r ? { name: r.guest_name, bg: '#d97706' } : null
  }
  const td = { border: '1px solid #8884', minWidth: 46, height: 34, textAlign: 'center', fontSize: 11 }
  const first = { ...td, position: 'sticky', left: 0, background: 'var(--bg, #fff)', fontWeight: 700 }
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <input className="mn-input" type="date" value={from} onChange={e => e.target.value && setFrom(e.target.value)} />
      <div style={{ overflowX: 'auto' }}>
        <table style={{ borderCollapse: 'collapse' }}>
          <thead><tr><th style={first}></th>{days.map(d => <th key={d} style={td}>{d.slice(8)}/{d.slice(5, 7)}</th>)}</tr></thead>
          <tbody>
            {rooms.map(room => (
              <tr key={room.id}>
                <td style={first}>{room.number}</td>
                {days.map(d => {
                  const c = cell(room, d)
                  return <td key={d} title={c?.name} onClick={() => onPick(room.id)} style={{ ...td, background: c?.bg, color: '#fff' }}>{c?.name.slice(0, 6)}</td>
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
