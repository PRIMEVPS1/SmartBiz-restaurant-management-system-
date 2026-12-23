// src/pages/MyOrdersPage.jsx — "My orders": running orders + history of this customer on this phone, no login, no bill number to remember.
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import { supabase } from '../lib/supabase'
import LanguageSwitcher from '../components/LanguageSwitcher'
import { useTr } from '../lib/tr'
import { getMyOrders, addMyOrder, clearMyOrders, orderStatus } from '../lib/myOrders'
import './OnlineOrder.css'
import PoweredBy from '../components/PoweredBy'

export default function MyOrdersPage() {
  const { slug } = useParams()
  const { L } = useTr()
  const navigate = useNavigate()
  const [rows, setRows] = useState(undefined)      // [{ entry, o }]
  const [showHist, setShowHist] = useState(false)
  const [fo, setFo] = useState({ no: '', phone: '' })
  const [tick, setTick] = useState(0)

  useEffect(() => { document.body.classList.add('sb-no-report'); return () => document.body.classList.remove('sb-no-report') }, [])

  useEffect(() => {
    let stop = false
    async function load() {
      const list = getMyOrders(slug).slice(0, 25)
      const out = await Promise.all(list.map(async e => {
        try { const { data } = await supabase.rpc('get_online_order', { p_token: e.token }); return { entry: e, o: data || null } } catch { return { entry: e, o: null } }
      }))
      if (!stop) setRows(out.filter(r => r.o))
    }
    load()
    const iv = setInterval(load, 15000)
    return () => { stop = true; clearInterval(iv) }
  }, [slug, tick])

  async function recover() {
    try {
      const { data } = await supabase.rpc('find_online_orders', { p_slug: slug, p_phone: fo.phone, p_number: fo.no })
      if (!data || !data.length) { toast.error(L('No order found with those details', 'ඒ විස්තර වලට ඇණවුමක් හමු නොවීය', 'அந்த விவரங்களுக்கு ஆர்டர் இல்லை')); return }
      data.forEach(x => addMyOrder(slug, { token: x.token, no: x.no, at: new Date(x.at).getTime(), total: x.total, type: x.type }))
      toast.success(L(`${data.length} order(s) found`, `ඇණවුම් ${data.length}ක් හමු විය`, `${data.length} ஆர்டர்(கள்) கிடைத்தன`))
      setFo({ no: '', phone: '' }); setTick(t => t + 1)
    } catch { toast.error('Failed') }
  }

  const infos = (rows || []).map(r => ({ ...r, st: orderStatus(r.o, L) }))
  const active = infos.filter(r => r.st.active)
  const past = infos.filter(r => !r.st.active)
  const money = (o, n) => `${!o.currency || o.currency === 'LKR' ? 'Rs.' : o.currency} ${Number(n || 0).toLocaleString()}`
  const Card = ({ r }) => (
    <Link className="mo-card" to={`/track/${r.entry.token}`}>
      <div className="mo-top"><b>{r.o.type === 'delivery' ? '🛵' : '🏪'} {r.o.order_number}</b><span className={`mo-chip ${r.st.tone}`}>{r.st.label}</span></div>
      <div className="mo-items">{(r.o.items || []).slice(0, 4).map(i => `${i.quantity}× ${i.name}`).join(' · ')}{(r.o.items || []).length > 4 ? ' …' : ''}</div>
      <div className="mo-bot"><small>{new Date(r.o.created_at).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</small><b>{money(r.o, r.o.total)}</b></div>
    </Link>
  )

  return (
    <div className="oo-page">
      <header className="oo-head">
        <div className="oo-brand"><span className="oo-logo">🧾</span><div><b>{L('My orders', 'මගේ ඇණවුම්', 'என் ஆர்டர்கள்')}</b><small>{rows && rows[0] ? rows[0].o.restaurant : slug}</small></div></div>
        <LanguageSwitcher className="light" />
      </header>
      <div className="oo-body" style={{ maxWidth: 600 }}>
        <Link className="oo-back" to={`/order/${slug}`} style={{ textAlign: 'left', padding: '0 0 10px' }}>← {L('Back to menu', 'Menu එකට ආපසු', 'மெனுவுக்குத் திரும்பு')}</Link>
        {rows === undefined && <div className="oo-empty">⏳ {L('Loading...', 'load වෙමින්...', 'ஏற்றுகிறது...')}</div>}
        {rows && !infos.length && <div className="oo-empty">{L('No orders on this phone yet. Place your first order from the menu!', 'මේ දුරකථනයේ තාම ඇණවුම් නැහැ. Menu එකෙන් පළමු ඇණවුම දාන්න!', 'இந்த தொலைபேசியில் இன்னும் ஆர்டர்கள் இல்லை. மெனுவிலிருந்து முதல் ஆர்டரை செய்யுங்கள்!')}</div>}
        {active.length > 0 && (<>
          <h3 className="mo-h">{L('In progress', 'සිදුවෙමින් පවතී', 'நடைபெறுகிறது')} ({active.length})</h3>
          {active.map(r => <Card key={r.entry.token} r={r} />)}
        </>)}
        {past.length > 0 && (<>
          <button className="mo-hist" onClick={() => setShowHist(v => !v)}>{showHist ? '▾' : '▸'} {L('Past orders', 'පරණ ඇණවුම්', 'கடந்த ஆர்டர்கள்')} ({past.length})</button>
          {showHist && <>
            {past.map(r => <Card key={r.entry.token} r={r} />)}
            <button className="mo-clear" onClick={() => { if (window.confirm(L('Remove the order list from this phone? (Orders stay safe at the restaurant.)', 'මේ දුරකථනයෙන් ඇණවුම් ලැයිස්තුව ඉවත් කරන්නද? (අවන්හලේ ඇණවුම් ඒ ආකාරයෙන්ම තියෙනවා.)', 'இந்த தொலைபேசியிலிருந்து பட்டியலை நீக்கவா? (உணவகத்தில் ஆர்டர்கள் பாதுகாப்பாக இருக்கும்.)'))) { clearMyOrders(slug); setTick(t => t + 1) } }}>🗑 {L('Clear history on this phone', 'මේ දුරකථනයේ history මකන්න', 'இந்த தொலைபேசியில் வரலாற்றை அழி')}</button>
          </>}
        </>)}
        <details className="oo-find" style={{ marginTop: 16 }}>
          <summary>{L('New phone or cleared data? Find my orders', 'අලුත් දුරකථනයක්ද? මගේ ඇණවුම් හොයන්න', 'புதிய தொலைபேசியா? என் ஆர்டர்களைத் தேடு')}</summary>
          <div className="oo-find-row">
            <input placeholder={L('Any order no. (e.g. 1015)', 'ඕනම order අංකයක් (උදා 1015)', 'ஏதேனும் ஆர்டர் எண் (எ.கா. 1015)')} value={fo.no} onChange={e => setFo(f => ({ ...f, no: e.target.value }))} />
            <input placeholder={L('Phone used for the order', 'Order එකට දුන් දුරකථනය', 'ஆர்டருக்கு கொடுத்த தொலைபேசி')} inputMode="tel" value={fo.phone} onChange={e => setFo(f => ({ ...f, phone: e.target.value }))} />
            <button onClick={recover}>{L('Find', 'හොයන්න', 'தேடு')}</button>
          </div>
        </details>
        <PoweredBy />
      </div>
    </div>
  )
}
