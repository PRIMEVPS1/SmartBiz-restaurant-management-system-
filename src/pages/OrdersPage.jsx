// src/pages/OrdersPage.jsx — orders list (EN / සිං / த)
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus, RefreshCw, Search, ChevronRight, Clock, Armchair, ShoppingBag, BedDouble, UserRound } from 'lucide-react'
import { supabase, isOnline } from '../lib/supabase'
import { localGetAll, localPut } from '../lib/offlineDB'
import { useStore } from '../store/useStore'
import { useI18n } from '../lib/i18n'
import { setOrderStage } from '../lib/orderFlow'
import toast from 'react-hot-toast'
import './OrdersPage.css'

const STATUSES = ['all', 'pending', 'preparing', 'ready', 'served', 'billed', 'cancelled']
const STATUS_COLOR = { pending: 'pill-pending', preparing: 'pill-preparing', ready: 'pill-ready', served: 'pill-served', billed: 'pill-billed', cancelled: 'pill-cancelled' }
const RANGES = ['today', 'week', 'all']
const startOfDay = (d = new Date()) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x }

export default function OrdersPage() {
  const navigate   = useNavigate()
  const { t }      = useI18n()
  const { tenant } = useStore()
  const [orders,  setOrders]  = useState([])
  const [filter,  setFilter]  = useState('all')
  const [range,   setRange]   = useState('today')
  const [search,  setSearch]  = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => { loadOrders() }, [tenant?.id, range])

  function sinceOf(r) {
    if (r === 'today') return startOfDay()
    if (r === 'week')  return startOfDay(new Date(Date.now() - 6 * 86400000))
    return null
  }

  async function loadOrders() {
    setLoading(true)
    try {
      const since = sinceOf(range)
      if (isOnline() && tenant) {
        let q = supabase.from('orders').select('*, restaurant_tables(number), staff(name)')
          .eq('tenant_id', tenant.id).order('created_at', { ascending: false }).limit(300)
        if (since) q = q.gte('created_at', since.toISOString())
        const { data } = await q
        setOrders(data || [])
      } else {
        const all = await localGetAll('orders')
        setOrders(all.filter(o => !since || new Date(o.created_at) >= since).sort((a, b) => new Date(b.created_at) - new Date(a.created_at)))
      }
    } catch (e) { console.error(e) }
    finally { setLoading(false) }
  }

  async function updateStatus(order, status) {
    try {
      await localPut('orders', { ...order, status, updated_at: new Date().toISOString() })
      if (isOnline()) {
        if (['preparing', 'ready', 'served'].includes(status)) await setOrderStage(order.id, status)   // also moves the kitchen items
        else await supabase.from('orders').update({ status }).eq('id', order.id)
      }
      setOrders(prev => prev.map(o => o.id === order.id ? { ...o, status } : o))
      toast.success(`${t('ord.order')} ${order.order_number} → ${t('ord.' + status)}`)
    } catch (e) { toast.error(t('ord.failed')) }
  }

  const timeAgo = ts => { const m = Math.floor((Date.now() - new Date(ts)) / 60000); return m < 1 ? '•' : m < 60 ? `${m}m` : m < 1440 ? `${Math.floor(m / 60)}h` : `${Math.floor(m / 1440)}d` }

  const counts = useMemo(() => {
    const c = { all: orders.length }
    orders.forEach(o => { c[o.status] = (c[o.status] || 0) + 1 })
    return c
  }, [orders])

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase()
    return orders.filter(o =>
      (filter === 'all' || o.status === filter) &&
      (!q || String(o.order_number || '').toLowerCase().includes(q) ||
        String(o.restaurant_tables?.number || '').toLowerCase().includes(q) ||
        String(o.staff?.name || '').toLowerCase().includes(q)))
  }, [orders, filter, search])

  const sales = shown.filter(o => o.status !== 'cancelled').reduce((s, o) => s + Number(o.total || 0), 0)

  function where(o) {
    if (o.restaurant_tables?.number) return { Icon: Armchair, text: `${t('ord.table')} ${o.restaurant_tables.number}` }
    if (o.room_id || o.type === 'room') return { Icon: BedDouble, text: t('ord.room') }
    return { Icon: ShoppingBag, text: t('ord.takeaway') }
  }

  return (
    <div className="page-wrap">
      <div className="topbar">
        <div className="topbar-title">{t('ord.title')} <small>{counts.all || 0} {t('ord.orders')}</small></div>
        <div className="ord-top-actions">
          <button className="btn ord-icon-btn" onClick={loadOrders} aria-label="Refresh"><RefreshCw size={17} className={loading ? 'ord-spin' : ''} /></button>
          <button className="btn btn-primary ord-new" onClick={() => navigate('/tables')}><Plus size={18} /> <span>{t('ord.new')}</span></button>
        </div>
      </div>

      <div className="ord-body">
        <div className="ord-toolbar">
          <div className="ord-search">
            <Search size={17} />
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder={t('ord.search')} />
          </div>
          <div className="ord-range">
            {RANGES.map(r => (
              <button key={r} className={range === r ? 'on' : ''} onClick={() => setRange(r)}>{t('ord.' + r)}</button>
            ))}
          </div>
        </div>

        <div className="order-filters">
          {STATUSES.map(s => (
            <button key={s} className={`of-btn ${filter === s ? 'active' : ''}`} onClick={() => setFilter(s)}>
              {s !== 'all' && <i className={`of-dot od-${s}`} />}
              {s === 'all' ? t('ord.status.all') : t('ord.' + s)}
              <span className="of-count">{counts[s] || 0}</span>
            </button>
          ))}
        </div>

        <div className="ord-summary">
          <span>{shown.length} {t('ord.orders')}</span>
          <span className="ord-sum">{t('ord.sum')}: <b>Rs. {Math.round(sales).toLocaleString()}</b></span>
        </div>

        {loading
          ? <div className="empty-state" style={{ padding: 80 }}>{t('ord.loading')}</div>
          : shown.length === 0
            ? <div className="empty-state ord-empty"><div className="oe-title">{t('ord.none')}</div><div>{t('ord.noneSub')}</div></div>
            : <div className="ord-list">
                {shown.map(o => {
                  const w = where(o)
                  return (
                    <div key={o.id} className={`ord-row os-${o.status}`} onClick={() => navigate(`/pos/${o.id}`)}>
                      <div className="ord-main">
                        <div className="ord-no">{o.order_number || '#–'}</div>
                        <div className="ord-sub">
                          <span className="ord-where"><w.Icon size={13} /> {w.text}</span>
                          {o.staff?.name && <span className="ord-by"><UserRound size={12} /> {o.staff.name}</span>}
                        </div>
                      </div>
                      <div className="ord-total">Rs. {Number(o.total || 0).toLocaleString()}</div>
                      <div className="ord-time"><Clock size={12} /> {timeAgo(o.created_at)}</div>
                      <span className={`pill ${STATUS_COLOR[o.status] || ''}`}>{t('ord.' + o.status)}</span>
                      <div className="ord-actions" onClick={e => e.stopPropagation()}>
                        {o.status === 'pending'   && <button className="action-btn ab-blue"   onClick={() => updateStatus(o, 'preparing')}>{t('ord.start')}</button>}
                        {o.status === 'preparing' && <button className="action-btn ab-green"  onClick={() => updateStatus(o, 'ready')}>{t('ord.ready')}</button>}
                        {o.status === 'ready'     && <button className="action-btn ab-purple" onClick={() => updateStatus(o, 'served')}>{t('ord.served')}</button>}
                        {(o.status === 'served' || o.status === 'ready') && <button className="action-btn ab-amber" onClick={() => navigate(`/pos/${o.id}`)}>{t('ord.bill')}</button>}
                      </div>
                      <ChevronRight size={18} className="ord-chev" />
                    </div>
                  )
                })}
              </div>}
      </div>
    </div>
  )
}
