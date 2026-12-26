// src/pages/ReportCenterPage.jsx — all business reports in one place: pick report + period → view → CSV / Excel / PDF / Print
import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import toast from 'react-hot-toast'
import { Play, FileText, FileSpreadsheet, FileDown, Printer } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useStore } from '../store/useStore'
import { useTr } from '../lib/tr'
import { REPORTS, REPORT_GROUPS, getReport, toTable, fmtCell } from '../lib/reportEngine'
import { exportCSV, exportXLSX, exportPDF } from '../lib/reportExport'
import './ReportCenter.css'

const pad = x => String(x).padStart(2, '0')
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const sod = d => new Date(d.getFullYear(), d.getMonth(), d.getDate())
const addDays = (d, k) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + k)

function rangeFor(preset, from, to) {
  const today = sod(new Date())
  let a, b   // b exclusive
  if (preset === 'today') { a = today; b = addDays(today, 1) }
  else if (preset === 'yesterday') { a = addDays(today, -1); b = today }
  else if (preset === 'week') { const dow = (today.getDay() + 6) % 7; a = addDays(today, -dow); b = addDays(today, 1) }
  else if (preset === 'month') { a = new Date(today.getFullYear(), today.getMonth(), 1); b = addDays(today, 1) }
  else if (preset === 'lastmonth') { a = new Date(today.getFullYear(), today.getMonth() - 1, 1); b = new Date(today.getFullYear(), today.getMonth(), 1) }
  else if (preset === 'last7') { a = addDays(today, -6); b = addDays(today, 1) }
  else if (preset === 'last30') { a = addDays(today, -29); b = addDays(today, 1) }
  else if (preset === 'year') { a = new Date(today.getFullYear(), 0, 1); b = addDays(today, 1) }
  else { a = from ? sod(new Date(from + 'T00:00:00')) : today; b = addDays(to ? sod(new Date(to + 'T00:00:00')) : a, 1) }
  return { start: a, end: b, label: ymd(a) === ymd(addDays(b, -1)) ? ymd(a) : `${ymd(a)} to ${ymd(addDays(b, -1))}` }
}

async function fetchAll(make) {
  let all = []
  for (let p = 0; p < 40; p++) {
    const { data, error } = await make().range(p * 1000, p * 1000 + 999)
    if (error) throw error
    all = all.concat(data || [])
    if (!data || data.length < 1000) break
  }
  return all
}
async function fetchIn(table, col, ids, select, tid) {
  const uniq = [...new Set((ids || []).filter(Boolean))]
  let all = []
  for (let i = 0; i < uniq.length; i += 150) {
    const { data, error } = await supabase.from(table).select(select).eq('tenant_id', tid).in(col, uniq.slice(i, i + 150))
    if (error) throw error
    all = all.concat(data || [])
  }
  return all
}

async function loadData(needs, range, tid) {
  const s = range.start.toISOString(), e = range.end.toISOString()
  const has = k => needs.includes(k)
  const D = {}
  const q = (table, sel = '*') => supabase.from(table).select(sel).eq('tenant_id', tid)
  if (['bills', 'splits', 'orders', 'items'].some(has)) {
    D.bills = await fetchAll(() => q('bills').eq('payment_status', 'paid').gte('created_at', s).lt('created_at', e).order('created_at'))
    if (has('splits')) D.splits = await fetchIn('split_bills', 'bill_id', D.bills.filter(b => b.payment_method === 'split').map(b => b.id), '*', tid)
    if (has('orders')) D.orders = await fetchIn('orders', 'id', D.bills.map(b => b.order_id), 'id,type,source,table_id,room_id', tid)
    if (has('items')) D.items = await fetchIn('order_items', 'order_id', D.bills.map(b => b.order_id), 'order_id,menu_item_id,name,quantity,price,status', tid)
  }
  if (has('menuItems')) D.menuItems = await fetchAll(() => q('menu_items', 'id,category_id'))
  if (has('categories')) D.categories = await fetchAll(() => q('menu_categories', 'id,name'))
  if (has('staff')) D.staff = await fetchAll(() => q('staff', 'id,name'))
  if (has('voids')) D.voids = await fetchAll(() => q('voids').gte('created_at', s).lt('created_at', e).order('created_at'))
  if (has('shifts')) {
    D.shifts = await fetchAll(() => q('cash_shifts').gte('opened_at', s).lt('opened_at', e).order('opened_at'))
    D.moves = await fetchIn('cash_movements', 'shift_id', D.shifts.map(x => x.id), '*', tid)
  }
  if (has('onlineOrders')) D.onlineOrders = await fetchAll(() => q('orders').eq('source', 'online').gte('created_at', s).lt('created_at', e).order('created_at'))
  if (has('riders')) D.riders = await fetchAll(() => q('delivery_riders', 'id,name'))
  if (has('inventory')) D.inventory = await fetchAll(() => q('inventory_items'))
  if (has('invLog')) D.invLog = await fetchAll(() => q('inventory_log').gte('created_at', s).lt('created_at', e).order('created_at'))
  if (has('reservations')) D.reservations = await fetchAll(() => q('reservations').gte('date_from', s).lt('date_from', e).order('date_from'))
  if (has('tables')) D.tables = await fetchAll(() => q('restaurant_tables', 'id,number'))
  if (has('rooms')) D.rooms = await fetchAll(() => q('rooms'))
  if (has('stays')) D.stays = await fetchAll(() => q('stays').lt('check_in', e).or(`check_out.is.null,check_out.gte.${s}`).order('check_in'))
  if (has('checkouts')) D.checkouts = await fetchAll(() => q('stays').eq('status', 'closed').gte('check_out', s).lt('check_out', e).order('check_out'))
  if (has('audit')) D.audit = await fetchAll(() => q('audit_log').gte('created_at', s).lt('created_at', e).order('created_at', { ascending: false }))
  if (has('vatExtra')) {
    const tn = await supabase.from('tenants').select('vat_enabled,tax_rate').eq('id', tid).single()
    if (tn.error) throw tn.error
    D.tenant = tn.data
    D.eventPays = await fetchAll(() => q('event_payments', '*, events(status)').gte('created_at', s).lt('created_at', e).order('created_at'))
    D.refunds = await fetchAll(() => q('voids').eq('type', 'refund').gte('created_at', s).lt('created_at', e).order('created_at'))
    D.refundBills = await fetchIn('bills', 'order_id', D.refunds.map(v => v.order_id), 'order_id,total,tax,payment_status', tid)
  }
  if (has('customers')) D.customers = await fetchAll(() => q('customers'))
  return D
}

export default function ReportCenterPage() {
  const { tenant } = useStore()
  const { L } = useTr()
  const [reportId, setReportId] = useState('daily_sales')
  const [preset, setPreset] = useState('month')
  const [from, setFrom] = useState(ymd(new Date()))
  const [to, setTo] = useState(ymd(new Date()))
  const [loading, setLoading] = useState(false)
  const [res, setRes] = useState(null)       // { report, meta, id }

  const PRESETS = [
    ['today', L('Today', 'අද', 'இன்று')], ['yesterday', L('Yesterday', 'ඊයේ', 'நேற்று')], ['week', L('This week', 'මේ සතිය', 'இந்த வாரம்')],
    ['month', L('This month', 'මේ මාසය', 'இந்த மாதம்')], ['lastmonth', L('Last month', 'පසුගිය මාසය', 'கடந்த மாதம்')], ['last7', L('Last 7 days', 'දින 7', '7 நாட்கள்')],
    ['last30', L('Last 30 days', 'දින 30', '30 நாட்கள்')], ['year', L('This year', 'මේ වසර', 'இந்த ஆண்டு')], ['custom', L('Custom', 'තෝරාගන්න', 'தனிப்பயன்')],
  ]
  const def = getReport(reportId)

  async function run() {
    if (!tenant?.id) return
    setLoading(true); setRes(null)
    try {
      const range = rangeFor(preset, from, to)
      const data = await loadData(def.needs, range, tenant.id)
      const report = def.build(data, range)
      setRes({
        id: def.id, report,
        meta: { tenant: tenant.name || 'SmartBiz', title: def.title, period: def.snapshot ? `As at ${ymd(new Date())}` : range.label, generated: new Date().toLocaleString() },
      })
    } catch (e) { toast.error((e && e.message) || 'Could not load the report') }
    setLoading(false)
  }

  const table = useMemo(() => (res ? toTable(res.report) : null), [res])
  const busyGuard = async fn => { try { await fn() } catch (e) { toast.error((e && e.message) || 'Export failed') } }

  function doPrint() {
    document.body.classList.add('printing-report')
    const off = () => { document.body.classList.remove('printing-report'); window.removeEventListener('afterprint', off) }
    window.addEventListener('afterprint', off)
    setTimeout(() => window.print(), 50)
  }

  return (
    <div className="rc-wrap">
      <div className="rc-panel">
        <label className="rc-field">{L('Report', 'වාර්තාව', 'அறிக்கை')}
          <select className="mn-input" value={reportId} onChange={e => { setReportId(e.target.value); setRes(null) }}>
            {REPORT_GROUPS.map(g => <optgroup key={g} label={g}>{REPORTS.filter(r => r.group === g).map(r => <option key={r.id} value={r.id}>{r.title}</option>)}</optgroup>)}
          </select>
        </label>
        {!def.snapshot ? (
          <>
            <div className="rc-chips">{PRESETS.map(([k, label]) => <button key={k} className={preset === k ? 'on' : ''} onClick={() => setPreset(k)}>{label}</button>)}</div>
            {preset === 'custom' && (
              <div className="rc-dates">
                <label className="rc-field">{L('From', 'සිට', 'முதல்')}<input type="date" className="mn-input" value={from} max={to} onChange={e => setFrom(e.target.value)} /></label>
                <label className="rc-field">{L('To', 'දක්වා', 'வரை')}<input type="date" className="mn-input" value={to} min={from} onChange={e => setTo(e.target.value)} /></label>
              </div>
            )}
          </>
        ) : <div className="rc-note">{L('This report shows the current situation (no date range).', 'මෙම වාර්තාව දැනට ඇති තත්ත්වය පෙන්වයි (දින පරාසයක් නැත).', 'இந்த அறிக்கை தற்போதைய நிலையைக் காட்டும் (தேதி வரம்பு இல்லை).')}</div>}
        <button className="btn btn-primary rc-run" onClick={run} disabled={loading}><Play size={16} /> {loading ? L('Loading…', 'load වෙමින්…', 'ஏற்றுகிறது…') : L('Show report', 'වාර්තාව බලන්න', 'அறிக்கையைக் காட்டு')}</button>
      </div>

      {res && table && (
        <div className="rc-result">
          <div className="rc-head">
            <div><b>{res.meta.title}</b><small>{res.meta.period}</small></div>
            <div className="rc-btns">
              <button className="btn" onClick={() => exportCSV(res.report, res.meta, res.id)}><FileText size={15} /> CSV</button>
              <button className="btn" onClick={() => busyGuard(() => exportXLSX(res.report, res.meta, res.id))}><FileSpreadsheet size={15} /> Excel</button>
              <button className="btn" onClick={() => busyGuard(() => exportPDF(res.report, res.meta, res.id))}><FileDown size={15} /> PDF</button>
              <button className="btn" onClick={doPrint}><Printer size={15} /> {L('Print', 'Print', 'அச்சிடு')}</button>
            </div>
          </div>
          {res.report.summary && (
            <div className="rc-cards">{res.report.summary.map(s => <div key={s.label} className="rc-card"><small>{s.label}</small><b>{s.type === 'money' ? 'Rs. ' : ''}{fmtCell(s.value, s.type === 'money' ? 'money' : s.type === 'int' ? 'int' : 'text')}</b></div>)}</div>
          )}
          {!table.body.length ? <div className="rc-empty">{L('No data for this period', 'මේ කාලය සඳහා දත්ත නැහැ', 'இந்தக் காலத்திற்குத் தரவு இல்லை')}</div> : (
            <div className="rc-scroll">
              <table className="rc-table">
                <thead><tr>{table.head.map((h, i) => <th key={i} className={table.align[i]}>{h}</th>)}</tr></thead>
                <tbody>{table.body.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className={table.align[j]}>{c}</td>)}</tr>)}</tbody>
                {table.foot && <tfoot><tr>{table.foot.map((c, i) => <td key={i} className={table.align[i]}>{c}</td>)}</tr></tfoot>}
              </table>
            </div>
          )}
          <div className="rc-hint">{L('PDF uses Latin letters only — to keep Sinhala / Tamil names, press Print and choose “Save as PDF”.', 'PDF එකේ ඉංග්‍රීසි අකුරු විතරයි — සිංහල / දෙමළ නම් ඕන නම් Print එබුවම “Save as PDF” තෝරන්න.', 'PDF-இல் லத்தீன் எழுத்துகள் மட்டும் — சிங்கள / தமிழ் பெயர்களுக்கு Print → “Save as PDF” பயன்படுத்தவும்.')}</div>
        </div>
      )}

      {res && table && createPortal(
        <div className="print-report">
          <h2>{res.meta.tenant}</h2><h3>{res.meta.title}</h3>
          <p>{res.meta.period} · {res.meta.generated}</p>
          {res.report.summary && <p className="pr-sum">{res.report.summary.map(s => `${s.label}: ${s.type === 'money' ? 'Rs. ' : ''}${fmtCell(s.value, s.type === 'money' ? 'money' : s.type === 'int' ? 'int' : 'text')}`).join('   |   ')}</p>}
          <table>
            <thead><tr>{table.head.map((h, i) => <th key={i} className={table.align[i]}>{h}</th>)}</tr></thead>
            <tbody>{table.body.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className={table.align[j]}>{c}</td>)}</tr>)}</tbody>
            {table.foot && <tfoot><tr>{table.foot.map((c, i) => <td key={i} className={table.align[i]}>{c}</td>)}</tr></tfoot>}
          </table>
          <p className="pr-foot">Powered by SmartBiz</p>
        </div>, document.body)}
    </div>
  )
}
