// src/pages/RiderPage.jsx — public rider page (/rider/<token>): the orders assigned to ONE delivery boy. No login — the link is the secret.
import { useEffect, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import { supabase } from '../lib/supabase'
import { ringNewOrder, unlockAlarm } from '../lib/alarm'
import LanguageSwitcher from '../components/LanguageSwitcher'
import { pushSupported, subscribePush } from '../lib/push'
import { useTr } from '../lib/tr'
import './OnlineOrder.css'

export default function RiderPage() {
  const { token } = useParams()
  const { L } = useTr()
  const [d, setD] = useState(undefined)         // undefined loading, null invalid
  const [busy, setBusy] = useState('')
  const [pin, setPin] = useState(() => { try { return localStorage.getItem('rp_' + token) || '' } catch { return '' } })
  const [pinIn, setPinIn] = useState('')
  const [gate, setGate] = useState(null)         // null | 'need_pin' | 'wrong_pin' | 'locked'
  const [pushOn, setPushOn] = useState(() => typeof Notification !== 'undefined' && Notification.permission === 'granted')
  const prev = useRef(null)

  useEffect(() => {
    let stop = false
    async function load() {
      try {
        const { data } = await supabase.rpc('rider_get_orders', { p_token: token, p_pin: pin || null })
        if (stop) return
        if (data && data.error) {
          if (data.error === 'wrong_pin') { try { localStorage.removeItem('rp_' + token) } catch { /* ignore */ } setPin('') }
          setGate(data.error); return
        }
        setGate(null)
        setD(data || null)
        const active = (data?.orders || []).filter(o => o.delivery_status !== 'delivered').length
        if (prev.current !== null && active > prev.current) { ringNewOrder(2); toast(L('🛵 New delivery assigned!', '🛵 අලුත් delivery එකක්!', '🛵 புதிய டெலிவரி!'), { duration: 8000 }) }
        prev.current = active
      } catch { /* keep last */ }
    }
    load()
    const iv = setInterval(load, 8000)
    window.addEventListener('pointerdown', unlockAlarm, { once: true })
    return () => { stop = true; clearInterval(iv) }
  }, [token, pin])

  if (gate) return (
    <div className="oo-center">
      <div style={{ fontSize: 42 }}>🔐</div>
      <h2>{L('Enter your PIN', 'ඔබේ PIN එක ඇතුළත් කරන්න', 'உங்கள் PIN-ஐ உள்ளிடவும்')}</h2>
      {gate === 'wrong_pin' && <p style={{ color: '#ef4444' }}>{L('Wrong PIN', 'PIN එක වැරදියි', 'தவறான PIN')}</p>}
      {gate === 'locked' ? <p style={{ color: '#ef4444' }}>{L('Too many wrong tries. Wait 10 minutes.', 'වැරදි උත්සාහ වැඩියි. විනාඩි 10ක් රැඳී සිටින්න.', 'அதிக தவறான முயற்சிகள். 10 நிமிடம் காத்திருக்கவும்.')}</p> : (
        <>
          <input className="mn-input" inputMode="numeric" maxLength={6} value={pinIn} onChange={e => setPinIn(e.target.value.replace(/\D/g, ''))} style={{ textAlign: 'center', fontSize: 26, letterSpacing: 8, maxWidth: 200 }} autoFocus />
          <button className="btn btn-primary" disabled={pinIn.length < 4} onClick={() => { try { localStorage.setItem('rp_' + token, pinIn) } catch { /* ignore */ } setPin(pinIn); setPinIn('') }}>{L('Open', 'ඇතුල් වන්න', 'திற')}</button>
        </>
      )}
    </div>
  )

  if (d === undefined) return <div className="oo-center">⏳ {L('Loading...', 'load වෙමින්...', 'ஏற்றுகிறது...')}</div>
  if (d === null) return <div className="oo-center"><div style={{ fontSize: 42 }}>🔒</div><h2>{L('Invalid or expired rider link', 'Link එක වැරදියි / ඉවරයි', 'இணைப்பு தவறானது / காலாவதி')}</h2><p>{L('Ask the restaurant for your link.', 'අවන්හලෙන් ඔබේ link එක ඉල්ලන්න.', 'உணவகத்திடம் இணைப்பைக் கேளுங்கள்.')}</p></div>

  const cur = !d.currency || d.currency === 'LKR' ? 'Rs.' : d.currency
  const money = n => `${cur} ${Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}`
  const active = d.orders.filter(o => o.delivery_status !== 'delivered')
  const done = d.orders.filter(o => o.delivery_status === 'delivered')
  const mapUrl = o => o.lat != null && o.lng != null
    ? `https://www.google.com/maps/dir/?api=1&destination=${o.lat},${o.lng}&travelmode=driving`
    : `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(o.address || '')}&travelmode=driving`
  const collects = o => ['cash', 'card_on_delivery'].includes(o.payment_pref)

  async function enablePush() {
    try {
      const sub = await subscribePush()
      const { data } = await supabase.rpc('rider_save_push', { p_token: token, p_pin: pin || null, p_sub: sub })
      if (data && data.ok === false) throw new Error(data.error)
      setPushOn(true)
      toast.success('🔔 ' + L('Alerts are on', 'Alerts on කළා', 'அறிவிப்புகள் இயக்கப்பட்டன'))
    } catch (e) { toast.error(e.message || 'Failed') }
  }

  async function act(o, status) {
    if (busy) return
    if (status === 'delivered' && !window.confirm(collects(o)
      ? L(`Delivered and ${money(o.total)} collected?`, `Delivery කළා, ${money(o.total)} අරන් තියෙනවාද?`, `டெலிவரி முடிந்து ${money(o.total)} பெற்றதா?`)
      : L('Mark as delivered?', 'Delivered ලෙස සලකුණු කරන්නද?', 'டெலிவரி முடிந்ததாகக் குறிக்கவா?'))) return
    setBusy(o.id + status)
    try {
      const { data: res, error } = await supabase.rpc('rider_update_order', { p_token: token, p_order: o.id, p_status: status, p_collected: status === 'delivered' && collects(o) ? Number(o.total) : null, p_pin: pin || null })
      if (error) throw error
      if (res && res.ok === false) throw new Error(res.error === 'wrong_pin' ? 'Wrong PIN' : res.error === 'locked' ? 'Locked, try later' : 'Failed')
      toast.success(status === 'delivered' ? '✅ ' + L('Delivered', 'Delivered', 'டெலிவரி முடிந்தது') : status === 'arrived' ? '🔔 ' + L('Customer notified', 'Customer ට දැනුම් දුන්නා', 'வாடிக்கையாளருக்கு அறிவிக்கப்பட்டது') : '🛵 ' + L('On the way', 'යනවා', 'வழியில்'))
      const { data } = await supabase.rpc('rider_get_orders', { p_token: token, p_pin: pin || null }); if (data && !data.error) setD(data)
    } catch (e) { toast.error(e.message || 'Failed') }
    setBusy('')
  }

  return (
    <div className="oo-page">
      <header className="oo-head">
        <div className="oo-brand"><span className="oo-logo">🛵</span><div><b>{d.rider}</b><small>{d.restaurant}</small></div></div>
        <LanguageSwitcher className="light" />
      </header>
      <div className="oo-body" style={{ maxWidth: 600 }}>
        {pushSupported() && !pushOn && (
          <button className="rd-b2" style={{ width: '100%', minHeight: 48, border: 0, borderRadius: 14, font: 'inherit', fontWeight: 800, marginBottom: 12 }} onClick={enablePush}>🔔 {L('Turn on delivery alerts', 'Delivery alerts on කරන්න', 'டெலிவரி அறிவிப்புகளை இயக்கு')}</button>
        )}
        {Number(d.cash_held) > 0 && <div className="rd-pay collect" style={{ marginBottom: 12 }}>💰 {L('Cash you hold — hand it to the cashier', 'ඔබ ළඟ ඇති cash — cashier ට භාර දෙන්න', 'உங்களிடம் உள்ள பணம் — காசாளரிடம் ஒப்படைக்கவும்')}: <b>{money(d.cash_held)}</b></div>}
        <h3 style={{ margin: '4px 0 10px' }}>{L('My deliveries', 'මගේ deliveries', 'என் டெலிவரிகள்')} ({active.length})</h3>
        {!active.length && <div className="oo-empty">{L('No deliveries right now. This page updates by itself.', 'දැන් deliveries නැහැ. මේ page එක ඉබේම update වෙනවා.', 'தற்போது டெலிவரி இல்லை. இந்தப் பக்கம் தானாகப் புதுப்பிக்கப்படும்.')}</div>}
        {active.map(o => (
          <div key={o.id} className="oo-card rd-card">
            <div className="rd-top"><b>{o.order_number}</b><span className={`rd-chip ${o.delivery_status === 'picked' || o.delivery_status === 'arrived' ? 'go' : ''}`}>{o.delivery_status === 'arrived' ? '📍 ' + L('At the door', 'දොර ගාව', 'வாசலில்') : o.delivery_status === 'picked' ? '🛵 ' + L('On the way', 'යනවා', 'வழியில்') : '📦 ' + L('Assigned', 'Assign කළා', 'ஒதுக்கப்பட்டது')}</span></div>
            <div className="rd-name">👤 {o.customer_name} · <a href={`tel:${o.phone}`}>📞 {o.phone}</a></div>
            {o.address && <div className="rd-addr">📍 {o.address}</div>}
            <a className="rd-map" href={mapUrl(o)} target="_blank" rel="noreferrer">🗺 {L('Navigate in Google Maps', 'Google Maps එකේ යන්න', 'Google Maps-இல் செல்')}{o.lat == null ? ' (' + L('address search', 'ලිපිනයෙන්', 'முகவரி') + ')' : ''}</a>
            <div className="rd-items">{(o.items || []).map((i, k) => <div key={k}>{i.quantity} × {i.name}</div>)}</div>
            <div className={`rd-pay ${collects(o) ? 'collect' : 'paid'}`}>
              {o.payment_pref === 'cash' && <>💵 {L('COLLECT CASH', 'CASH අරගන්න', 'பணம் வாங்கவும்')}: <b>{money(o.total)}</b></>}
              {o.payment_pref === 'card_on_delivery' && <>💳 {L('COLLECT BY CARD MACHINE', 'CARD MACHINE එකෙන් අරගන්න', 'கார்டு இயந்திரத்தில் வாங்கவும்')}: <b>{money(o.total)}</b></>}
              {(o.payment_pref === 'bank_transfer' || o.payment_pref === 'qr_pay') && <>✅ {L('Paid online — collect nothing', 'Online ගෙවලා — මුකුත් අරගන්න එපා', 'ஆன்லைனில் செலுத்தப்பட்டது — எதுவும் வாங்க வேண்டாம்')}</>}
              {Number(o.delivery_fee) > 0 && <small> ({L('incl. delivery', 'delivery ඇතුළුව', 'டெலிவரி உட்பட')} {money(o.delivery_fee)})</small>}
            </div>
            <div className="rd-btns">
              {o.delivery_status !== 'picked' && o.delivery_status !== 'arrived' && <button className="rd-b1" disabled={!!busy} onClick={() => act(o, 'picked')}>🛵 {L('Picked up', 'ගත්තා', 'எடுத்தேன்')}</button>}
              {o.delivery_status === 'picked' && <button className="rd-b1" disabled={!!busy} onClick={() => act(o, 'arrived')}>🔔 {L('I am at the door', 'මම දොර ගාව', 'நான் வாசலில்')}</button>}
              <button className="rd-b2" disabled={!!busy} onClick={() => act(o, 'delivered')}>✅ {collects(o) ? L('Delivered & payment collected', 'Delivered + ගෙවීම ලැබුණා', 'டெலிவரி + பணம் பெற்றேன்') : L('Delivered', 'Delivered', 'டெலிவரி முடிந்தது')}</button>
            </div>
          </div>
        ))}
        {done.length > 0 && (<>
          <h4 style={{ margin: '18px 0 8px', color: 'var(--t2)' }}>{L('Delivered (last 12 h)', 'Delivered (පැය 12)', 'டெலிவரி (12 மணி)')}</h4>
          {done.map(o => <div key={o.id} className="oo-line" style={{ padding: '6px 0' }}><span className="oo-line-n">✅ {o.order_number} · {o.customer_name}</span><b>{o.cash_collected ? money(o.collected_amount) + (o.cash_received ? ' ✔' : ' ⏳') : '—'}</b></div>)}
        </>)}
        {d.restaurant_phone && <a className="oo-back" href={`tel:${d.restaurant_phone}`}>📞 {L('Call the restaurant', 'අවන්හලට call කරන්න', 'உணவகத்தை அழை')}</a>}
      </div>
    </div>
  )
}
