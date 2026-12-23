// src/pages/BillingPage.jsx — Full POS with Split Billing + Inventory auto-deduct
import { createPortal } from 'react-dom'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { localGetAll, localPut, offlineWrite } from '../lib/offlineDB'
import { useStore } from '../store/useStore'
import { isOnline } from '../lib/supabase'
import { pushPendingChanges } from '../lib/syncEngine'
import { calcTotals, vatOn, fxLines, serviceRate, corkageAmount } from '../lib/pricing'
import { consumeByRecipe } from '../lib/inventoryEngine'
import { agentAlive, agentPrint } from '../lib/printAgent'
import toast from 'react-hot-toast'
import { ArrowLeft, Search, ShoppingCart, ChefHat, Banknote, CreditCard, Smartphone, Landmark, Bike, Printer, Scissors, Scale, CheckCircle2, Minus, Plus, ChevronUp, Clock, BedDouble } from 'lucide-react'
import { useI18n } from '../lib/i18n'
import { useTr } from '../lib/tr'
import './BillingPage.css'

const PAY_METHODS = [
  { k:'cash',   Icon: Banknote,   tk:'pos.cash',   label:'Cash'   },
  { k:'card',   Icon: CreditCard, tk:'pos.card',   label:'Card'   },
  { k:'mobile', Icon: Smartphone, tk:'pos.mobile', label:'QR / Mobile' },
  { k:'bank',   Icon: Landmark,   tk:'pos.bank',   label:'Bank'   },
  { k:'room',   Icon: BedDouble,  tk:'pos.room',   label:'Charge to room' },
  { k:'rider',  Icon: Bike,       tk:'pos.rider',  label:'Cash on delivery' },   // only for online delivery orders paid in cash to the rider
]

export default function BillingPage() {
  const { orderId } = useParams()
  const navigate    = useNavigate()
  const { tenant, staff } = useStore()
  const { t } = useI18n()
  const { L: tr } = useTr()
  const [panelOpen, setPanelOpen] = useState(false)   // phone: order/bill bottom sheet

  const [order,      setOrder]     = useState(null)
  const [items,      setItems]     = useState([])
  const [menuCats,   setMenuCats]  = useState([])
  const [menuItems,  setMenuItems] = useState([])
  const [activeCat,  setActiveCat] = useState(null)
  const [cart,       setCart]      = useState([])
  const [search,     setSearch]    = useState('')
  const [payMethod,  setPayMethod] = useState('cash')
  const [openStays, setOpenStays] = useState([])
  const [stayId, setStayId] = useState('')
  useEffect(() => {
    if (!tenant?.id) return
    supabase.from('stays').select('id, guest_name, rooms(number)').eq('tenant_id', tenant.id).eq('status', 'open').then(({ data }) => setOpenStays(data || []))
  }, [tenant?.id])
  const [tip,        setTip]       = useState('')
  const [payRef,     setPayRef]    = useState('')
  const [cashGiven,  setCashGiven] = useState('')
  const [discount,   setDiscount]  = useState(0)
  const [discType,   setDiscType]  = useState(() => { try { return localStorage.getItem('smartbiz-disc-type') === 'pct' ? 'pct' : 'amt' } catch { return 'amt' } })   // remembered on this device
  const [scOverride, setScOverride] = useState(null)      // null = use Settings; a number = service charge % for THIS bill only
  const [scEdit,     setScEdit]     = useState(false)
  const pickDiscType = v => { setDiscType(v); try { localStorage.setItem('smartbiz-disc-type', v) } catch { /* ignore */ } }
  const [byob,       setByob]      = useState(0)
  const [loading,    setLoading]   = useState(true)
  const [printing,   setPrinting]  = useState(false)
  const scrollRef = useRef(null)
  const secRefs   = useRef({})
  const spyLock   = useRef(false)

  // Split billing state
  const [splitMode,  setSplitMode]  = useState(false)  // false | 'equal' | 'custom'
  const [splitCount, setSplitCount] = useState(2)
  const [splits,     setSplits]     = useState([])      // [{amount, method, paid}]
  const [splitModal, setSplitModal] = useState(false)

  useEffect(() => { loadAll() }, [orderId, tenant?.id])

  async function loadAll() {
    setLoading(true)
    try { await Promise.all([loadOrder(), loadMenu()]) }
    finally { setLoading(false) }
  }

  async function loadOrder() {
    if (!orderId) return
    if (isOnline() && tenant) {
      const { data } = await supabase.from('orders')
        .select('*, order_items(*), restaurant_tables(number)')
        .eq('id', orderId).single()
      if (data) {
        setOrder(data); setItems(data.order_items || [])
        if (data.source === 'online') {   // customer already chose how to pay → pre-select it
          const m = { cash: data.cash_collected ? 'rider' : 'cash', card_on_delivery: 'card', bank_transfer: 'bank', qr_pay: 'mobile' }[data.payment_pref]
          if (m) setPayMethod(m)
        }
      }
    } else {
      const orders = await localGetAll('orders')
      const o = orders.find(x => x.id === orderId)
      if (o) {
        const allItems = await localGetAll('order_items')
        setOrder(o); setItems(allItems.filter(i => i.order_id === orderId))
      }
    }
  }

  async function loadMenu() {
    if (!tenant) return
    if (isOnline()) {
      const [cRes, iRes] = await Promise.all([
        supabase.from('menu_categories').select('*').eq('tenant_id', tenant.id).eq('active', true).order('sort_order'),
        supabase.from('menu_items').select('*').eq('tenant_id', tenant.id).eq('is_available', true).order('sort_order'),
      ])
      setMenuCats(cRes.data || [])
      setMenuItems(iRes.data || [])
      setActiveCat(cRes.data?.[0]?.id || null)
    } else {
      const cats   = await localGetAll('menu_categories')
      const mitems = await localGetAll('menu_items')
      setMenuCats(cats.filter(c => c.active))
      setMenuItems(mitems.filter(i => i.is_available))
      setActiveCat(cats[0]?.id || null)
    }
  }

  function addToCart(item) {
    setCart(prev => {
      const existing = prev.find(c => c.menu_item_id === item.id)
      if (existing) return prev.map(c => c.menu_item_id === item.id ? { ...c, quantity: c.quantity + 1 } : c)
      return [...prev, { menu_item_id: item.id, name: item.name, price: item.price, quantity: 1, notes: '' }]
    })
    toast.success(`${item.name} added`, { duration: 800 })
  }

  function updateQty(menuItemId, delta) {
    setCart(prev => prev.map(c => c.menu_item_id === menuItemId ? { ...c, quantity: c.quantity + delta } : c).filter(c => c.quantity > 0))
  }

  async function submitCart() {
    if (!cart.length) { toast.error('Cart is empty'); return }
    if (!order)       { toast.error('No active order'); return }
    try {
      const newItems = cart.map(c => ({
        id: crypto.randomUUID(), tenant_id: tenant.id, order_id: order.id,
        menu_item_id: c.menu_item_id, name: c.name, price: c.price,
        quantity: c.quantity, notes: c.notes, status: 'pending',
        synced: false, created_at: new Date().toISOString(),
        // cashier / manager / owner enter orders themselves → no acceptance step
        ...(['owner', 'manager', 'cashier'].includes(staff?.role) ? { accepted_at: new Date().toISOString() } : {}),
      }))
      for (const item of newItems) {
        await offlineWrite('order_items', 'INSERT', item, 'order_items')
      }
      // Auto-deduct inventory (by the restaurant's inventory mode) if online
      if (isOnline()) {
        await consumeInventory(newItems)
      }
      const allItems = [...items, ...newItems]
      await recalcOrder(allItems)
      setItems(allItems); setCart([])
      toast.success(`${newItems.length} item(s) sent to kitchen 🍳`)
    } catch(e) { toast.error('Failed to add items') }
  }

  // ── Inventory auto-deduct ──────────────────────────────
  async function consumeInventory(newItems) {
    const mode = tenant?.inventory_mode || 'simple'
    if (mode === 'off') return
    if (mode === 'simple') return deductInventory(newItems)
    try {
      const low = await consumeByRecipe({ tenant, staff, orderItems: newItems })
      low.forEach(m => toast(`⚠️ Low stock: ${m}`, { duration: 4000 }))
    } catch (e) { console.error('Recipe deduct error:', e) }
  }

  async function deductInventory(orderItems) {
    try {
      for (const oi of orderItems) {
        // Find linked inventory items via menu_item_id
        // We look for inventory_items where name loosely matches (simplified)
        // In production: add a menu_item_inventory_links table
        // For now: deduct using item name matching
        const { data: inv } = await supabase
          .from('inventory_items')
          .select('*')
          .eq('tenant_id', tenant.id)
          .ilike('name', `%${oi.name.split(' ')[0]}%`)
          .limit(1)
        if (inv?.length > 0) {
          const stock = inv[0]
          const newQty = Math.max(0, stock.quantity - oi.quantity)
          await supabase.from('inventory_items').update({ quantity: newQty }).eq('id', stock.id)
          // Log the deduction
          await supabase.from('inventory_log').insert({
            tenant_id: tenant.id, item_id: stock.id, type: 'out',
            quantity: oi.quantity, reason: `Order item: ${oi.name}`, staff_id: staff?.id || null,
          })
          if (newQty <= stock.min_quantity && stock.min_quantity > 0) {
            toast(`⚠️ Low stock: ${stock.name} (${newQty} ${stock.unit} left)`, { duration: 4000 })
          }
        }
      }
    } catch(e) { console.error('Inventory deduct error:', e) }
  }

  async function recalcOrder(allItems) {
    const disc = parseFloat(discount || 0)
    const T = calcTotals({ items: allItems, tenant, discount: disc, discountType: discType, serviceRateOverride: order?.source === 'online' ? 0 : scOverride })
    const subtotal = T.subtotal, sc = T.sc, tax = T.tax
    const total = T.total + (order?.source === 'online' && order?.type === 'delivery' ? Number(order.delivery_fee || 0) : 0)
    const updated  = { ...order, subtotal, service_charge: sc, tax, discount: T.discount, total, status: 'preparing', updated_at: new Date().toISOString() }
    await offlineWrite('orders', 'UPDATE', updated, 'orders')
    setOrder(updated)
  }

  // ── Split billing ──────────────────────────────────────
  function initSplit(mode) {
    const n   = splitCount
    const amt = total / n
    if (mode === 'equal') {
      setSplits(Array.from({ length: n }, (_, i) => ({
        index: i + 1,
        amount: parseFloat(amt.toFixed(2)),
        method: 'cash',
        paid: false,
      })))
    } else {
      setSplits(Array.from({ length: n }, (_, i) => ({
        index: i + 1,
        amount: i === 0 ? parseFloat(total.toFixed(2)) : 0,
        method: 'cash',
        paid: false,
      })))
    }
    setSplitMode(mode)
    setSplitModal(true)
  }

  function updateSplit(idx, field, val) {
    setSplits(prev => prev.map(s => s.index === idx ? { ...s, [field]: val } : s))
  }

  // free the table after the bill is paid
  async function releaseTable() {
    try {
      if (!order?.table_id) return
      if (isOnline()) {
        // update the real table row on the server (the local copy may be missing, e.g. for tables that guests opened through the QR menu)
        const { data: open } = await supabase.from('orders').select('id').eq('table_id', order.table_id).neq('id', order.id)
          .in('status', ['pending', 'confirmed', 'preparing', 'ready', 'served']).limit(1)
        if (open && open.length) return                       // another unpaid order is still open on this table
        const { error } = await supabase.from('restaurant_tables').update({ status: 'available', updated_at: new Date().toISOString() }).eq('id', order.table_id)
        if (!error) {
          try { const lt = (await localGetAll('restaurant_tables')).find(x => x.id === order.table_id); if (lt) await localPut('restaurant_tables', { ...lt, status: 'available' }) } catch { /* local copy is optional */ }
          return
        }
      }
      const all = await localGetAll('restaurant_tables')
      const t = all.find(x => x.id === order.table_id)
      if (t) await offlineWrite('restaurant_tables', 'UPDATE', { ...t, status: 'available', updated_at: new Date().toISOString() }, 'restaurant_tables')
    } catch (e) { console.error('release table', e) }
  }

  // cash received for a bill goes into the open cash shift as a "sale" (Cash Drawer), so expected cash is right at closing
  async function recordCashSale(amount, billNo) {
    if (!(amount > 0) || !isOnline()) return
    try {
      const { data: shift } = await supabase.from('cash_shifts').select('id').eq('tenant_id', tenant.id).eq('status', 'open').order('opened_at', { ascending: false }).limit(1).maybeSingle()
      if (!shift) { toast('⚠ ' + tr('No open cash shift — this cash sale was NOT added to the Cash Drawer', 'ක්‍රියාත්මක cash shift එකක් නැහැ — මේ cash විකුණුම Cash Drawer එකට එකතු වුණේ නැහැ', 'திறந்த cash shift இல்லை — இந்த ரொக்க விற்பனை Cash Drawer-இல் சேரவில்லை'), { duration: 7000 }); return }
      await supabase.from('cash_movements').insert({ tenant_id: tenant.id, shift_id: shift.id, type: 'sale', amount: Number(amount.toFixed(2)), reason: `Bill ${billNo}`, staff_id: staff?.id || null })
    } catch (e) { console.error('cash sale', e) }
  }

  async function settleSplit() {
    const totalSplit = splits.reduce((s, sp) => s + Number(sp.amount), 0)
    if (Math.abs(totalSplit - total) > 0.5) {
      toast.error(`Split total Rs.${totalSplit.toFixed(0)} ≠ bill total Rs.${total.toFixed(0)}`); return
    }
    try {
      const billId = crypto.randomUUID()
      const bill = {
        id: billId, tenant_id: tenant.id, order_id: order.id,
        bill_number: `B-${Date.now().toString().slice(-6)}`,
        subtotal: order.subtotal || subtotal, service_charge: sc,
        tax, discount: T.discount, total,
        byob_bottles: byob, corkage,
        payment_method: 'split', payment_status: 'paid', delivery_fee: delFee,
        cashier_id: staff?.id, paid_at: new Date().toISOString(),
        synced: false, created_at: new Date().toISOString(),
      }
      await offlineWrite('bills', 'INSERT', bill, 'bills')
      await recordCashSale(splits.filter(sp => sp.method === 'cash').reduce((s, sp) => s + Number(sp.amount), 0), bill.bill_number)

      // Insert split records
      for (const sp of splits) {
        await supabase.from('split_bills').insert({
          tenant_id: tenant.id, bill_id: billId,
          split_index: sp.index, amount: Number(sp.amount),
          payment_method: sp.method, paid: true, paid_at: new Date().toISOString(),
        })
      }

      const updated = { ...order, status: 'billed', updated_at: new Date().toISOString() }
      await offlineWrite('orders', 'UPDATE', updated, 'orders')
      await releaseTable()
      pushPendingChanges()
      toast.success('✅ Split bill settled!')
      setSplitModal(false)
      navigate('/tables')
    } catch(e) { toast.error('Split settlement failed') }
  }

  async function settleBill() {
    if (!order) return
    if (payMethod === 'room' && !stayId) { toast.error('Choose a room'); return }
    try {
      const bill = {
        id: crypto.randomUUID(), tenant_id: tenant.id, order_id: order.id,
        bill_number: `B-${Date.now().toString().slice(-6)}`,
        subtotal: order.subtotal || subtotal, service_charge: sc,
        tax, discount: T.discount, total,
        byob_bottles: byob, corkage,
        payment_method: payMethod, payment_status: 'paid',
        delivery_fee: delFee,
        tip: tipN,
        payments: [{ method: payMethod, amount: Number(total.toFixed(2)), ref: payRef || null,
                     cash_given: payMethod === 'cash' && cashGiven ? Number(cashGiven) : null,
                     change: payMethod === 'cash' && Number(cashGiven) > total + tipN ? Number((Number(cashGiven) - total - tipN).toFixed(2)) : 0 }],
        cashier_id: staff?.id, paid_at: new Date().toISOString(),
        synced: false, created_at: new Date().toISOString(),
      }
      if (payMethod === 'room') {
        const { synced, payments, ...row } = bill
        const { error } = await supabase.from('bills').insert({ ...row, stay_id: stayId })
        if (error) { toast.error(error.message); return }
      } else await offlineWrite('bills', 'INSERT', bill, 'bills')
      if (payMethod === 'cash') await recordCashSale(total + tipN, bill.bill_number)
      const updated = { ...order, status: 'billed', updated_at: new Date().toISOString() }
      await offlineWrite('orders', 'UPDATE', updated, 'orders')
      await releaseTable()
      pushPendingChanges()
      toast.success('✅ Bill settled!')
      navigate('/tables')
    } catch(e) { toast.error('Settlement failed') }
  }

  // plain-text receipt for the SmartBiz Print Agent (ESC/POS thermal printers, any brand)
  function buildReceiptJob() {
    const m = n => 'Rs. ' + Number(n || 0).toFixed(2)
    const L = []
    const c = (text, o = {}) => L.push({ text, align: 'center', ...o })
    c(tenant?.name || 'SmartBiz', { bold: true, size: 2 })
    if (tenant?.address) c(tenant.address)
    if (tenant?.phone) c('Tel: ' + tenant.phone)
    if (vatOn(tenant) && tenant?.vat_number) c('VAT No: ' + tenant.vat_number)
    c(vatOn(tenant) ? 'TAX INVOICE' : 'RECEIPT', { bold: true })
    c(new Date().toLocaleString() + (order?.order_number ? ' ' + order.order_number : '') + (order?.restaurant_tables?.number ? ' T' + order.restaurant_tables.number : ''))
    L.push({ rule: true })
    items.filter(i => i.status !== 'cancelled').forEach(i => L.push({ text: `${i.quantity} x ${i.name}`, pair: m(i.price * i.quantity) }))
    L.push({ rule: true })
    L.push({ text: 'Subtotal', pair: m(subtotal) })
    if (sc > 0) L.push({ text: `Service charge ${T.scRate}%`, pair: m(sc) })
    ;(T.levies || []).forEach(lv => L.push({ text: `${lv.name} ${lv.rate}%`, pair: m(lv.amount) }))
    if (vatOn(tenant)) L.push({ text: `VAT ${tenant?.tax_rate}%${T.incl ? ' (incl.)' : ''}`, pair: m(tax) })
    if (T.discount > 0) L.push({ text: 'Discount' + (discType === 'pct' ? ` ${discount}%` : ''), pair: '-' + m(T.discount) })
    if (corkage > 0) L.push({ text: `Corkage (BYOB x${byob})`, pair: m(corkage) })
    if (delFee > 0) L.push({ text: 'Delivery charge', pair: m(delFee) })
    L.push({ rule: true })
    L.push({ text: 'TOTAL', pair: m(total), bold: true, size: 2 })
    fxLines(total, tenant).forEach(f => L.push({ text: `≈ ${f.code}`, pair: f.amount.toFixed(2) }))
    if (tipN > 0) L.push({ text: 'Tip', pair: m(tipN) })
    L.push({ text: 'Paid by', pair: PAY_METHODS.find(p => p.k === payMethod)?.label || payMethod })
    L.push({ rule: true })
    c(tenant?.receipt_footer || 'Thank you! Come again.')
    c('Powered by SmartBiz')
    return { role: 'receipt', lines: L }
  }

  async function printReceipt() {
    setPrinting(true)
    try {
      if (await agentAlive()) {                       // Print Agent installed on this computer → straight to the receipt printer
        await agentPrint(buildReceiptJob())
        toast.success('Receipt sent to the printer 🖨️')
        setPrinting(false)
        return
      }
    } catch (e) {
      toast.error('Print Agent: ' + (e.message || 'failed') + ' — using the browser print instead')
    }
    setTimeout(() => { window.print(); setPrinting(false) }, 300)       // no agent → normal browser print
  }

  // online orders: the customer already saw the final price (no service charge) — the bill must show the same, plus the delivery charge
  const onlineOrder = order?.source === 'online'
  const delFee   = onlineOrder && order?.type === 'delivery' ? Number(order.delivery_fee || 0) : 0
  const riderCash = onlineOrder && order?.payment_pref === 'cash' && !!order?.cash_collected && order?.delivery_status === 'delivered'
  const T        = calcTotals({ items, tenant, discount: discount || 0, discountType: discType, serviceRateOverride: onlineOrder ? 0 : scOverride })
  const subtotal = T.subtotal
  const sc       = T.sc
  const tax      = T.tax
  const corkage  = corkageAmount({ tenant, bottles: byob, subtotal: T.subtotal })
  const corkFee  = Number(tenant?.corkage_fee || 0).toLocaleString()
  const corkNote = tenant?.corkage_type === 'flat' ? `Rs. ${corkFee} ${tr('per bill', 'බිලකට', 'ஒரு பில்லுக்கு')}`
                 : tenant?.corkage_type === 'percent' ? `${corkFee}%` : `Rs. ${corkFee} ${t('pos.each')}`
  const svcTenant = serviceRate(tenant)
  const canEditSC = ['owner', 'manager'].includes(staff?.role)
  const total    = T.total + corkage + delFee
  const tipN     = Number(tip) || 0
  const cartTotal = cart.reduce((s, c) => s + (c.price * c.quantity), 0)

  const sections = useMemo(() => {
    const q = search.trim().toLowerCase()
    const match = m => !q || m.name.toLowerCase().includes(q) || (m.name_si || '').toLowerCase().includes(q)
    const list = menuCats.map(c => ({ cat: c, items: menuItems.filter(m => m.category_id === c.id && match(m)) }))
    const known = new Set(menuCats.map(c => c.id))
    const other = menuItems.filter(m => !known.has(m.category_id) && match(m))
    if (other.length) list.push({ cat: { id: '_other', name: 'Other', icon: '' }, items: other })
    return list.filter(s => s.items.length)
  }, [menuCats, menuItems, search])

  function goCat(id) {
    setActiveCat(id)
    const box = scrollRef.current, el = secRefs.current[id]
    if (!box || !el) return
    spyLock.current = true
    box.scrollTo({ top: el.offsetTop - box.offsetTop - 4, behavior: 'smooth' })
    setTimeout(() => { spyLock.current = false }, 600)
  }
  function onMenuScroll() {
    if (spyLock.current) return
    const box = scrollRef.current
    if (!box) return
    let cur = null
    for (const s of sections) {
      const el = secRefs.current[s.cat.id]
      if (el && el.offsetTop - box.offsetTop - 12 <= box.scrollTop) cur = s.cat.id
    }
    if (cur && cur !== activeCat) setActiveCat(cur)
  }
  const qtyInCart = id => cart.find(c => c.menu_item_id === id)?.quantity || 0

  if (loading) return <div className="empty-state" style={{ padding:'80px' }}>Loading POS...</div>

  const itemCount = items.filter(i => i.status !== 'cancelled').reduce((s, i) => s + Number(i.quantity || 0), 0) + cart.reduce((s, c) => s + c.quantity, 0)
  const due = Math.ceil(total + tipN)
  const quickCash = [...new Set([due, Math.ceil(due / 100) * 100, Math.ceil(due / 500) * 500, Math.ceil(due / 1000) * 1000, Math.ceil(due / 5000) * 5000])]
    .filter(v => v >= due && v > 0).slice(0, 4)

  return (
    <div className="pos-wrap">
      {/* ── LEFT: Menu Panel ── */}
      <div className="pos-menu">
        <div className="topbar">
          <div className="topbar-title">POS <small>{order?.order_number || t('pos.newOrder')}</small></div>
          <button className="btn pos-back" onClick={() => navigate('/tables')}><ArrowLeft size={16} /> {t('pos.back')}</button>
        </div>

        <div className="menu-search-wrap">
          <Search size={18} className="menu-search-ico" />
          <input className="input menu-search" placeholder={t('pos.search')} value={search} onChange={e => setSearch(e.target.value)} />
        </div>

        <div className="menu-cats">
          {sections.map(sec => (
            <button key={sec.cat.id} className={`cat-btn ${activeCat === sec.cat.id ? 'active' : ''}`} onClick={() => goCat(sec.cat.id)}>
              {sec.cat.icon} {sec.cat.name}
            </button>
          ))}
        </div>

        <div className="pos-scroll" ref={scrollRef} onScroll={onMenuScroll}>
          {sections.length === 0 && <div style={{ padding:'40px', textAlign:'center', color:'var(--t2)' }}>{t('pos.noItems')}</div>}
          {sections.map(sec => (
            <section key={sec.cat.id} ref={el => { secRefs.current[sec.cat.id] = el }} className="pos-sec">
              <div className="pos-sec-title">{sec.cat.icon} {sec.cat.name} <small>{sec.items.length}</small></div>
              <div className="pos-tiles">
                {sec.items.map(item => {
                  const q = qtyInCart(item.id)
                  return (
                    <button key={item.id} className={`pos-tile ${q ? 'in' : ''}`} onClick={() => addToCart(item)}>
                      <div className="pt-photo">
                        {item.image_url
                          ? <img src={item.image_url} alt="" loading="lazy" onError={e => { e.target.style.display = 'none' }} />
                          : null}
                        <span className="pt-ph">🍽️</span>
                        {item.badge && <span className="pt-badge">{item.badge}</span>}
                        {item.is_veg && <span className="pt-veg" />}
                        {q > 0 && <span className="pt-qty">{q}</span>}
                      </div>
                      <div className="pt-body">
                        <div className="pt-name">{item.name}</div>
                        <div className="pt-price">Rs. {Number(item.price).toLocaleString()}</div>
                      </div>
                    </button>
                  )
                })}
              </div>
            </section>
          ))}
        </div>
      </div>

      {/* ── RIGHT: Order + Bill ── */}
      <div className={`pos-right ${panelOpen ? 'open' : ''}`}>
        <button className="pos-sheet-bar" onClick={() => setPanelOpen(o => !o)}>
          <span className="psb-left"><ShoppingCart size={19} /> {t('pos.viewOrder')} <b>{itemCount}</b> {t('pos.items')}</span>
          <span className="psb-total">Rs. {Math.round(total + tipN).toLocaleString()} <ChevronUp size={18} className="psb-chev" /></span>
        </button>
        <div className="pos-order">
          <div className="card-head" style={{ borderBottom:'1px solid var(--border)' }}>
            <div className="card-title">
              {order?.restaurant_tables?.number ? `${t('pos.table')} ${order.restaurant_tables.number}` : t('pos.order')}
              {order && <span className="pill pill-pending" style={{ marginLeft:'8px', fontSize:'10px' }}>{order.status}</span>}
            </div>
          </div>

          <div className="order-items-list">
            {items.filter(i => i.status !== 'cancelled').map(item => (
              <div key={item.id} className="oi-row">
                <div className="oi-qty">{item.quantity}×</div>
                <div className="oi-name">{item.name}{item.notes && <div className="oi-note">{item.notes}</div>}
                  {item.accepted_at === null && item.status !== 'cancelled' && <div className="oi-note oi-wait"><Clock size={11} /> {t('pos.waiting')}</div>}</div>
                <div className="oi-price">Rs. {(item.price * item.quantity).toLocaleString()}</div>
              </div>
            ))}
            {items.length === 0 && (
              <div style={{ padding:'24px', textAlign:'center', color:'var(--t2)', fontSize:'13px' }}>{t('pos.noOrderItems')}</div>
            )}
          </div>

          {cart.length > 0 && (
            <div className="cart-section">
              <div className="cart-title"><ShoppingCart size={13} /> {t('pos.cart')}</div>
              {cart.map(c => (
                <div key={c.menu_item_id} className="oi-row cart-row">
                  <div style={{ display:'flex', alignItems:'center', gap:'6px' }}>
                    <button className="qty-btn" onClick={() => updateQty(c.menu_item_id, -1)}><Minus size={14} /></button>
                    <span className="oi-qty">{c.quantity}×</span>
                    <button className="qty-btn" onClick={() => updateQty(c.menu_item_id, +1)}><Plus size={14} /></button>
                  </div>
                  <div className="oi-name">{c.name}</div>
                  <div className="oi-price">Rs. {(c.price * c.quantity).toLocaleString()}</div>
                </div>
              ))}
              <button className="btn btn-primary send-btn" onClick={submitCart}>
                <ChefHat size={18} /> {t('pos.sendKitchen')} · Rs. {cartTotal.toLocaleString()}
              </button>
            </div>
          )}
        </div>

        {/* Bill summary */}
        <div className="bill-summary">
          <div className="bs-row"><span>{t('pos.subtotal')}</span><span>Rs. {subtotal.toLocaleString()}</span></div>
          {!onlineOrder && (svcTenant > 0 || scOverride != null) && (
            <div className="bs-row">
              <span>
                {t('pos.service')} ({T.scRate}%)
                {canEditSC && <button type="button" className="sc-edit" onClick={() => setScEdit(v => !v)} aria-label="edit service charge">✏️</button>}
                {scOverride != null && <em className="sc-flag">{tr('this bill only', 'මෙම බිලට පමණි', 'இந்த பில்லுக்கு மட்டும்')}</em>}
              </span>
              <span>Rs. {sc.toFixed(0)}</span>
            </div>
          )}
          {scEdit && canEditSC && (
            <div className="bs-row sc-edit-row">
              <span>{tr('Service charge for this bill', 'මෙම බිලට service charge', 'இந்த பில்லுக்கான சேவைக் கட்டணம்')}</span>
              <span className="unit-wrap">
                <input type="number" className="discount-input" min="0" max="100" step="0.5" value={scOverride ?? svcTenant}
                       onChange={e => setScOverride(Math.min(100, Math.max(0, Number(e.target.value) || 0)))} /> %
                <button type="button" className="sc-reset" onClick={() => setScOverride(0)}>{tr('Remove', 'ඉවත් කරන්න', 'நீக்கு')}</button>
                <button type="button" className="sc-reset" onClick={() => { setScOverride(null); setScEdit(false) }}>{tr('Reset', 'යළි සකසන්න', 'மீட்டமை')}</button>
              </span>
            </div>
          )}
          {(T.levies || []).map(lv => <div key={lv.name} className="bs-row"><span>{lv.name} ({lv.rate}%)</span><span>Rs. {lv.amount.toFixed(0)}</span></div>)}
          {vatOn(tenant) && <div className="bs-row"><span>{t('pos.vat')} ({tenant?.tax_rate ?? 0}%){T.incl ? ' ' + t('pos.incl') : ''}</span><span>Rs. {tax.toFixed(0)}</span></div>}
          <div className="bs-row">
            <span>{t('pos.discount')}</span>
            <span className="unit-wrap">
              <input type="number" className="discount-input" value={discount} onChange={e => setDiscount(Math.max(0, Number(e.target.value)))} placeholder="0" min="0" max={discType === 'pct' ? 100 : undefined} />
              <span className="unit-sw">
                <button type="button" className={discType === 'amt' ? 'on' : ''} onClick={() => pickDiscType('amt')}>Rs</button>
                <button type="button" className={discType === 'pct' ? 'on' : ''} onClick={() => pickDiscType('pct')}>%</button>
              </span>
            </span>
          </div>
          {discType === 'pct' && T.discount > 0 && <div className="bs-row"><span /><span style={{ color: 'var(--t2)' }}>− Rs. {T.discount.toFixed(0)}</span></div>}
          {Number(tenant?.corkage_fee) > 0 && (
            <div className="bs-row">
              <span>🍾 {t('pos.byob')} ({corkNote})</span>
              <span style={{ display:'flex', alignItems:'center', gap:6 }}>
                <button className="qty-btn" onClick={() => setByob(b => Math.max(0, b - 1))}><Minus size={14} /></button>
                <strong>{byob}</strong>
                <button className="qty-btn" onClick={() => setByob(b => b + 1)}><Plus size={14} /></button>
              </span>
            </div>
          )}
          <div className="bs-divider" />
          {delFee > 0 && <div className="bs-row"><span>🛵 {tr('Delivery charge', 'Delivery ගාස්තුව', 'டெலிவரி கட்டணம்')}</span><span>Rs. {delFee.toFixed(0)}</span></div>}
          <div className="bs-row bs-total"><span>{t('pos.total')}</span><span>Rs. {total.toFixed(0)}</span></div>
          {fxLines(total, tenant).length > 0 && (
            <div className="bs-fx">{fxLines(total, tenant).map(f => <span key={f.code}>≈ {f.code} {f.amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>)}</div>
          )}

          <div className="bs-row">
            <span>{t('pos.tip')}</span>
            <input type="number" className="discount-input" value={tip} onChange={e => setTip(e.target.value)} placeholder="0" min="0" />
          </div>
          {tipN > 0 && <div className="bs-row"><span>{t('pos.customerPays')}</span><strong>Rs. {(total + tipN).toFixed(0)}</strong></div>}

          <div className="pay-label">{t('pos.payMethod')}</div>
          <div className="pay-methods">
            {PAY_METHODS.filter(p => (p.k !== 'rider' || riderCash) && (p.k !== 'room' || openStays.length > 0)).map(p => (
              <button key={p.k} className={`pay-btn ${payMethod === p.k ? 'active' : ''}`} onClick={() => setPayMethod(p.k)}>
                <p.Icon size={22} /><span>{t(p.tk)}</span>
              </button>
            ))}
          </div>

            {payMethod === 'room' && (
              <select className="mn-input" value={stayId} onChange={e => setStayId(e.target.value)}>
                <option value="">— Room —</option>
                {openStays.map(x => <option key={x.id} value={x.id}>{x.rooms?.number} · {x.guest_name}</option>)}
              </select>
            )}
          {payMethod === 'cash' && (
            <>
              <div className="bs-row"><span>{t('pos.cashGiven')}</span>
                <input type="number" className="discount-input" value={cashGiven} onChange={e => setCashGiven(e.target.value)} placeholder="0" min="0" />
              </div>
              {quickCash.length > 0 && (
                <div className="cash-chips">
                  {quickCash.map(v => (
                    <button key={v} type="button" className={`cash-chip ${Number(cashGiven) === v ? 'on' : ''}`} onClick={() => setCashGiven(String(v))}>
                      {v === due ? t('pos.exact') : v.toLocaleString()}
                    </button>
                  ))}
                </div>
              )}
              {Number(cashGiven) > total + tipN && <div className="bs-row"><span>{t('pos.change')}</span><strong>Rs. {(Number(cashGiven) - total - tipN).toFixed(0)}</strong></div>}
            </>
          )}
          {payMethod !== 'cash' && payMethod !== 'room' && (
            <div className="bs-row"><span>{t('pos.ref')}</span>
              <input className="discount-input" style={{ width: 130 }} value={payRef} onChange={e => setPayRef(e.target.value)} placeholder={t('pos.optional')} />
            </div>
          )}
          {payMethod === 'mobile' && tenant?.pay_qr_url && (
            <div style={{ textAlign: 'center', margin: '8px 0' }}>
              <img src={tenant.pay_qr_url} alt="Pay QR" style={{ width: 190, maxWidth: '100%', background: '#fff', borderRadius: 10, padding: 4 }} />
              <div className="split-label">{t('pos.scanPay')} Rs. {(total + tipN).toFixed(0)}</div>
            </div>
          )}

          <button className="settle-btn" onClick={settleBill} disabled={!items.length}><CheckCircle2 size={20} /> {t('pos.settle')} · Rs. {Math.round(total + tipN).toLocaleString()}</button>

          {/* Split bill */}
          <div className="split-row">
            <span className="split-label">{t('pos.split')}</span>
            <div style={{ display:'flex', alignItems:'center', gap:6 }}>
              <button className="qty-btn" onClick={() => setSplitCount(Math.max(2, splitCount - 1))}><Minus size={14} /></button>
              <span style={{ minWidth:20, textAlign:'center', fontSize:13 }}>{splitCount}</span>
              <button className="qty-btn" onClick={() => setSplitCount(Math.min(10, splitCount + 1))}><Plus size={14} /></button>
            </div>
          </div>
          <div style={{ display:'flex', gap:6, marginBottom:8 }}>
            <button className="split-btn" onClick={() => initSplit('equal')} disabled={!items.length}><Scissors size={15} /> {t('pos.splitEq')}</button>
            <button className="split-btn" onClick={() => initSplit('custom')} disabled={!items.length}><Scale size={15} /> {t('pos.splitCustom')}</button>
          </div>

          <button className="print-btn" onClick={printReceipt} disabled={printing}><Printer size={17} /> {t('pos.print')}</button>
        </div>
      </div>

      {/* ── Split Modal ── */}
      {splitModal && (
        <div className="mn-overlay" onClick={() => setSplitModal(false)}>
          <div className="mn-modal mn-modal-lg" onClick={e => e.stopPropagation()}>
            <div className="mn-modal-head">
              <div className="mn-modal-title">✂️ Split Bill — {splits.length} ways</div>
              <button className="mn-modal-close" onClick={() => setSplitModal(false)}>✕</button>
            </div>
            <div className="mn-modal-body">
              <div className="split-total-bar">
                <span>Bill Total: <strong>Rs. {total.toFixed(2)}</strong></span>
                <span style={{ color: Math.abs(splits.reduce((s,sp)=>s+Number(sp.amount),0)-total)>0.5?'var(--red)':'var(--green)', fontWeight:600 }}>
                  Split Total: Rs. {splits.reduce((s,sp)=>s+Number(sp.amount),0).toFixed(2)}
                </span>
              </div>
              <div className="split-parts">
                {splits.map(sp => (
                  <div key={sp.index} className="split-part">
                    <div className="split-part-num">Part {sp.index}</div>
                    <div className="mn-field-row">
                      <div className="mn-field">
                        <label>Amount (Rs.)</label>
                        <input className="mn-input" type="number" min="0" step="0.01"
                          value={sp.amount}
                          onChange={e => updateSplit(sp.index, 'amount', e.target.value)} />
                      </div>
                      <div className="mn-field">
                        <label>Payment</label>
                        <select className="mn-input" value={sp.method} onChange={e => updateSplit(sp.index, 'method', e.target.value)}>
                          {PAY_METHODS.filter(p => p.k !== 'rider' && p.k !== 'room').map(p => <option key={p.k} value={p.k}>{p.icon} {p.label}</option>)}
                        </select>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="mn-modal-foot">
              <button className="btn" onClick={() => setSplitModal(false)}>Cancel</button>
              <button className="btn btn-primary" onClick={settleSplit}>✅ Confirm & Settle All Parts</button>
            </div>
          </div>
        </div>
      )}

      {/* Print receipt (portal → body, so printing hides the whole app) */}
      {createPortal(<div className="print-receipt" style={{ width: `${tenant?.receipt_width || 80}mm` }}>
        <style>{`@media print { @page { size: ${tenant?.receipt_width || 80}mm auto; margin: 0; } }`}</style>
        <div className="receipt-head">
          {tenant?.logo_url && <img src={tenant.logo_url} alt="" className="receipt-logo" />}
          <div className="receipt-biz">{tenant?.name || 'SmartBiz'}</div>
          {tenant?.address && <div className="receipt-addr">{tenant.address}</div>}
          {tenant?.phone && <div className="receipt-addr">Tel: {tenant.phone}</div>}
          {vatOn(tenant) && tenant?.vat_number && <div className="receipt-addr">VAT No: {tenant.vat_number}</div>}
          <div className="receipt-addr" style={{ fontWeight: 700, marginTop: 2 }}>{vatOn(tenant) ? 'TAX INVOICE' : 'RECEIPT'}</div>
          <div className="receipt-addr">{new Date().toLocaleString()}{order?.order_number ? ` · ${order.order_number}` : ''}{order?.restaurant_tables?.number ? ` · Table ${order.restaurant_tables.number}` : ''}</div>
          <div className="receipt-line" />
        </div>
        <div className="receipt-items">
          {items.filter(i => i.status !== 'cancelled').map(i => (
            <div key={i.id} className="receipt-item">
              <span>{i.name} × {i.quantity}</span>
              <span>Rs. {(i.price * i.quantity).toLocaleString()}</span>
            </div>
          ))}
        </div>
        <div className="receipt-line" />
        <div className="receipt-row"><span>Subtotal</span><span>Rs. {subtotal.toFixed(2)}</span></div>
        {sc > 0 && <div className="receipt-row"><span>Service Charge {T.scRate}%</span><span>Rs. {sc.toFixed(2)}</span></div>}
        {vatOn(tenant) && <div className="receipt-row"><span>VAT {tenant?.tax_rate}%{T.incl ? ' (incl.)' : ''}</span><span>Rs. {tax.toFixed(2)}</span></div>}
        {T.discount > 0 && <div className="receipt-row"><span>Discount{discType === 'pct' ? ` ${discount}%` : ''}</span><span>-Rs. {T.discount.toFixed(2)}</span></div>}
        {corkage > 0 && <div className="receipt-row"><span>Corkage (BYOB x{byob})</span><span>Rs. {corkage.toFixed(2)}</span></div>}
        {delFee > 0 && <div className="receipt-row"><span>Delivery charge</span><span>Rs. {delFee.toFixed(2)}</span></div>}
        <div className="receipt-line" />
        <div className="receipt-total"><span>TOTAL</span><span>Rs. {total.toFixed(2)}</span></div>
        {tipN > 0 && <div className="receipt-row"><span>Tip</span><span>Rs. {tipN.toFixed(2)}</span></div>}
        <div className="receipt-row"><span>Paid by</span><span>{(PAY_METHODS.find(p => p.k === payMethod)?.label || payMethod)}</span></div>
        <div className="receipt-foot">{tenant?.receipt_footer || 'Thank you! Come again.'}<div className="receipt-powered">Powered by SmartBiz</div></div>
      </div>, document.body)}
    </div>
  )
}
