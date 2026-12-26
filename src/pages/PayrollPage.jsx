// src/pages/PayrollPage.jsx — attendance and monthly pay with EPF (8% + 12%) and ETF (3%)
import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { supabase } from '../lib/supabase'
import { useStore } from '../store/useStore'
import { useTr } from '../lib/tr'

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Colombo' })
const r2 = v => Math.round((v + Number.EPSILON) * 100) / 100
const rs = n => 'Rs. ' + Number(n).toLocaleString()
const FIELDS = ['basic', 'allowance', 'ot', 'nopay', 'advance']
// APIT Table 01 (monthly, resident / primary employment), in force from 1 April 2025
function apitOf(g) {
  const t = g <= 150000 ? 0 : g <= 233333 ? g * .06 - 9000 : g <= 275000 ? g * .18 - 37000
    : g <= 316667 ? g * .24 - 53500 : g <= 358333 ? g * .30 - 72500 : g * .36 - 94000
  return r2(t)
}
function calc(p) {
  const v = k => Number(p[k]) || 0
  const base = Math.max(0, v('basic') + v('allowance') - v('nopay'))   // overtime is left out of EPF/ETF
  const on = p.epf !== false
  const emp = on ? r2(base * 0.08) : 0
  return { emp, employer: on ? r2(base * 0.12) : 0, etf: on ? r2(base * 0.03) : 0, apit: apitOf(Math.max(0, v('basic') + v('allowance') + v('ot') - v('nopay'))), net: r2(base + v('ot') - emp - apitOf(Math.max(0, v('basic') + v('allowance') + v('ot') - v('nopay'))) - v('advance')) }
}

export default function PayrollPage() {
  const { tenant, staff: me } = useStore()
  const { L } = useTr()
  const [people, setPeople] = useState([])
  const [date, setDate] = useState(today())
  const [month, setMonth] = useState(today().slice(0, 7))
  const [marks, setMarks] = useState([])
  const [pay, setPay] = useState({})
  const owner = me?.role === 'owner'

  async function load() {
    const [y, m] = month.split('-').map(Number)
    const next = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10)
    const [a, b, c] = await Promise.all([
      supabase.from('staff').select('id,name,role').eq('tenant_id', tenant.id).eq('active', true).order('name'),
      supabase.from('attendance').select('*').eq('tenant_id', tenant.id).gte('day', `${month}-01`).lt('day', next),
      supabase.from('payroll').select('*').eq('tenant_id', tenant.id).lte('month', month).order('month'),
    ])
    const err = a.error || b.error || c.error
    if (err) return toast.error(err.message)
    const map = {}
    c.data.forEach(p => {   // a new month starts from the last saved basic and allowance
      map[p.staff_id] = p.month === month ? p : { basic: p.basic, allowance: p.allowance, epf: p.epf }
    })
    setPeople(a.data); setMarks(b.data); setPay(map)
  }
  useEffect(() => { if (tenant?.id) load() }, [tenant?.id, month])

  async function mark(id, status) {
    const row = { tenant_id: tenant.id, staff_id: id, day: date, status }
    const { error } = await supabase.from('attendance').upsert(row, { onConflict: 'staff_id,day' })
    if (error) return toast.error(error.message)
    setMarks(x => [...x.filter(a => !(a.staff_id === id && a.day === date)), row])
  }
  const worked = id => marks.reduce((s, a) => a.staff_id !== id ? s : s + (a.status === 'present' ? 1 : a.status === 'half' ? .5 : 0), 0)
  async function save(id) {
    const p = pay[id] || {}
    const row = { tenant_id: tenant.id, staff_id: id, month, epf: p.epf !== false }
    FIELDS.forEach(k => { row[k] = Number(p[k]) || 0 })
    const { error } = await supabase.from('payroll').upsert(row, { onConflict: 'staff_id,month' })
    if (error) return toast.error(error.message)
    toast.success('✓')
  }
  function csv() {
    const rows = [['Name', 'Days', ...FIELDS, 'EPF 8%', 'EPF 12%', 'ETF 3%', 'APIT', 'Net pay']]
    people.forEach(s => { const p = pay[s.id] || {}, c = calc(p); rows.push([s.name, worked(s.id), ...FIELDS.map(k => Number(p[k]) || 0), c.emp, c.employer, c.etf, c.apit, c.net]) })
    const text = rows.map(r => r.map(x => `"${String(x).replace(/"/g, '""').replace(/^([=+@-])/, "'$1")}"`).join(',')).join('\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob(['\ufeff' + text], { type: 'text/csv' })); a.download = `payroll-${month}.csv`; a.click()
  }
  const names = { present: L('Present', 'ආවා', 'வந்தார்'), half: L('Half', 'භාගයක්', 'பாதி'), leave: L('Leave', 'නිවාඩු', 'விடுப்பு'), absent: L('Absent', 'ආවේ නෑ', 'வரவில்லை') }
  const labels = { basic: L('Basic salary', 'මූලික වැටුප', 'அடிப்படைச் சம்பளம்'), allowance: L('Allowances (EPF)', 'දීමනා (EPF අදාළ)', 'கொடுப்பனவு'), ot: 'OT', nopay: 'No-pay', advance: L('Advance', 'Advance', 'முன்பணம்') }
  const box = { display: 'grid', gap: 8 }

  return (
    <div style={{ padding: 14, display: 'grid', gap: 18 }}>
      <div style={box}>
        <h3>{L('Attendance', 'පැමිණීම', 'வருகை')}</h3>
        <input className="mn-input" type="date" value={date} max={today()} onChange={e => { setDate(e.target.value); if (e.target.value) setMonth(e.target.value.slice(0, 7)) }} />
        {people.map(s => (
          <div key={s.id} style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            <b style={{ flex: 1, minWidth: 90 }}>{s.name}</b>
            {Object.keys(names).map(k => <button key={k} className={`btn ${marks.some(a => a.staff_id === s.id && a.day === date && a.status === k) ? 'btn-primary' : 'btn-ghost'}`} onClick={() => mark(s.id, k)}>{names[k]}</button>)}
          </div>
        ))}
      </div>

      {owner && (
        <div style={box}>
          <h3>{L('Salaries', 'වැටුප්', 'சம்பளம்')}</h3>
          <input className="mn-input" type="month" value={month} onChange={e => e.target.value && setMonth(e.target.value)} />
          {people.map(s => {
            const p = pay[s.id] || {}, c = calc(p)
            const set = (k, v) => setPay(x => ({ ...x, [s.id]: { ...x[s.id], [k]: v } }))
            return (
              <details key={s.id}>
                <summary>{s.name} · {worked(s.id)} {L('days', 'දවස්', 'நாட்கள்')} · {rs(c.net)}</summary>
                <div style={box}>
                  {FIELDS.map(k => <label key={k}>{labels[k]}<input className="mn-input" type="number" value={p[k] ?? ''} onChange={e => set(k, e.target.value)} /></label>)}
                  <label><input type="checkbox" checked={p.epf !== false} onChange={e => set('epf', e.target.checked)} /> EPF / ETF</label>
                  <div>EPF 8%: {rs(c.emp)} · EPF 12%: {rs(c.employer)} · ETF 3%: {rs(c.etf)} · APIT: {rs(c.apit)}</div>
                  <button className="btn btn-primary" onClick={() => save(s.id)}>{L('Save', 'Save කරන්න', 'சேமி')} · {rs(c.net)}</button>
                </div>
              </details>
            )
          })}
          {month >= '2027-04' && <div>⚠️ {L('APIT rates may have changed from April 2027. Check with your accountant.', '2027 අප්‍රේල් සිට APIT අනුපාත වෙනස් වෙලා තියෙන්න පුළුවන්. Accountant ගෙන් අහන්න.', '2027 ஏப்ரல் முதல் APIT விகிதங்கள் மாறியிருக்கலாம்.')}</div>}
          <button className="btn btn-ghost" onClick={csv}>⬇ CSV</button>
        </div>
      )}
    </div>
  )
}
