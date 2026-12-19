// src/pages/OrderTrackPage.jsx — public order tracking (/track/<token>): Received → Preparing → Ready → Completed
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { CheckCircle2, ChefHat, PackageCheck, ClipboardCheck, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import LanguageSwitcher from '../components/LanguageSwitcher'
import { useTr } from '../lib/tr'
import './OnlineOrder.css'

export default function OrderTrackPage() {
  const { token } = useParams()
  const { L } = useTr()
  const [o, setO] = useState(undefined)     // undefined = loading, null = not found

  useEffect(() => {
    let stop = false
    async function load() {
      try {
        const { data } = await supabase.rpc('get_online_order', { p_token: token })
        if (!stop) setO(data || null)
      } catch { /* keep last */ }
    }
    load()
    const iv = setInterval(load, 8000)
    return () => { stop = true; clearInterval(iv) }
  }, [token])

  if (o === undefined) return <div className="oo-center">⏳ {L('Loading...', 'load වෙමින්...', 'ஏற்றுகிறது...')}</div>
  if (o === null) return <div className="oo-center"><div style={{ fontSize: 42 }}>😕</div><h2>{L('Order not found', 'ඇණවුම හමු නොවීය', 'ஆர்டர் கிடைக்கவில்லை')}</h2></div>

  const money = n => `${o.currency === 'LKR' ? 'Rs.' : o.currency} ${Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}`
  const stage = o.status === 'cancelled' ? -1 : ['pending', 'confirmed'].includes(o.status) ? 0 : o.status === 'preparing' ? 1 : o.status === 'ready' ? 2 : 3
  const delivery = o.type === 'delivery'
  const waiting = stage === 0 && o.accepted === false          // restaurant has not pressed Accept yet
  const payTxt = { card_on_delivery: '💳 ' + L('Card at the door', 'card machine එකෙන්', 'கார்டு இயந்திரம்'), bank_transfer: '🏦 ' + L('Bank transfer', 'Bank transfer', 'வங்கி பரிமாற்றம்'), qr_pay: '📲 ' + L('QR pay', 'QR pay', 'QR கட்டணம்') }[o.payment_pref] || '💵 ' + L('Cash', 'Cash', 'பணம்')
  const steps = [
    { Icon: ClipboardCheck, t: waiting ? L('Order sent', 'ඇණවුම යැවුවා', 'ஆர்டர் அனுப்பப்பட்டது') : L('Order accepted', 'ඇණවුම භාර ගත්තා', 'ஆர்டர் ஏற்கப்பட்டது') },
    { Icon: ChefHat,        t: L('Preparing', 'සූදානම් කරමින්', 'தயாராகிறது') },
    { Icon: PackageCheck,   t: delivery ? L('Ready — on the way soon', 'සූදානම් — ඉක්මනින් එනවා', 'தயார் — விரைவில் வரும்') : L('Ready for pickup', 'රැගෙන යන්න සූදානම්', 'பிக்கப்புக்குத் தயார்') },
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
            {waiting && <div className="oo-waiting">⏳ {L('Waiting for the restaurant to accept your order…', 'අවන්හල ඔබේ ඇණවුම භාර ගන්නකම් රැඳී සිටී…', 'உணவகம் உங்கள் ஆர்டரை ஏற்கக் காத்திருக்கிறது…')}{o.restaurant_phone ? <> <a href={`tel:${o.restaurant_phone}`}>📞 {o.restaurant_phone}</a></> : null}</div>}
            {stage < 3 && <p className="oo-track-sub">{L('Estimated time', 'ඇස්තමේන්තු කාලය', 'மதிப்பிடப்பட்ட நேரம்')}: ~{o.prep_min} {L('min', 'මිනි.', 'நிமி.')}</p>}
            <ol className="oo-steps">
              {steps.map((s, i) => (
                <li key={i} className={i < stage ? 'done' : i === stage ? 'now' : ''}><span className="oo-dot"><s.Icon size={20} /></span><span>{s.t}</span></li>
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
        {o.slug && <Link className="oo-back" to={`/order/${o.slug}`}>← {L('Back to menu', 'Menu එකට ආපසු', 'மெனுவுக்குத் திரும்பு')}</Link>}
      </div>
    </div>
  )
}
