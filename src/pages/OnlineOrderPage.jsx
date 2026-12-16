// src/pages/OnlineOrderPage.jsx — public online ordering page (/order/<slug>): pickup or delivery, pay cash or card machine at the door (EN / සිං / த)
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import { Search, Plus, Minus, ShoppingBag, X, Store, Truck, Banknote, CreditCard } from 'lucide-react'
import { supabase } from '../lib/supabase'
import LanguageSwitcher from '../components/LanguageSwitcher'
import { useTr } from '../lib/tr'
import './OnlineOrder.css'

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

  async function place() {
    if (placing || lock.current) return
    if (form.name.trim().length < 2) { toast.error(L('Please enter your name', 'ඔබේ නම ඇතුළත් කරන්න', 'உங்கள் பெயரை உள்ளிடவும்')); return }
    if (form.phone.replace(/[^0-9+]/g, '').length < 7) { toast.error(L('Please enter a phone number', 'දුරකථන අංකයක් ඇතුළත් කරන්න', 'தொலைபேசி எண்ணை உள்ளிடவும்')); return }
    if (mode === 'delivery' && form.address.trim().length < 5) { toast.error(L('Please enter the delivery address', 'Delivery ලිපිනය ඇතුළත් කරන්න', 'டெலிவரி முகவரியை உள்ளிடவும்')); return }
    if (belowMin) { toast.error(`${L('Minimum order is', 'අවම ඇණවුම', 'குறைந்தபட்ச ஆர்டர்')} ${money(shop.min_order)}`); return }
    lock.current = true; setPlacing(true)
    try {
      const { data, error } = await supabase.rpc('place_online_order', {
        p_slug: slug, p_name: form.name.trim(), p_phone: form.phone.trim(), p_type: mode,
        p_address: mode === 'delivery' ? form.address.trim() : '', p_pay: form.pay, p_notes: form.notes.trim(),
        p_items: lines.map(l => ({ id: l.id, qty: l.qty })),
      })
      if (error || !data) throw error || new Error('failed')
      try { localStorage.setItem(KEY, JSON.stringify({ name: form.name, phone: form.phone, address: form.address, pay: form.pay })) } catch { /* ignore */ }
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
        <LanguageSwitcher className="light" />
      </header>

      <div className="oo-body">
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
              <label>{L('Notes (optional)', 'සටහන් (අත්‍යවශ්‍ය නොවේ)', 'குறிப்புகள் (விருப்பம்)')}<textarea rows={2} value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} /></label>
            </div>

            <div className="oo-pay">
              <button className={form.pay === 'cash' ? 'on' : ''} onClick={() => setForm(f => ({ ...f, pay: 'cash' }))}><Banknote size={20} /> {mode === 'delivery' ? L('Cash on delivery', 'Delivery එකේදී cash', 'டெலிவரியில் பணம்') : L('Cash at pickup', 'Pickup එකේදී cash', 'பிக்கப்பில் பணம்')}</button>
              {shop.card_ok && <button className={form.pay === 'card_on_delivery' ? 'on' : ''} onClick={() => setForm(f => ({ ...f, pay: 'card_on_delivery' }))}><CreditCard size={20} /> {mode === 'delivery' ? L('Card on delivery', 'Delivery එකේදී card', 'டெலிவரியில் கார்டு') : L('Card at pickup', 'Pickup එකේදී card', 'பிக்கப்பில் கார்டு')}</button>}
            </div>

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
    </div>
  )
}
