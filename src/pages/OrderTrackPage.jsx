// src/pages/OrderTrackPage.jsx — public order tracking (/track/<token>): Received → Preparing → Ready → Completed
import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { CheckCircle2, ChefHat, PackageCheck, ClipboardCheck, X, Star } from 'lucide-react'
import toast from 'react-hot-toast'
import { supabase } from '../lib/supabase'
import LanguageSwitcher from '../components/LanguageSwitcher'
import { useTr } from '../lib/tr'
import { addMyOrder } from '../lib/myOrders'
import { ringDoorbell, isAlarmReady, unlockAlarm } from '../lib/alarm'
import SoftwareFeedback from '../components/SoftwareFeedback'
import './OnlineOrder.css'
import PoweredBy from '../components/PoweredBy'

export default function OrderTrackPage() {
  const { token } = useParams()
  const { L } = useTr()
  const [o, setO] = useState(undefined)     // undefined = loading, null = not found
  const [stars, setStars] = useState(0)
  const [comment, setComment] = useState('')
  const [sending, setSending] = useState(false)
  const [soundReady, setSoundReady] = useState(isAlarmReady())
  const [sim, setSim] = useState(false)                         // test mode: pretend the order is completed
  const [lastPayload, setLastPayload] = useState(null)
  const prevDS = useRef(undefined)
  // test mode is switched on with  ?sbtest=1  (off with ?sbtest=0) — invisible to normal customers
  const [test] = useState(() => {
    try {
      const v = new URLSearchParams(window.location.search).get('sbtest')
      if (v === '1') localStorage.setItem('sb_test', '1'); if (v === '0') localStorage.removeItem('sb_test')
      return localStorage.getItem('sb_test') === '1'
    } catch { return false }
  })
  useEffect(() => { document.body.classList.add('sb-no-report'); return () => document.body.classList.remove('sb-no-report') }, [])

  // doorbell when the rider taps "I'm at the door"
  useEffect(() => {
    const ds = o ? o.delivery_status : undefined
    if (ds === 'arrived' && prevDS.current !== 'arrived') setSoundReady(ringDoorbell())
    prevDS.current = ds
  }, [o && o.delivery_status])

  useEffect(() => {
    let stop = false
    async function load() {
      try {
        const { data } = await supabase.rpc('get_online_order', { p_token: token })
        if (!stop) setO(data || null)
        if (data && data.slug) addMyOrder(data.slug, { token, no: data.order_number, at: new Date(data.created_at).getTime(), total: data.total, type: data.type })   // opening any tracking link saves it to this phone's list
      } catch { /* keep last */ }
    }
    load()
    const iv = setInterval(load, 8000)
    return () => { stop = true; clearInterval(iv) }
  }, [token])

  if (o === undefined) return <div className="oo-center">⏳ {L('Loading...', 'load වෙමින්...', 'ஏற்றுகிறது...')}</div>
  if (o === null) return <div className="oo-center"><div style={{ fontSize: 42 }}>😕</div><h2>{L('Order not found', 'ඇණවුම හමු නොවීය', 'ஆர்டர் கிடைக்கவில்லை')}</h2></div>

  const money = n => `${o.currency === 'LKR' ? 'Rs.' : o.currency} ${Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}`
  const realStage = o.status === 'cancelled' ? -1 : o.delivery_status === 'delivered' ? 3 : (o.delivery_status === 'picked' || o.delivery_status === 'arrived') ? 2 : ['pending', 'confirmed'].includes(o.status) ? 0 : o.status === 'preparing' ? 1 : o.status === 'ready' || (o.type === 'delivery' && o.status === 'billed') ? 2 : 3
  const stage = test && sim ? 3 : realStage
  const delivery = o.type === 'delivery'
  const arrived = o.delivery_status === 'arrived' && stage < 3
  const reviewDone = !!o.review_stars || o.review_enabled === false
  const canReview = stage >= 3 && !o.review_stars
  async function sendReview() {
    if (!stars || sending) return
    setSending(true)
    try {
      const { error } = await supabase.rpc('rate_online_order', { p_token: token, p_stars: stars, p_comment: comment })
      if (error) throw error
      toast.success(L('Thank you for your feedback!', 'ඔබේ අදහසට ස්තූතියි!', 'உங்கள் கருத்துக்கு நன்றி!'))
      const { data } = await supabase.rpc('get_online_order', { p_token: token }); if (data) setO(data)
    } catch (e) { toast.error((e && e.message) || 'Failed') }
    setSending(false)
  }
  const waiting = stage === 0 && o.accepted === false          // restaurant has not pressed Accept yet
  const payTxt = { card_on_delivery: '💳 ' + L('Card at the door', 'card machine එකෙන්', 'கார்டு இயந்திரம்'), bank_transfer: '🏦 ' + L('Bank transfer', 'Bank transfer', 'வங்கி பரிமாற்றம்'), qr_pay: '📲 ' + L('QR pay', 'QR pay', 'QR கட்டணம்') }[o.payment_pref] || '💵 ' + L('Cash', 'Cash', 'பணம்')
  const steps = [
    { Icon: ClipboardCheck, t: waiting ? L('Order sent', 'ඇණවුම යැවුවා', 'ஆர்டர் அனுப்பப்பட்டது') : L('Order accepted', 'ඇණවුම භාර ගත්තා', 'ஆர்டர் ஏற்கப்பட்டது') },
    { Icon: ChefHat,        t: L('Preparing', 'සූදානම් කරමින්', 'தயாராகிறது') },
    { Icon: PackageCheck,   t: delivery ? (o.delivery_status === 'arrived' ? L('Your rider is at the door 🔔', 'Rider දොර ගාව 🔔', 'ரைடர் வாசலில் 🔔') : o.delivery_status === 'picked' ? L('On the way 🛵', 'එනවා 🛵', 'வழியில் 🛵') : L('Ready — on the way soon', 'සූදානම් — ඉක්මනින් එනවා', 'தயார் — விரைவில் வரும்')) : L('Ready for pickup', 'රැගෙන යන්න සූදානම්', 'பிக்கப்புக்குத் தயார்') },
    { Icon: CheckCircle2,   t: L('Completed', 'අවසන්', 'முடிந்தது') },
  ]

  return (
    <div className="oo-page">
      <header className="oo-head">
        <div className="oo-brand"><span className="oo-logo">🍽️</span><div><b>{o.restaurant}</b><small>{o.order_number}</small></div></div>
        <LanguageSwitcher className="light" />
      </header>
      <div className="oo-body" style={{ maxWidth: 560 }}>
        {stage === -1 ? (
          <div className="oo-track-cancel"><X size={40} /><h2>{L('Order cancelled', 'ඇණවුම අවලංගුයි', 'ஆர்டர் ரத்து')}</h2><p>{L('Please contact the restaurant.', 'අවන්හලට අමතන්න.', 'உணவகத்தைத் தொடர்புகொள்ளவும்.')}</p></div>
        ) : (
          <>
            <h2 className="oo-track-h">{stage >= 3 ? L('Thank you! Enjoy your meal 🎉', 'ස්තූතියි! රසවිඳින්න 🎉', 'நன்றி! சுவைத்து மகிழுங்கள் 🎉') : `${L('Hi', 'ආයුබෝවන්', 'வணக்கம்')} ${o.customer_name || ''}`}</h2>
            {test && (
              <div className="oo-test">
                <b>🧪 TEST MODE</b> — {L('feedback is saved as test data and the Google link is hidden.', 'feedback test data ලෙස සේව් වේ, Google link එක hide වේ.', 'கருத்து test தரவாக சேமிக்கப்படும்; Google இணைப்பு மறைக்கப்படும்.')}
                <div className="oo-test-btns">
                  <button onClick={() => setSim(v => !v)}>{sim ? '↩ Real status' : '▶ Simulate: order completed'}</button>
                  <button onClick={async () => { try { await supabase.rpc('reset_test_software_feedback', { p_token: token }); const { data } = await supabase.rpc('get_online_order', { p_token: token }); if (data) setO(data); setLastPayload(null); toast.success('Test feedback reset') } catch (e) { toast.error((e && e.message) || 'Failed') } }}>🗑 Reset test feedback</button>
                  <button onClick={() => { try { localStorage.removeItem('sb_test') } catch { /* ignore */ } window.location.search = '' }}>✖ Exit</button>
                </div>
                {lastPayload && <pre>{JSON.stringify(lastPayload, null, 2)}</pre>}
              </div>
            )}
            {arrived && (
              <div className="oo-arrived">
                🔔 {L('Your rider is at your door!', 'ඔබේ rider දොර ගාව!', 'உங்கள் ரைடர் வாசலில் இருக்கிறார்!')}
                {!soundReady && <button onClick={() => { unlockAlarm(); setSoundReady(ringDoorbell()) }}>🔊 {L('Tap to hear the doorbell', 'doorbell සද්දය අහන්න ඔබන්න', 'கதவு மணியைக் கேட்க தட்டவும்')}</button>}
              </div>
            )}
            {waiting && <div className="oo-waiting">⏳ {L('Waiting for the restaurant to accept your order…', 'අවන්හල ඔබේ ඇණවුම භාර ගන්නකම් රැඳී සිටී…', 'உணவகம் உங்கள் ஆர்டரை ஏற்கக் காத்திருக்கிறது…')}{o.restaurant_phone ? <> <a href={`tel:${o.restaurant_phone}`}>📞 {o.restaurant_phone}</a></> : null}</div>}
            {stage < 3 && <p className="oo-track-sub">{L('Estimated time', 'ඇස්තමේන්තු කාලය', 'மதிப்பிடப்பட்ட நேரம்')}: ~{o.prep_min} {L('min', 'මිනි.', 'நிமி.')}</p>}
            <ol className="oo-steps">
              {steps.map((s, i) => (
                <li key={i} className={i < stage || stage >= 3 ? 'done' : i === stage ? 'now' : ''}><span className="oo-dot"><s.Icon size={20} /></span><span>{s.t}</span></li>
              ))}
            </ol>
          </>
        )}
        <div className="oo-card">
          <b>{delivery ? '🛵 ' + L('Delivery', 'Delivery', 'டெலிவரி') : '🏪 ' + L('Pickup', 'Pickup', 'பிக்கப்')} · {payTxt}</b>
          <div className="oo-lines" style={{ marginTop: 10 }}>
            {(o.items || []).map((it, i) => <div key={i} className="oo-line"><span className="oo-line-n">{it.quantity} × {it.name}</span><b>{money(Number(it.price) * it.quantity)}</b></div>)}
          </div>
          {Number(o.delivery_fee) > 0 && <div className="oo-line"><span className="oo-line-n">{L('Delivery fee', 'Delivery ගාස්තුව', 'டெலிவரி கட்டணம்')}</span><b>{money(o.delivery_fee)}</b></div>}
          <div className="oo-sum"><div className="oo-total"><span>{L('Total', 'මුළු එකතුව', 'மொத்தம்')}</span><span>{money(o.total)}</span></div></div>
        </div>
        <p className="oo-track-note">{L('This page updates by itself. Keep it open or save the link.', 'මෙම පිටුව ඉබේම යාවත්කාලීන වේ. විවෘතව තබන්න හෝ link එක save කරගන්න.', 'இந்தப் பக்கம் தானாகப் புதுப்பிக்கப்படும். திறந்து வைக்கவும் அல்லது இணைப்பைச் சேமிக்கவும்.')}</p>
        {delivery && o.rider_name && stage >= 0 && stage < 3 && o.delivery_status && (
          <div className="oo-card" style={{ marginTop: 12 }}>
            <b>🛵 {L('Your rider', 'ඔබේ rider', 'உங்கள் ரைடர்')}: {o.rider_name}</b>
            {o.rider_phone && <a href={`tel:${o.rider_phone}`} className="oo-back" style={{ padding: 4, textAlign: 'left' }}>📞 {o.rider_phone}</a>}
          </div>
        )}
        {stage >= 3 && o.review_enabled !== false && (
          <div className="oo-card oo-review" style={{ marginTop: 12 }}>
            {o.review_stars ? (
              <b>{L('Thanks for rating us', 'ඇගයීමට ස්තූතියි', 'மதிப்பீட்டிற்கு நன்றி')} {'⭐'.repeat(o.review_stars)}</b>
            ) : (<>
              <b>{L('How was everything?', 'හැමදේම කොහොමද?', 'எல்லாம் எப்படி இருந்தது?')}</b>
              <div className="oo-stars">{[1, 2, 3, 4, 5].map(n => <button key={n} type="button" onClick={() => setStars(n)} aria-label={`${n}`}><Star size={32} fill={n <= stars ? '#f59e0b' : 'none'} color="#f59e0b" /></button>)}</div>
              <textarea rows={2} value={comment} onChange={e => setComment(e.target.value)} maxLength={500} placeholder={L('Comment (optional)', 'අදහසක් (අත්‍යවශ්‍ය නොවේ)', 'கருத்து (விருப்பம்)')} />
              <button className="oo-place" disabled={!stars || sending} onClick={sendReview}>{L('Send', 'යවන්න', 'அனுப்பு')}</button>
            </>)}
            {o.google_review_url && <a className="oo-google" href={o.google_review_url} target="_blank" rel="noreferrer">⭐ {L('Also leave a Google review', 'Google review එකක්ත් දාන්න', 'Google மதிப்புரையும் இடுங்கள்')}</a>}
          </div>
        )}
        {stage >= 3 && o.sf_enabled !== false && (reviewDone || test) && <SoftwareFeedback key={test ? 't' : 'r'} order={o} token={token} test={test} onPayload={setLastPayload} />}
        {o.slug && <Link className="oo-back" to={`/order/${o.slug}/orders`}>🧾 {L('My orders', 'මගේ ඇණවුම්', 'என் ஆர்டர்கள்')}</Link>}
        {o.slug && <Link className="oo-back" to={`/order/${o.slug}`}>← {L('Back to menu', 'Menu එකට ආපසු', 'மெனுவுக்குத் திரும்பு')}</Link>}
        <PoweredBy />
      </div>
    </div>
  )
}
