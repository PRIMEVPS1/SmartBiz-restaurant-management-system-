// src/pages/PrintStationPage.jsx — Kitchen / Bar order-ticket (KOT) printing
// Open this page on the computer that is connected to a printer and keep it open.
//  • One printer for everything → tick Kitchen + Bar here (each station prints as its own ticket).
//  • Separate kitchen & bar printers → open this page on each computer, tick only its station.
// Each computer prints on ITS OWN default printer. For silent printing start Chrome with --kiosk-printing.
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { supabase } from '../lib/supabase'
import { useStore } from '../store/useStore'
import toast from 'react-hot-toast'
import { agentAlive, agentApi } from '../lib/printAgent'
import './PrintStationPage.css'

const LS_ST  = 'sb-print-stations'
const LS_RUN = 'sb-print-running'
const STATIONS = [{ k: 'kitchen', label: '🍳 Kitchen' }, { k: 'bar', label: '🍹 Bar' }]
const sleep = ms => new Promise(r => setTimeout(r, ms))
const readLS = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d } catch { return d } }

export default function PrintStationPage() {
  const { tenant } = useStore()
  const [stations, setStations] = useState(() => readLS(LS_ST, ['kitchen', 'bar']))
  const [running,  setRunning]  = useState(() => readLS(LS_RUN, false))
  const [log,      setLog]      = useState([])
  const [ticket,   setTicket]   = useState(null)
  const [online,   setOnline]   = useState(navigator.onLine)
  const [agentOn,  setAgentOn]  = useState(false)
  const [agent, setAgent]   = useState(null)      // state reported by the Print Agent
  const [pw, setPw]         = useState('')
  const [pmap, setPmap]     = useState({})
  const [aBusy, setABusy]   = useState(false)
  const user = useStore(s => s.user)
  async function refreshAgent() {
    try { const st = await agentApi('/api/state'); setAgent(st); setAgentOn(true); setPmap(m => Object.keys(m).length ? m : (st.printers || {})) }
    catch { setAgent(null); setAgentOn(false) }
  }
  useEffect(() => { refreshAgent(); const iv = setInterval(refreshAgent, 5000); return () => clearInterval(iv) }, [])
  async function linkAgent() {
    if (!pw) return toast.error('Enter your password')
    setABusy(true)
    try {
      await agentApi('/api/login', { URL: import.meta.env.VITE_SUPABASE_URL, AnonKey: import.meta.env.VITE_SUPABASE_ANON_KEY, Email: user?.email, Password: pw })
      setPw(''); toast.success('Print Agent connected ✅'); refreshAgent()
    } catch (e) { toast.error(e.message || 'Could not connect') }
    setABusy(false)
  }
  async function saveAgent(extra = {}) {
    try { await agentApi('/api/config', { printers: pmap, ...extra }); toast.success('Saved'); refreshAgent() }
    catch (e) { toast.error(e.message) }
  }
  async function testAgent(role) {
    try { await agentApi('/api/config', { printers: pmap }); await agentApi('/api/test', { Role: role, role }); toast.success('Test page sent') }
    catch (e) { toast.error('Test failed: ' + e.message) }
  }
  const setP = (role, kind, v) => setPmap(m => { const n = { ...m }; if (!v) delete n[role]; else n[role] = (kind === 'ip' ? 'tcp:' : 'win:') + v; return n })

  const busy = useRef(false)
  const stRef  = useRef(stations); stRef.current = stations
  const runRef = useRef(running);  runRef.current = running
  const map = useRef({ at: 0, byItem: {} })       // menu_item_id → station

  useEffect(() => { localStorage.setItem(LS_ST, JSON.stringify(stations)) }, [stations])
  useEffect(() => { localStorage.setItem(LS_RUN, JSON.stringify(running)) }, [running])
  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false)
    window.addEventListener('online', on); window.addEventListener('offline', off)
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off) }
  }, [])

  async function loadMap() {
    if (Date.now() - map.current.at < 60000) return
    const [cats, items] = await Promise.all([
      supabase.from('menu_categories').select('id,station').eq('tenant_id', tenant.id),
      supabase.from('menu_items').select('id,category_id').eq('tenant_id', tenant.id),
    ])
    const stOfCat = {}; (cats.data || []).forEach(c => { stOfCat[c.id] = c.station || 'kitchen' })
    const byItem = {}; (items.data || []).forEach(i => { byItem[i.id] = stOfCat[i.category_id] || 'kitchen' })
    map.current = { at: Date.now(), byItem }
  }
  const stOf = i => map.current.byItem[i.menu_item_id] || 'kitchen'

  async function printTickets(tickets) {
    for (const t of tickets) {
      setTicket(t); await sleep(350)
      try { window.print() } catch { /* ignore */ }
      await sleep(600)
    }
    setTicket(null)
  }

  async function check() {
    if (busy.current || !runRef.current || !tenant?.id || !navigator.onLine) return
    busy.current = true
    try {
      await loadMap()
      const base = () => supabase.from('order_items')
        .select('id,name,quantity,notes,created_at,menu_item_id,order_id,orders(order_number,type,restaurant_tables(number))')
        .eq('tenant_id', tenant.id).is('kot_printed_at', null).neq('status', 'cancelled')
        .order('created_at').limit(100)
      let { data, error } = await base().not('accepted_at', 'is', null)      // waiting-for-cashier items are NOT printed
      if (error && /accepted_at/.test(error.message || '')) ({ data, error } = await base())   // SQL patch 11 not run yet
      if (error) throw error
      const mine = (data || []).filter(i => stRef.current.includes(stOf(i)) || stOf(i) === 'none')
      if (!mine.length) return
      // claim first (so two computers never print the same item)
      const { data: claimed, error: ce } = await supabase.from('order_items')
        .update({ kot_printed_at: new Date().toISOString() })
        .in('id', mine.map(i => i.id)).is('kot_printed_at', null).select('id')
      if (ce) throw ce
      const ok = new Set((claimed || []).map(c => c.id))
      const toPrint = mine.filter(i => ok.has(i.id) && stOf(i) !== 'none')
      if (!toPrint.length) return

      const groups = {}
      for (const i of toPrint) {
        const st = stOf(i), key = `${i.order_id}|${st}`
        groups[key] = groups[key] || {
          id: key + '|' + Date.now(), station: st, stationLabel: (STATIONS.find(s => s.k === st)?.label || st).replace(/^\S+\s/, '').toUpperCase(),
          order_number: i.orders?.order_number || '', table: i.orders?.restaurant_tables?.number || '', type: i.orders?.type || '',
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), items: [],
        }
        groups[key].items.push({ name: i.name, quantity: i.quantity, notes: i.notes })
      }
      const tickets = Object.values(groups)
      setLog(l => [...tickets.map(t => ({ ...t, at: new Date() })), ...l].slice(0, 20))
      await printTickets(tickets)
    } catch (e) { console.error('KOT error', e) }
    finally { busy.current = false }
  }

  // realtime + polling
  useEffect(() => {
    if (!running || !tenant?.id) return
    let t
    const kick = () => { clearTimeout(t); t = setTimeout(check, 400) }
    const ch = supabase.channel('kot-' + tenant.id)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'order_items', filter: `tenant_id=eq.${tenant.id}` }, kick)
      .subscribe()
    const iv = setInterval(check, 6000)
    check()
    return () => { clearTimeout(t); clearInterval(iv); supabase.removeChannel(ch) }
  }, [running, tenant?.id])

  const toggleSt = k => setStations(s => s.includes(k) ? s.filter(x => x !== k) : [...s, k])
  const w = tenant?.receipt_width || 80

  // which = 'kitchen' | 'bar' | 'both'  (both = routing test: one ticket per station, each must come out on ITS printer)
  function testPrint(which = 'kitchen') {
    const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    const mk = (st, item) => ({ id: 'test-' + st + Date.now(), station: st, stationLabel: st.toUpperCase() + ' TEST', order_number: '#TEST', table: 'T1', type: 'dine_in', time,
      items: [{ name: item, quantity: 1, notes: 'goes to the ' + st.toUpperCase() + ' printer' }] })
    const list = []
    if (which === 'kitchen' || which === 'both') list.push(mk('kitchen', 'Test Fried Rice'))
    if (which === 'bar'     || which === 'both') list.push(mk('bar', 'Test Mojito'))
    printTickets(list)
  }

  return (
    <div className="page-wrap">
      <div className="topbar"><div className="topbar-title">Print Station <small>kitchen / bar tickets</small></div></div>
      <div className="ps-body">
        <div className="card" style={{ maxWidth: 560, marginBottom: 14, borderColor: agentOn ? '#4ade80' : undefined }}>
          <div className="card-head"><div className="card-title">🖨️ Print Agent <small style={{ color: 'var(--t2)' }}>(recommended — many printers, one computer)</small></div></div>
          <div className="card-body">
            {!agentOn && (
              <>
                <div className="ps-hint">
                  Install the small <b>SmartBiz Print Agent</b> once on this Windows computer. After that, Kitchen, Bar and Receipt tickets
                  go to the correct printers automatically — you set everything from this page.
                </div>
                <div className="ps-actions">
                  <a className="btn btn-primary" href="/downloads/SmartBizPrintAgent-Setup.exe" download>⬇ Download Print Agent</a>
                  <button className="btn" onClick={refreshAgent}>🔄 I installed it — check</button>
                </div>
              </>
            )}
            {agentOn && agent && !agent.connected && (
              <>
                <div className="ps-hint" style={{ marginBottom: 8 }}>✅ Agent found on this computer. Connect it with your password ({user?.email}):</div>
                <input className="input" type="password" placeholder="Your SmartBiz password" value={pw} onChange={e => setPw(e.target.value)} onKeyDown={e => e.key === 'Enter' && linkAgent()} />
                <div className="ps-actions"><button className="btn btn-primary" disabled={aBusy} onClick={linkAgent}>{aBusy ? 'Connecting…' : '🔗 Connect'}</button></div>
              </>
            )}
            {agentOn && agent?.connected && (
              <>
                <div className="ps-hint" style={{ marginBottom: 10 }}>✅ Connected to <b>{agent.tenant}</b>. Choose which printer each part uses (leave empty = not used on this computer):</div>
                {[['kitchen', '🍳 Kitchen'], ['bar', '🍹 Bar'], ['receipt', '🧾 Bill receipt']].map(([role, label]) => {
                  const cur = pmap[role] || '', isIp = cur.startsWith('tcp:')
                  return (
                    <div key={role} style={{ display: 'grid', gridTemplateColumns: '96px 1fr 1fr auto', gap: 8, alignItems: 'center', marginBottom: 8 }}>
                      <b style={{ fontSize: 13 }}>{label}</b>
                      <select className="input" value={!isIp ? cur.replace(/^win:/, '') : ''} onChange={e => setP(role, 'win', e.target.value)}>
                        <option value="">— not used —</option>
                        {(agent.installed || []).map(n => <option key={n} value={n}>{n}</option>)}
                      </select>
                      <input className="input" placeholder="or IP 192.168.1.50" value={isIp ? cur.slice(4) : ''} onChange={e => setP(role, 'ip', e.target.value.trim())} />
                      <button className="btn" onClick={() => testAgent(role)}>Test</button>
                    </div>
                  )
                })}
                <div className="ps-actions">
                  <button className="btn btn-primary" onClick={() => saveAgent()}>💾 Save printers</button>
                  <button className={`btn ${agent.running ? '' : 'btn-primary'}`} onClick={() => saveAgent({ running: !agent.running })}>{agent.running ? '⏹ Stop printing' : '▶ Start printing'}</button>
                </div>
                <div className={`ps-status ${agent.running ? 'run' : ''}`}>{agent.running ? `🟢 Printing · ${agent.printed} tickets so far` : '⚪ Stopped'}{agent.lastErr ? ` · ⚠ ${agent.lastErr}` : ''}</div>
                <div className="ps-hint" style={{ marginTop: 8 }}>When the agent is running you do <b>not</b> need to use the "This computer prints" box below.</div>
              </>
            )}
          </div>
        </div>

        <div className="card" style={{ maxWidth: 560 }}>
          <div className="card-head"><div className="card-title">This computer prints</div></div>
          <div className="card-body">
            <div className="ps-chips">
              {STATIONS.map(s => (
                <button key={s.k} className={`ps-chip ${stations.includes(s.k) ? 'on' : ''}`} onClick={() => toggleSt(s.k)}>
                  {stations.includes(s.k) ? '✓ ' : ''}{s.label}
                </button>
              ))}
            </div>
            <div className="ps-hint">
              • Only one printer? Keep <b>Kitchen + Bar</b> ticked — each station prints as a separate ticket on this printer.<br />
              • Separate printers? Open this page on each computer and tick only that station.
            </div>
            <div className="ps-actions">
              <button className={`btn ${running ? '' : 'btn-primary'}`} onClick={() => setRunning(r => !r)} disabled={!stations.length}>
                {running ? '⏹ Stop printing' : '▶ Start printing'}
              </button>
              <button className="btn" onClick={() => testPrint('kitchen')}>🖨️ Test Kitchen</button>
              <button className="btn" onClick={() => testPrint('bar')}>🍹 Test Bar</button>
              <button className="btn" onClick={() => testPrint('both')}>🔀 Routing test</button>
            </div>
            <div className={`ps-status ${running ? 'run' : ''}`}>
              {running ? (online ? '🟢 Listening for new orders… keep this page open' : '🟠 Offline — will print when internet returns') : '⚪ Stopped'}
            </div>
            <div className="ps-hint" style={{ marginTop: 10 }}>
              Silent printing (no dialog): start Chrome with <code>--kiosk-printing</code>. Each computer uses its own default printer.
              Which dishes go to Kitchen / Bar: <b>Menu Management → Category → Print station</b>.
            </div>
          </div>
        </div>

        <div className="card" style={{ maxWidth: 560, marginTop: 14 }}>
          <div className="card-head"><div className="card-title">Recent tickets</div></div>
          <div className="card-body">
            {log.length === 0 && <div className="ps-hint">No tickets printed yet.</div>}
            {log.map((t, i) => (
              <div className="ps-log" key={t.id + i}>
                <div>
                  <b>{t.stationLabel}</b> · {t.table ? `Table ${t.table}` : t.type} · {t.order_number}
                  <div className="ps-hint">{t.items.map(x => `${x.quantity}× ${x.name}`).join(', ')}</div>
                </div>
                <button className="btn" onClick={() => printTickets([t])}>🔁</button>
              </div>
            ))}
          </div>
        </div>
      </div>

      {ticket && createPortal(
        <div className="print-receipt kot-print" style={{ width: `${w}mm` }}>
          <style>{`@media print { @page { size: ${w}mm auto; margin: 0; } }`}</style>
          <div className="kot-title">*** {ticket.stationLabel} ***</div>
          <div className="kot-big">{ticket.table ? `TABLE ${ticket.table}` : (ticket.type || '').replace('_', ' ').toUpperCase()}</div>
          <div className="kot-meta">{ticket.order_number} · {ticket.time}</div>
          <div className="kot-line" />
          {ticket.items.map((it, i) => (
            <div className="kot-item" key={i}>
              <span className="kot-q">{it.quantity} x</span> {it.name}
              {it.notes && <div className="kot-note">** {it.notes}</div>}
            </div>
          ))}
          <div className="kot-line" />
        </div>, document.body)}
    </div>
  )
}
