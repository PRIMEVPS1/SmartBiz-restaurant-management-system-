// src/pages/OnlineOrderPage.jsx — public online ordering page (/order/<slug>): pickup or delivery, pay cash / card at the door / bank transfer / QR pay, share GPS location, installable as its own app (EN / සිං / த)
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import { Search, Plus, Minus, ShoppingBag, X, Store, Truck, Banknote, CreditCard, MapPin, Landmark, QrCode, Download } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { addMyOrder } from '../lib/myOrders'
import LanguageSwitcher from '../components/LanguageSwitcher'
import { useTr } from '../lib/tr'
import './OnlineOrder.css'
import PoweredBy from '../components/PoweredBy'

const KEY = 'smartbiz-online-customer'

export default function OnlineOrderPage() {
  const { slug } = useParams()
  const navigate = useNavigate()
  const { L, lang } = useTr()
  const [loading, setLoading] = useState(true)
  const [shop, setShop] = useState(null)
  const [cats, setCats] = useState([])
  const [items, setItems] = useState([])
  const [mode, setMode] = useState('takeaway')          // takeaway | delivery
  const [cat, setCat] = useState('all')
  const [q, setQ] = useState('')
  const [cart, setCart] = useState({})                  // id -> qty
  const [sheet, setSheet] = useState(false)
  const [placing, setPlacing] = useState(false)
  const [form, setForm] = useState(() => { try { return { name: '', phone: '', address: '', notes: '', pay: 'cash', ...JSON.parse(localStorage.getItem(KEY) || '{}') } } catch { return { name: '', phone: '', address: '', notes: '', pay: 'cash' } } })
  const lock = useRef(false)
  const [geo, setGeo] = useState(null)                   // { lat, lng, acc }
  const [mine, setMine] = useState(null)                 // my running order (so the customer can come back to it)
  const [fo, setFo] = useState({ no: '', phone: '' })
  useEffect(() => { document.body.classList.add('sb-no-report'); return () => document.body.classList.remove('sb-no-report') }, [])
  useEffect(() => {
    // the customer left the tracking page → show their running order again
    let stop = false
    ;(async () => {
      try {
        const last = JSON.parse(localStorage.getItem('sb_last_' + slug) || 'null')
        if (!last || !last.token || Date.now() - last.at > 24 * 3600 * 1000) return
        const { data } = await supabase.rpc('get_online_order', { p_token: last.token })
        if (stop || !data) return
        const finished = data.status === 'cancelled' || data.delivery_status === 'delivered' || ['served', 'completed', 'paid'].includes(data.status) || (data.type !== 'delivery' && data.status === 'billed')
        if (!finished) setMine({ token: last.token, no: data.order_number })
      } catch { /* ignore */ }
    })()
    return () => { stop = true }
  }, [slug])
  async function findOrder() {
    try {
      const { data } = await supabase.rpc('find_online_order', { p_slug: slug, p_phone: fo.phone, p_number: fo.no })
      if (!data) { toast.error(L('No order found with those details', 'ඒ විස්තර වලට ඇණවුමක් හමු නොවීය', 'அந்த விவரங்களுக்கு ஆர்டர் இல்லை')); return }
      navigate(`/track/${data}`)
    } catch { toast.error('Failed') }
  }
  const [geoBusy, setGeoBusy] = useState(false)
  const [installEvt, setInstallEvt] = useState(null)
  const [isStandalone] = useState(() => { try { return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true } catch { return false } })
  const isIOS = typeof navigator !== 'undefined' && /iphone|ipad|ipod/i.test(navigator.userAgent || '')

  // this page installs as its OWN small app (restaurant name, opens straight to this menu) — not the whole POS
  useEffect(() => {
    const onPrompt = e => { e.preventDefault(); setInstallEvt(e) }
    window.addEventListener('beforeinstallprompt', onPrompt)
    return () => window.removeEventListener('beforeinstallprompt', onPrompt)
  }, [])
  useEffect(() => {
    if (!shop) return
    const old = Array.from(document.querySelectorAll('link[rel="manifest"]'))
    let url = null, link = null
    try {
      const origin = window.location.origin
      const mf = {
        id: `${origin}/order/${slug}`, name: shop.name, short_name: String(shop.name || 'Order').slice(0, 12),
        description: `Order online from ${shop.name}`, start_url: `${origin}/order/${slug}`, scope: `${origin}/order/`,
        display: 'standalone', orientation: 'portrait', theme_color: '#0a0f16', background_color: '#0a0f16',
        icons: [
          { src: `${origin}/icons/icon-192.png`, sizes: '192x192', type: 'image/png' },
          { src: `${origin}/icons/icon-512.png`, sizes: '512x512', type: 'image/png' },
          { src: `${origin}/icons/icon-512.png`, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      }
      url = URL.createObjectURL(new Blob([JSON.stringify(mf)], { type: 'application/manifest+json' }))
      old.forEach(l => l.remove())
      link = document.createElement('link'); link.rel = 'manifest'; link.href = url; document.head.appendChild(link)
    } catch { /* keep the default manifest */ }
    const title = document.title
    document.title = `${shop.name} · ${'Order online'}`
    return () => {
      document.title = title
      try { if (link) link.remove(); if (url) URL.revokeObjectURL(url); old.forEach(l => document.head.appendChild(l)) } catch { /* ignore */ }
    }
  }, [shop, slug])

  async function installApp() {
    if (!installEvt) return
    installEvt.prompt()
    try { await installEvt.userChoice } catch { /* ignore */ }
    setInstallEvt(null)
  }

  function getLocation() {
    if (!navigator.geolocation) { toast.error(L('Location is not supported on this phone', 'මෙම දුරකථනයේ location සහාය නැත', 'இந்த தொலைபேசியில் இருப்பிடம் ஆதரிக்கப்படவில்லை')); return }
    setGeoBusy(true)
    const ok = pos => { setGeo({ lat: pos.coords.latitude, lng: pos.coords.longitude, acc: Math.round(pos.coords.accuracy || 0) }); setGeoBusy(false) }
    const fail = err => {
      setGeoBusy(false)
      const ios = /iPhone|iPad|iPod/.test(navigator.userAgent)
      const msg = err.code !== 1
        ? L('No GPS signal. Go near a window and try again.', 'GPS signal නැහැ. ජනේලයක් ළඟට ගිහින් ආයෙ try කරන්න.', 'GPS சிக்னல் இல்லை. ஜன்னல் அருகே சென்று மீண்டும் முயலவும்.')
        : ios
          ? L('Location is blocked. iPhone Settings → Privacy & Security → Location Services → On → Safari Websites → While Using. Open this link in Safari.', 'Location block වෙලා. iPhone Settings → Privacy & Security → Location Services → On → Safari Websites → While Using. මේ link එක Safari එකෙන් open කරන්න.', 'இருப்பிடம் தடுக்கப்பட்டுள்ளது. Settings → Privacy & Security → Location Services → On → Safari Websites → While Using. Safari இல் திறக்கவும்.')
          : L('Location is blocked. Allow location for this site in your browser and try again.', 'Location block වෙලා. Browser එකේ මේ site එකට location අවසර දීලා ආයෙ try කරන්න.', 'இருப்பிடம் தடுக்கப்பட்டுள்ளது. உலாவியில் அனுமதி அளிக்கவும்.')
      toast.error(msg, { duration: 12000 })
    }
    // high accuracy first; if it only times out or has no fix, try once more with normal accuracy
    navigator.geolocation.getCurrentPosition(ok,
      err => err.code === 1 ? fail(err) : navigator.geolocation.getCurrentPosition(ok, fail, { enableHighAccuracy: false, timeout: 15000, maximumAge: 60000 }),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 })
  }

  useEffect(() => {
    (async () => {
      try {
        const { data } = await supabase.rpc('get_online_menu', { p_slug: slug })
        if (data) {
          setShop(data.tenant); setCats(data.categories || []); setItems(data.items || [])
          setMode(data.tenant.pickup ? 'takeaway' : 'delivery')
        }
      } catch (e) { console.error(e) }
      setLoading(false)
    })()
  }, [slug])

  const nm = i => (lang === 'si' && i.name_si) || (lang === 'ta' && i.name_ta) || i.name
  const ds = i => (lang === 'si' && i.description_si) || (lang === 'ta' && i.description_ta) || i.description
  const cn = c => (lang === 'si' && c.name_si) || (lang === 'ta' && c.name_ta) || c.name
  const money = n => `${!shop || shop.currency === 'LKR' ? 'Rs.' : shop.currency} ${Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}`

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase()
    return items.filter(i => (cat === 'all' || i.category_id === cat) &&
      (!s || i.name.toLowerCase().includes(s) || (i.name_si || '').toLowerCase().includes(s) || (i.description || '').toLowerCase().includes(s)))
  }, [items, cat, q])

  const add = (id, d) => setCart(c => { const n = Math.max(0, Math.min(50, (c[id] || 0) + d)); const x = { ...c }; if (n) x[id] = n; else delete x[id]; return x })
  const lines = items.filter(i => cart[i.id]).map(i => ({ ...i, qty: cart[i.id] }))
  const count = lines.reduce((s, l) => s + l.qty, 0)
  const sub = lines.reduce((s, l) => s + Number(l.price) * l.qty, 0)
  const vat = shop && shop.vat_enabled && !shop.prices_include_vat ? sub * Number(shop.tax_rate || 0) / 100 : 0
  const fee = shop && mode === 'delivery' ? Number(shop.delivery_fee || 0) : 0
  const total = sub + vat + fee
  const belowMin = shop && sub < Number(shop.min_order || 0)
  const payOpts = shop ? [
    { id: 'cash', Icon: Banknote, t: mode === 'delivery' ? L('Cash on delivery', 'Delivery එකේදී cash', 'டெலிவரியில் பணம்') : L('Cash at pickup', 'Pickup එකේදී cash', 'பிக்கப்பில் பணம்') },
    ...(shop.card_ok ? [{ id: 'card_on_delivery', Icon: CreditCard, t: mode === 'delivery' ? L('Card on delivery', 'Delivery එකේදී card', 'டெலிவரியில் கார்டு') : L('Card at pickup', 'Pickup එකේදී card', 'பிக்கப்பில் கார்டு') }] : []),
    ...(shop.bank_ok ? [{ id: 'bank_transfer', Icon: Landmark, t: L('Bank transfer', 'Bank transfer', 'வங்கி பரிமாற்றம்') }] : []),
    ...(shop.qr_ok ? [{ id: 'qr_pay', Icon: QrCode, t: L('QR pay', 'QR pay', 'QR கட்டணம்') }] : []),
  ] : []
  const payId = payOpts.some(o => o.id === form.pay) ? form.pay : 'cash'

  async function place() {
    if (placing || lock.current) return
    if (form.name.trim().length < 2) { toast.error(L('Please enter your name', 'ඔබේ නම ඇතුළත් කරන්න', 'உங்கள் பெயரை உள்ளிடவும்')); return }
    if (form.phone.replace(/[^0-9+]/g, '').length < 7) { toast.error(L('Please enter a phone number', 'දුරකථන අංකයක් ඇතුළත් කරන්න', 'தொலைபேசி எண்ணை உள்ளிடவும்')); return }
    if (mode === 'delivery' && form.address.trim().length < 5) { toast.error(L('Please enter the delivery address', 'Delivery ලිපිනය ඇතුළත් කරන්න', 'டெலிவரி முகவரியை உள்ளிடவும்')); return }
    if (mode === 'delivery' && shop.require_location !== false && !geo) { toast.error(L('Please tap “Share my location” so the rider can find you', 'rider ට ඔබව හොයාගන්න “මගේ location එක දෙන්න” ඔබන්න', 'ரைடர் உங்களைக் கண்டுபிடிக்க “என் இருப்பிடத்தைப் பகிர்” அழுத்தவும்')); return }
    if (belowMin) { toast.error(`${L('Minimum order is', 'අවම ඇණවුම', 'குறைந்தபட்ச ஆர்டர்')} ${money(shop.min_order)}`); return }
    lock.current = true; setPlacing(true)
    try {
      const { data, error } = await supabase.rpc('place_online_order', {
        p_slug: slug, p_name: form.name.trim(), p_phone: form.phone.trim(), p_type: mode,
        p_address: mode === 'delivery' ? form.address.trim() : '', p_pay: payId, p_notes: form.notes.trim(),
        p_items: lines.map(l => ({ id: l.id, qty: l.qty })),
        p_lat: mode === 'delivery' && geo ? geo.lat : null, p_lng: mode === 'delivery' && geo ? geo.lng : null,
        p_pay_ref: (payId === 'bank_transfer' || payId === 'qr_pay') ? (form.payRef || '').trim() : null,
      })
      if (error || !data) throw error || new Error('failed')
      try { localStorage.setItem(KEY, JSON.stringify({ name: form.name, phone: form.phone, address: form.address, pay: payId })) } catch { /* ignore */ }
      try { localStorage.setItem('sb_last_' + slug, JSON.stringify({ token: data.token, no: data.order_number, at: Date.now() })) } catch { /* ignore */ }
      addMyOrder(slug, { token: data.token, no: data.order_number, at: Date.now(), total: data.total, type: mode })
      navigate(`/track/${data.token}`)
    } catch (e) {
      toast.error((e && e.message) || L('Order failed. Please try again.', 'ඇණවුම අසාර්ථකයි. නැවත උත්සාහ කරන්න.', 'ஆர்டர் தோல்வி. மீண்டும் முயலவும்.'))
    }
    lock.current = false; setPlacing(false)
  }

  if (loading) return <div className="oo-center">🍽️ {L('Loading menu...', 'Menu එක load වෙමින්...', 'மெனு ஏற்றப்படுகிறது...')}</div>
  if (!shop) return (
    <div className="oo-center">
      <div style={{ fontSize: 42 }}>😕</div>
      <h2>{L('Online ordering is not available', 'ඔන්ලයින් ඇණවුම් දැනට නැත', 'ஆன்லைன் ஆர்டர் தற்போது இல்லை')}</h2>
      <p>{L('Please check the link or contact the restaurant.', 'link එක පරීක්ෂා කරන්න හෝ අවන්හලට අමතන්න.', 'இணைப்பைச் சரிபார்க்கவும் அல்லது உணவகத்தைத் தொடர்புகொள்ளவும்.')}</p>
    </div>
  )

  return (
    <div className="oo-page">
      <header className="oo-head">
        <div className="oo-brand">
          {shop.logo_url ? <img src={shop.logo_url} alt="" /> : <span className="oo-logo">🍽️</span>}
          <div><b>{shop.name}</b><small>{L('Order online', 'ඔන්ලයින් ඇණවුම', 'ஆன்லைன் ஆர்டர்')}</small></div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Link className="oo-myorders" to={`/order/${slug}/orders`}>🧾 {L('My orders', 'මගේ ඇණවුම්', 'என் ஆர்டர்கள்')}</Link>
          {installEvt && !isStandalone && <button className="oo-install" onClick={installApp}><Download size={15} /> {L('Install app', 'App install', 'ஆப் நிறுவு')}</button>}
          <LanguageSwitcher className="light" />
        </div>
      </header>

      <div className="oo-body">
        {mine && <Link className="oo-mine" to={`/track/${mine.token}`}>🛵 {L('Your order', 'ඔබේ ඇණවුම', 'உங்கள் ஆர்டர்')} {mine.no} — {L('tap to track', 'බලන්න ඔබන්න', 'கண்காணிக்க தட்டவும்')}</Link>}
        <details className="oo-find">
          <summary>{L('Lost your order link? Find my order', 'Order link එක නැතිවුණාද? මගේ ඇණවුම හොයන්න', 'ஆர்டர் இணைப்பு தொலைந்ததா? என் ஆர்டரைத் தேடு')}</summary>
          <div className="oo-find-row">
            <input placeholder={L('Order no. (e.g. 1015)', 'Order අංකය (උදා 1015)', 'ஆர்டர் எண் (எ.கா. 1015)')} value={fo.no} onChange={e => setFo(f => ({ ...f, no: e.target.value }))} />
            <input placeholder={L('Phone used for the order', 'Order එකට දුන් දුරකථනය', 'ஆர்டருக்கு கொடுத்த தொலைபேசி')} inputMode="tel" value={fo.phone} onChange={e => setFo(f => ({ ...f, phone: e.target.value }))} />
            <button onClick={findOrder}>{L('Find', 'හොයන්න', 'தேடு')}</button>
          </div>
        </details>
        {isIOS && !isStandalone && <div className="oo-ios">📲 {L('Install: tap Share, then “Add to Home Screen”.', 'Install කරන්න: Share ඔබා “Add to Home Screen” තෝරන්න.', 'நிறுவ: Share அழுத்தி “Add to Home Screen” தேர்வு செய்யவும்.')}</div>}
        {shop.pickup && shop.delivery && (
          <div className="oo-mode">
            <button className={mode === 'takeaway' ? 'on' : ''} onClick={() => setMode('takeaway')}><Store size={18} /> {L('Pickup', 'Pickup', 'பிக்கப்')}</button>
            <button className={mode === 'delivery' ? 'on' : ''} onClick={() => setMode('delivery')}><Truck size={18} /> {L('Delivery', 'Delivery', 'டெலிவரி')}</button>
          </div>
        )}
        <div className="oo-info">
          <span>⏱ ~{shop.prep_min} {L('min', 'මිනි.', 'நிமி.')}</span>
          {mode === 'delivery' && <span>🛵 {L('Delivery fee', 'Delivery ගාස්තුව', 'டெலிவரி கட்டணம்')} {money(shop.delivery_fee)}</span>}
          {Number(shop.min_order) > 0 && <span>🧾 {L('Min order', 'අවම ඇණවුම', 'குறைந்தபட்சம்')} {money(shop.min_order)}</span>}
        </div>

        <div className="oo-search"><Search size={18} /><input value={q} onChange={e => setQ(e.target.value)} placeholder={L('Search dishes...', 'කෑම සොයන්න...', 'உணவுகளைத் தேடு...')} /></div>
        <div className="oo-cats">
          <button className={cat === 'all' ? 'on' : ''} onClick={() => setCat('all')}>{L('All', 'සියල්ල', 'அனைத்தும்')}</button>
          {cats.map(c => <button key={c.id} className={cat === c.id ? 'on' : ''} onClick={() => setCat(c.id)}>{c.icon} {cn(c)}</button>)}
        </div>

        <div className="oo-grid">
          {shown.map(i => (
            <div key={i.id} className="oo-item">
              {i.image_url && <img src={i.image_url} alt="" loading="lazy" />}
              <div className="oo-item-main">
                <b>{nm(i)}</b>
                {ds(i) && <p>{ds(i)}</p>}
                <div className="oo-item-foot">
                  <span className="oo-price">{money(i.price)}</span>
                  {cart[i.id] ? (
                    <div className="oo-step"><button onClick={() => add(i.id, -1)}><Minus size={16} /></button><span>{cart[i.id]}</span><button onClick={() => add(i.id, 1)}><Plus size={16} /></button></div>
                  ) : (
                    <button className="oo-add" onClick={() => add(i.id, 1)}><Plus size={16} /> {L('Add', 'එක් කරන්න', 'சேர்')}</button>
                  )}
                </div>
              </div>
            </div>
          ))}
          {!shown.length && <div className="oo-empty">{L('No dishes found', 'කෑම හමු නොවීය', 'உணவுகள் இல்லை')}</div>}
        </div>
      </div>

      {count > 0 && !sheet && (
        <button className="oo-cartbar" onClick={() => setSheet(true)}>
          <span><ShoppingBag size={18} /> {count} {L('items', 'අයිතම', 'பொருட்கள்')}</span>
          <b>{L('View order', 'ඇණවුම බලන්න', 'ஆர்டரைப் பார்')} · {money(sub)}</b>
        </button>
      )}

      {sheet && (
        <div className="oo-overlay" onClick={() => setSheet(false)}>
          <div className="oo-sheet" onClick={e => e.stopPropagation()}>
            <div className="oo-sheet-head"><h3>{L('Your order', 'ඔබේ ඇණවුම', 'உங்கள் ஆர்டர்')}</h3><button onClick={() => setSheet(false)} aria-label="close"><X size={20} /></button></div>

            <div className="oo-lines">
              {lines.map(l => (
                <div key={l.id} className="oo-line">
                  <span className="oo-line-n">{nm(l)}</span>
                  <div className="oo-step"><button onClick={() => add(l.id, -1)}><Minus size={14} /></button><span>{l.qty}</span><button onClick={() => add(l.id, 1)}><Plus size={14} /></button></div>
                  <b>{money(Number(l.price) * l.qty)}</b>
                </div>
              ))}
              {!lines.length && <div className="oo-empty">{L('Your cart is empty', 'ඔබේ cart එක හිස්', 'உங்கள் கூடை காலி')}</div>}
            </div>

            <div className="oo-form">
              <label>{L('Your name', 'ඔබේ නම', 'உங்கள் பெயர்')} *<input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} autoComplete="name" /></label>
              <label>{L('Phone', 'දුරකථන', 'தொலைபேசி')} *<input type="tel" inputMode="tel" value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} autoComplete="tel" /></label>
              {mode === 'delivery' && <label>{L('Delivery address', 'Delivery ලිපිනය', 'டெலிவரி முகவரி')} *<textarea rows={2} value={form.address} onChange={e => setForm(f => ({ ...f, address: e.target.value }))} autoComplete="street-address" /></label>}
              {mode === 'delivery' && (
                <div className="oo-geo">
                  {geo ? (
                    <div className="oo-geo-ok">
                      <span>✅ {L('Location added', 'Location එක එක් කළා', 'இருப்பிடம் சேர்க்கப்பட்டது')}{geo.acc ? ` (±${geo.acc} m)` : ''}</span>
                      <button type="button" onClick={() => setGeo(null)}>{L('Remove', 'ඉවත් කරන්න', 'நீக்கு')}</button>
                    </div>
                  ) : (
                    <button type="button" className="oo-geo-btn" onClick={getLocation} disabled={geoBusy}><MapPin size={18} /> {geoBusy ? L('Getting location...', 'Location ගනිමින්...', 'இருப்பிடம் பெறுகிறது...') : L('Share my location (helps the rider find you)', 'මගේ location එක දෙන්න (rider ට ලේසි වෙනවා)', 'என் இருப்பிடத்தைப் பகிர் (ரைடருக்கு உதவும்)')}</button>
                  )}
                  {geo && geo.acc > 150 && <div className="oo-geo-warn">⚠ {L('Location is rough', 'Location එක නිවැරදි නැහැ', 'இருப்பிடம் துல்லியமாக இல்லை')} (±{geo.acc} m) <button type="button" onClick={getLocation}>{L('Try again outside', 'එළියට ගිහින් නැවත', 'வெளியே சென்று மீண்டும்')}</button></div>}
                  {!geo && <small className="oo-geo-note">{L('Please share your location — without it the rider only has your written address.', 'කරුණාකර location එක දෙන්න — නැත්නම් rider ට තියෙන්නේ ලියපු ලිපිනය විතරයි.', 'இருப்பிடத்தைப் பகிரவும் — இல்லையெனில் ரைடரிடம் எழுதிய முகவரி மட்டுமே இருக்கும்.')}</small>}
                </div>
              )}
              <label>{L('Notes (optional)', 'සටහන් (අත්‍යවශ්‍ය නොවේ)', 'குறிப்புகள் (விருப்பம்)')}<textarea rows={2} value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} /></label>
            </div>

            <div className="oo-pay">
              {payOpts.map(o => <button key={o.id} className={payId === o.id ? 'on' : ''} onClick={() => setForm(f => ({ ...f, pay: o.id }))}><o.Icon size={20} /> {o.t}</button>)}
            </div>
            {payId === 'bank_transfer' && (
              <div className="oo-paybox">
                <b>🏦 {L('Transfer the total to this account', 'මුළු මුදල මෙම ගිණුමට මාරු කරන්න', 'மொத்தத் தொகையை இந்தக் கணக்குக்கு மாற்றவும்')}</b>
                <pre>{shop.bank_details || '—'}</pre>
                <label>{L('Transfer reference / sender name (optional)', 'Transfer reference / යවපු නම (අත්‍යවශ්‍ය නොවේ)', 'பரிமாற்ற குறிப்பு / அனுப்பியவர் பெயர் (விருப்பம்)')}<input value={form.payRef || ''} onChange={e => setForm(f => ({ ...f, payRef: e.target.value }))} maxLength={60} /></label>
                <small>{L('The restaurant confirms your payment before accepting the order.', 'ඔබේ ගෙවීම තහවුරු කළ පසු අවන්හල ඇණවුම භාර ගනී.', 'உங்கள் கட்டணத்தை உறுதிசெய்த பின் உணவகம் ஆர்டரை ஏற்கும்.')}</small>
              </div>
            )}
            {payId === 'qr_pay' && (
              <div className="oo-paybox">
                <b>📲 {L('Scan with your banking app and pay the total', 'ඔබේ bank app එකෙන් scan කර මුළු මුදල ගෙවන්න', 'வங்கி ஆப் மூலம் ஸ்கேன் செய்து மொத்தத் தொகையைச் செலுத்தவும்')}</b>
                {shop.pay_qr_url && <img src={shop.pay_qr_url} alt="QR" className="oo-qrimg" />}
                <label>{L('Payment reference (optional)', 'Payment reference (අත්‍යවශ්‍ය නොවේ)', 'கட்டண குறிப்பு (விருப்பம்)')}<input value={form.payRef || ''} onChange={e => setForm(f => ({ ...f, payRef: e.target.value }))} maxLength={60} /></label>
                <small>{L('The restaurant confirms your payment before accepting the order.', 'ඔබේ ගෙවීම තහවුරු කළ පසු අවන්හල ඇණවුම භාර ගනී.', 'உங்கள் கட்டணத்தை உறுதிசெய்த பின் உணவகம் ஆர்டரை ஏற்கும்.')}</small>
              </div>
            )}

            <div className="oo-sum">
              <div><span>{L('Subtotal', 'උප එකතුව', 'துணைத் தொகை')}</span><span>{money(sub)}</span></div>
              {vat > 0 && <div><span>VAT</span><span>{money(vat)}</span></div>}
              {fee > 0 && <div><span>{L('Delivery fee', 'Delivery ගාස්තුව', 'டெலிவரி கட்டணம்')}</span><span>{money(fee)}</span></div>}
              <div className="oo-total"><span>{L('Total', 'මුළු එකතුව', 'மொத்தம்')}</span><span>{money(total)}</span></div>
            </div>
            {belowMin && <div className="oo-warn">{L('Minimum order is', 'අවම ඇණවුම', 'குறைந்தபட்ச ஆர்டர்')} {money(shop.min_order)}</div>}
            <button className="oo-place" disabled={placing || !lines.length || belowMin} onClick={place}>
              {placing ? L('Placing order...', 'ඇණවුම යවමින්...', 'ஆர்டர் அனுப்புகிறது...') : `${L('Place order', 'ඇණවුම කරන්න', 'ஆர்டர் செய்')} · ${money(total)}`}
            </button>
          </div>
        </div>
      )}
      {/iPhone|iPad|iPod/.test(navigator.userAgent) && !navigator.standalone && (
        <div style={{ textAlign: 'center', fontSize: 14, padding: '16px 20px 0' }}>
          📲 {L('To install on iPhone: open in Safari → tap Share → “Add to Home Screen”.', 'iPhone එකට install කරන්න: Safari එකෙන් open කරලා → Share → “Add to Home Screen”.', 'iPhone இல் நிறுவ: Safari → Share → “Add to Home Screen”.')}
        </div>
      )}
      <PoweredBy />
    </div>
  )
}
