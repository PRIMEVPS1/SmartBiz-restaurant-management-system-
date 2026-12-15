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
import { useTr } from '../lib/tr'
import { agentAlive, agentApi } from '../lib/printAgent'
import './PrintStationPage.css'

const LS_ST  = 'sb-print-stations'
const LS_RUN = 'sb-print-running'
const STATIONS = [{ k: 'kitchen', label: '🍳 Kitchen' }, { k: 'bar', label: '🍹 Bar' }]
const sleep = ms => new Promise(r => setTimeout(r, ms))
const readLS = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d } catch { return d } }

export default function PrintStationPage() {
  const { L } = useTr()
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
    if (!pw) return toast.error(L('Enter your password', 'ඔබේ මුරපදය ඇතුළත් කරන්න', 'உங்கள் கடவுச்சொல்லை உள்ளிடவும்'))
    setABusy(true)
    try {
      await agentApi('/api/login', { URL: import.meta.env.VITE_SUPABASE_URL, AnonKey: import.meta.env.VITE_SUPABASE_ANON_KEY, Email: user?.email, Password: pw })
      setPw(''); toast.success(L('Print Agent connected ✅', 'Print Agent සම්බන්ධ වුණා ✅', 'Print Agent இணைக்கப்பட்டது ✅')); refreshAgent()
    } catch (e) { toast.error(e.message || L('Could not connect', 'සම්බන්ධ විය නොහැක', 'இணைக்க முடியவில்லை')) }
    setABusy(false)
  }
  async function saveAgent(extra = {}) {
    try { await agentApi('/api/config', { printers: pmap, ...extra }); toast.success(L('Saved', 'සුරකිනා ලදී', 'சேமிக்கப்பட்டது')); refreshAgent() }
    catch (e) { toast.error(e.message) }
  }
  async function testAgent(role) {
    try { await agentApi('/api/config', { printers: pmap }); await agentApi('/api/test', { Role: role, role }); toast.success(L('Test page sent', 'පරීක්ෂණ පිටුව යැවුවා', 'சோதனைப் பக்கம் அனுப்பப்பட்டது')) }
    catch (e) { toast.error(L('Test failed: ', 'පරීක්ෂණය අසාර්ථකයි: ', 'சோதனை தோல்வி: ') + e.message) }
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
      <div className="topbar"><div className="topbar-title">{L('Print Station', 'මුද්‍රණ මධ්‍යස්ථානය', 'அச்சு நிலையம்')} <small>{L('kitchen / bar tickets', 'කුස්සි / බාර් ටිකට්', 'சமையலறை / பார் டிக்கெட்')}</small></div></div>
      <div className="ps-body">
        <div className="card" style={{ maxWidth: 560, marginBottom: 14, borderColor: agentOn ? '#4ade80' : undefined }}>
          <div className="card-head"><div className="card-title">🖨️ Print Agent <small style={{ color: 'var(--t2)' }}>{L('(recommended — many printers, one computer)', '(නිර්දේශිතයි — ප්‍රින්ටර් කිහිපයක්, පරිගණකය එකයි)', '(பரிந்துரைக்கப்படுகிறது — பல அச்சுப்பொறிகள், ஒரே கணினி)')}</small></div></div>
          <div className="card-body">
            {!agentOn && (
              <>
                <div className="ps-hint">
                  {L('Install the small', 'කුඩා', 'சிறிய')} <b>SmartBiz Print Agent</b> {L('once on this Windows computer. After that, Kitchen, Bar and Receipt tickets go to the correct printers automatically — you set everything from this page.', 'මෙම Windows පරිගණකයේ එක් වරක් install කරන්න. ඉන්පසු කුස්සි, බාර් සහ රිසිට් ටිකට් නිවැරදි ප්‍රින්ටර් වලට ඉබේම යයි — සියල්ල මෙම පිටුවෙන් සකසන්න.', 'இந்த Windows கணினியில் ஒருமுறை நிறுவவும். அதன்பிறகு சமையலறை, பார் மற்றும் ரசீது டிக்கெட்டுகள் சரியான அச்சுப்பொறிகளுக்குத் தானாகச் செல்லும் — அனைத்தையும் இந்தப் பக்கத்திலிருந்து அமைக்கவும்.')}
                </div>
                <div className="ps-actions">
                  <a className="btn btn-primary" href="/downloads/SmartBizPrintAgent-Setup.exe" download>{L('⬇ Download Print Agent', '⬇ Print Agent බාගන්න', '⬇ Print Agent பதிவிறக்கு')}</a>
                  <button className="btn" onClick={refreshAgent}>{L('🔄 I installed it — check', '🔄 install කළා — පරීක්ෂා කරන්න', '🔄 நிறுவினேன் — சரிபார்')}</button>
                </div>
              </>
            )}
            {agentOn && agent && !agent.connected && (
              <>
                <div className="ps-hint" style={{ marginBottom: 8 }}>{L('✅ Agent found on this computer. Connect it with your password', '✅ මෙම පරිගණකයේ Agent හමු වුණා. ඔබේ මුරපදයෙන් සම්බන්ධ කරන්න', '✅ இந்தக் கணினியில் Agent கிடைத்தது. உங்கள் கடவுச்சொல்லுடன் இணைக்கவும்')} ({user?.email}):</div>
                <input className="input" type="password" placeholder={L('Your SmartBiz password', 'ඔබේ SmartBiz මුරපදය', 'உங்கள் SmartBiz கடவுச்சொல்')} value={pw} onChange={e => setPw(e.target.value)} onKeyDown={e => e.key === 'Enter' && linkAgent()} />
                <div className="ps-actions"><button className="btn btn-primary" disabled={aBusy} onClick={linkAgent}>{aBusy ? L('Connecting…', 'සම්බන්ධ වෙමින්…', 'இணைக்கிறது…') : L('🔗 Connect', '🔗 සම්බන්ධ කරන්න', '🔗 இணை')}</button></div>
              </>
            )}
            {agentOn && agent?.connected && (
              <>
                <div className="ps-hint" style={{ marginBottom: 10 }}>{L('✅ Connected to', '✅ සම්බන්ධයි:', '✅ இணைக்கப்பட்டது:')} <b>{agent.tenant}</b>. {L('Choose which printer each part uses (leave empty = not used on this computer):', 'එක් එක් කොටස භාවිතා කරන ප්‍රින්ටරය තෝරන්න (හිස්ව තැබුවොත් = මෙම පරිගණකයේ භාවිතා නොකරයි):', 'ஒவ்வொரு பகுதியும் பயன்படுத்தும் அச்சுப்பொறியைத் தேர்ந்தெடுக்கவும் (காலி = இந்தக் கணினியில் பயன்படுத்தாது):')}</div>
                {[['kitchen', L('🍳 Kitchen', '🍳 කුස්සිය', '🍳 சமையலறை')], ['bar', L('🍹 Bar', '🍹 බාර්', '🍹 பார்')], ['receipt', L('🧾 Bill receipt', '🧾 බිල් රිසිට්', '🧾 பில் ரசீது')]].map(([role, label]) => {
                  const cur = pmap[role] || '', isIp = cur.startsWith('tcp:')
                  return (
                    <div key={role} style={{ display: 'grid', gridTemplateColumns: '96px 1fr 1fr auto', gap: 8, alignItems: 'center', marginBottom: 8 }}>
                      <b style={{ fontSize: 13 }}>{label}</b>
                      <select className="input" value={!isIp ? cur.replace(/^win:/, '') : ''} onChange={e => setP(role, 'win', e.target.value)}>
                        <option value="">{L('— not used —', '— භාවිතා නොකරයි —', '— பயன்படுத்தாது —')}</option>
                        {(agent.installed || []).map(n => <option key={n} value={n}>{n}</option>)}
                      </select>
                      <input className="input" placeholder={L('or IP 192.168.1.50', 'හෝ IP 192.168.1.50', 'அல்லது IP 192.168.1.50')} value={isIp ? cur.slice(4) : ''} onChange={e => setP(role, 'ip', e.target.value.trim())} />
                      <button className="btn" onClick={() => testAgent(role)}>{L('Test', 'පරීක්ෂා', 'சோதனை')}</button>
                    </div>
                  )
                })}
                <div className="ps-actions">
                  <button className="btn btn-primary" onClick={() => saveAgent()}>{L('💾 Save printers', '💾 ප්‍රින්ටර් සුරකින්න', '💾 அச்சுப்பொறிகளைச் சேமி')}</button>
                  <button className={`btn ${agent.running ? '' : 'btn-primary'}`} onClick={() => saveAgent({ running: !agent.running })}>{agent.running ? L('⏹ Stop printing', '⏹ මුද්‍රණය නවත්වන්න', '⏹ அச்சிடலை நிறுத்து') : L('▶ Start printing', '▶ මුද්‍රණය අරඹන්න', '▶ அச்சிடத் தொடங்கு')}</button>
                </div>
                <div className={`ps-status ${agent.running ? 'run' : ''}`}>{agent.running ? `${L('🟢 Printing ·', '🟢 මුද්‍රණය වෙමින් ·', '🟢 அச்சிடுகிறது ·')} ${agent.printed} ${L('tickets so far', 'ටිකට් මෙතෙක්', 'டிக்கெட்டுகள் இதுவரை')}` : L('⚪ Stopped', '⚪ නතරයි', '⚪ நிறுத்தப்பட்டது')}{agent.lastErr ? ` · ⚠ ${agent.lastErr}` : ''}</div>
                <div className="ps-hint" style={{ marginTop: 8 }}>{L('When the agent is running you do', 'Agent ක්‍රියාත්මක වන විට පහත "මෙම පරිගණකය මුද්‍රණය කරයි" කොටුව භාවිතා', 'Agent இயங்கும்போது கீழுள்ள "இந்தக் கணினி அச்சிடுகிறது" பெட்டியைப்')} <b>{L('not', 'කිරීම අවශ්‍ය', 'பயன்படுத்த')}</b> {L('need to use the "This computer prints" box below.', 'නැත.', 'தேவையில்லை.')}</div>
              </>
            )}
          </div>
        </div>

        <div className="card" style={{ maxWidth: 560 }}>
          <div className="card-head"><div className="card-title">{L('This computer prints', 'මෙම පරිගණකය මුද්‍රණය කරයි', 'இந்தக் கணினி அச்சிடுகிறது')}</div></div>
          <div className="card-body">
            <div className="ps-chips">
              {STATIONS.map(s => (
                <button key={s.k} className={`ps-chip ${stations.includes(s.k) ? 'on' : ''}`} onClick={() => toggleSt(s.k)}>
                  {stations.includes(s.k) ? '✓ ' : ''}{s.k === 'kitchen' ? L('🍳 Kitchen', '🍳 කුස්සිය', '🍳 சமையலறை') : L('🍹 Bar', '🍹 බාර්', '🍹 பார்')}
                </button>
              ))}
            </div>
            <div className="ps-hint">
              {L('• Only one printer? Keep', '• ප්‍රින්ටරයක් විතරද? තබන්න:', '• ஒரே அச்சுப்பொறியா? வைத்திருங்கள்:')} <b>{L('Kitchen + Bar', 'කුස්සිය + බාර්', 'சமையலறை + பார்')}</b> {L('ticked — each station prints as a separate ticket on this printer.', 'ටික් කර — සෑම මධ්‍යස්ථානයක්ම මෙම ප්‍රින්ටරයේ වෙනම ටිකට් එකක් ලෙස මුද්‍රණය වේ.', 'டிக் செய்து — ஒவ்வொரு நிலையமும் இந்த அச்சுப்பொறியில் தனி டிக்கெட்டாக அச்சாகும்.')}<br />
              {L('• Separate printers? Open this page on each computer and tick only that station.', '• වෙන වෙනම ප්‍රින්ටර්ද? එක් එක් පරිගණකයේ මෙම පිටුව ඇර ඒ මධ්‍යස්ථානය පමණක් ටික් කරන්න.', '• தனித்தனி அச்சுப்பொறிகளா? ஒவ்வொரு கணினியிலும் இந்தப் பக்கத்தைத் திறந்து அந்த நிலையத்தை மட்டும் டிக் செய்யவும்.')}
            </div>
            <div className="ps-actions">
              <button className={`btn ${running ? '' : 'btn-primary'}`} onClick={() => setRunning(r => !r)} disabled={!stations.length}>
                {running ? L('⏹ Stop printing', '⏹ මුද්‍රණය නවත්වන්න', '⏹ அச்சிடலை நிறுத்து') : L('▶ Start printing', '▶ මුද්‍රණය අරඹන්න', '▶ அச்சிடத் தொடங்கு')}
              </button>
              <button className="btn" onClick={() => testPrint('kitchen')}>{L('🖨️ Test Kitchen', '🖨️ කුස්සිය පරීක්ෂා', '🖨️ சமையலறை சோதனை')}</button>
              <button className="btn" onClick={() => testPrint('bar')}>{L('🍹 Test Bar', '🍹 බාර් පරීක්ෂා', '🍹 பார் சோதனை')}</button>
              <button className="btn" onClick={() => testPrint('both')}>{L('🔀 Routing test', '🔀 මාර්ග පරීක්ෂාව', '🔀 வழித்தட சோதனை')}</button>
            </div>
            <div className={`ps-status ${running ? 'run' : ''}`}>
              {running ? (online ? L('🟢 Listening for new orders… keep this page open', '🟢 අලුත් ඇණවුම් බලා සිටී… මෙම පිටුව විවෘතව තබන්න', '🟢 புதிய ஆர்டர்களுக்குக் காத்திருக்கிறது… பக்கத்தைத் திறந்து வைக்கவும்') : L('🟠 Offline — will print when internet returns', '🟠 ඕෆ්ලයින් — ඉන්ටර්නෙට් ආපසු ආවම මුද්‍රණය වේ', '🟠 ஆஃப்லைன் — இணையம் வந்ததும் அச்சாகும்')) : L('⚪ Stopped', '⚪ නතරයි', '⚪ நிறுத்தப்பட்டது')}
            </div>
            <div className="ps-hint" style={{ marginTop: 10 }}>
              {L('Silent printing (no dialog): start Chrome with', 'නිහඬ මුද්‍රණය (dialog නැතුව): Chrome අරඹන්න:', 'அமைதி அச்சிடல் (உரையாடல் இல்லாமல்): Chrome-ஐத் தொடங்கவும்:')} <code>--kiosk-printing</code>. {L('Each computer uses its own default printer. Which dishes go to Kitchen / Bar:', 'සෑම පරිගණකයක්ම තමන්ගේ default ප්‍රින්ටරය භාවිතා කරයි. කුස්සියට / බාර් එකට යන ආහාර:', 'ஒவ்வொரு கணினியும் தன் default அச்சுப்பொறியைப் பயன்படுத்தும். எந்த உணவுகள் சமையலறை / பார்:')} <b>{L('Menu Management → Category → Print station', 'Menu Management → Category → Print station', 'Menu Management → Category → Print station')}</b>.
            </div>
          </div>
        </div>

        <div className="card" style={{ maxWidth: 560, marginTop: 14 }}>
          <div className="card-head"><div className="card-title">{L('Recent tickets', 'මෑත ටිකට්', 'சமீபத்திய டிக்கெட்டுகள்')}</div></div>
          <div className="card-body">
            {log.length === 0 && <div className="ps-hint">{L('No tickets printed yet.', 'තවම ටිකට් මුද්‍රණය වී නැත.', 'இன்னும் டிக்கெட்டுகள் அச்சிடப்படவில்லை.')}</div>}
            {log.map((t, i) => (
              <div className="ps-log" key={t.id + i}>
                <div>
                  <b>{t.stationLabel}</b> · {t.table ? `${L('Table', 'මේසය', 'மேசை')} ${t.table}` : t.type} · {t.order_number}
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
