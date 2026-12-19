// src/pages/Dashboard.jsx — redesigned dashboard (EN / සිං / த)
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  RefreshCw, Plus, TrendingUp, TrendingDown, Wallet, ReceiptText, Calculator, BedDouble, Users, AlertTriangle,
  Armchair, ClipboardList, ChefHat, Receipt, CalendarDays, Boxes, BarChart3, Trophy, WifiOff,
} from 'lucide-react'
import { supabase, isOnline } from '../lib/supabase'
import { localGetAll } from '../lib/offlineDB'
import { useStore } from '../store/useStore'
import { enabledModules } from '../lib/features'
import { canAccess } from '../lib/permissions'
import { useI18n } from '../lib/i18n'
import ReviewNudge from '../components/ReviewNudge'
import './Dashboard.css'

const STATUS_COLOR = {
  pending: 'pill-pending', preparing: 'pill-preparing', ready: 'pill-ready',
  served: 'pill-served', billed: 'pill-billed', cancelled: 'pill-cancelled',
}
const QUICK = [
  { path: '/tables',       Icon: Armchair,     tk: 'nav.tables' },
  { path: '/orders',       Icon: ClipboardList, tk: 'nav.orders' },
  { path: '/kitchen',      Icon: ChefHat,      tk: 'nav.kitchen' },
  { path: '/pos',          Icon: Receipt,      tk: 'nav.pos' },
  { path: '/rooms',        Icon: BedDouble,    tk: 'nav.rooms' },
  { path: '/reservations', Icon: CalendarDays, tk: 'nav.reservations' },
  { path: '/inventory',    Icon: Boxes,        tk: 'nav.inventory' },
  { path: '/reports',      Icon: BarChart3,    tk: 'nav.reports' },
]
const LOCALE = { en: 'en-GB', si: 'si-LK', ta: 'ta-LK' }

const startOfDay = (d = new Date()) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x }
const money = n => 'Rs. ' + Math.round(n || 0).toLocaleString()
const short = n => n >= 1000000 ? (n / 1000000).toFixed(1) + 'M' : n >= 1000 ? Math.round(n / 1000) + 'K' : String(Math.round(n))

export default function Dashboard() {
  const navigate = useNavigate()
  const { t, lang } = useI18n()
  const { tenant, staff } = useStore()
  const enabled = useMemo(() => enabledModules(tenant), [tenant])

  const [orders, setOrders]     = useState([])    // today's orders
  const [week, setWeek]         = useState([])    // 7 days [{date,label,total}]
  const [topItems, setTopItems] = useState([])
  const [lowStock, setLowStock] = useState([])
  const [rooms, setRooms]       = useState(null)  // {occ,total} | null
  const [customers, setCust]    = useState(null)
  const [loading, setLoading]   = useState(true)
  const [offline, setOffline]   = useState(false)

  useEffect(() => { load() }, [tenant?.id])

  async function load() {
    setLoading(true)
    try {
      if (isOnline() && tenant?.id) { await loadOnline(); setOffline(false) }
      else { await loadOffline(); setOffline(true) }
    } catch { await loadOffline(); setOffline(true) }
    finally { setLoading(false) }
  }

  async function loadOnline() {
    const today = startOfDay()
    const from = startOfDay(new Date(Date.now() - 6 * 86400000))
    const q = tbl => supabase.from(tbl)
    const [wk, itemsRes, inv, roomRes, custRes] = await Promise.all([
      q('orders').select('*').eq('tenant_id', tenant.id).gte('created_at', from.toISOString()).order('created_at', { ascending: false }).limit(2000),
      q('order_items').select('name, quantity, status').eq('tenant_id', tenant.id).gte('created_at', today.toISOString()).limit(2000),
      q('inventory_items').select('name, quantity, min_quantity, unit').eq('tenant_id', tenant.id).gt('min_quantity', 0),
      enabled.has('rooms') ? q('rooms').select('status').eq('tenant_id', tenant.id) : Promise.resolve({ data: null }),
      q('customers').select('id', { count: 'exact', head: true }).eq('tenant_id', tenant.id),
    ])
    const all = wk.data || []
    setOrders(all.filter(o => new Date(o.created_at) >= today))
    setWeek(buildWeek(all))

    const sold = {}
    for (const it of itemsRes.data || []) {
      if (it.status === 'cancelled') continue
      sold[it.name] = (sold[it.name] || 0) + Number(it.quantity || 1)
    }
    setTopItems(Object.entries(sold).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, qty]) => ({ name, qty })))
    setLowStock((inv.data || []).filter(i => Number(i.quantity) <= Number(i.min_quantity)))
    setRooms(roomRes.data ? { occ: roomRes.data.filter(r => r.status === 'occupied').length, total: roomRes.data.length } : null)
    setCust(custRes.count ?? null)
  }

  async function loadOffline() {
    const all = await localGetAll('orders')
    const from = startOfDay(new Date(Date.now() - 6 * 86400000))
    const recent = all.filter(o => new Date(o.created_at) >= from)
    setOrders(recent.filter(o => new Date(o.created_at) >= startOfDay()).sort((a, b) => new Date(b.created_at) - new Date(a.created_at)))
    setWeek(buildWeek(recent)); setTopItems([]); setLowStock([]); setRooms(null); setCust(null)
  }

  function buildWeek(list) {
    const days = []
    for (let i = 6; i >= 0; i--) {
      const d = startOfDay(new Date(Date.now() - i * 86400000))
      const next = new Date(d.getTime() + 86400000)
      const total = list.filter(o => o.status !== 'cancelled' && new Date(o.created_at) >= d && new Date(o.created_at) < next)
                        .reduce((s, o) => s + Number(o.total || 0), 0)
      days.push({ key: d.toISOString(), label: d.toLocaleDateString(LOCALE[lang] || 'en-GB', { weekday: 'short' }), total })
    }
    return days
  }

  // ── numbers ──
  const live      = orders.filter(o => o.status !== 'cancelled')
  const revenue   = live.reduce((s, o) => s + Number(o.total || 0), 0)
  const avg       = live.length ? revenue / live.length : 0
  const yRevenue  = week.length >= 2 ? week[5].total : 0
  const delta     = yRevenue > 0 ? ((revenue - yRevenue) / yRevenue) * 100 : null
  const maxW      = Math.max(...week.map(d => d.total), 1)
  const weekTotal = week.reduce((s, d) => s + d.total, 0)
  const count = st => orders.filter(o => st.includes(o.status)).length

  const hour = new Date().getHours()
  const greet = hour < 12 ? t('dash.morning') : hour < 17 ? t('dash.afternoon') : t('dash.evening')
  const dateStr = new Date().toLocaleDateString(LOCALE[lang] || 'en-GB', { weekday: 'long', day: 'numeric', month: 'long' })
  const firstName = (staff?.name || '').split(' ')[0]

  const kpis = [
    { Icon: Wallet,      cls: 'k-blue',   label: t('dash.revenue'), val: money(revenue), delta },
    { Icon: ReceiptText, cls: 'k-green',  label: t('dash.orders'),  val: live.length },
    { Icon: Calculator,  cls: 'k-purple', label: t('dash.avg'),     val: money(avg) },
    rooms
      ? { Icon: BedDouble, cls: 'k-orange', label: t('dash.rooms'),     val: `${rooms.occ}/${rooms.total}` }
      : { Icon: Users,     cls: 'k-orange', label: t('dash.customers'), val: customers ?? '–' },
  ]
  const live5 = [
    { v: count(['pending', 'preparing', 'ready']), l: t('dash.active'),  path: '/orders',  c: 'c-green' },
    { v: count(['preparing']),                      l: t('dash.cooking'), path: '/kitchen', c: 'c-blue' },
    { v: count(['ready']),                          l: t('dash.ready'),   path: '/kitchen', c: 'c-teal' },
    { v: count(['pending']),                        l: t('dash.waiting'), path: '/orders',  c: 'c-orange' },
    { v: count(['billed']),                         l: t('dash.billed'),  path: '/reports', c: 'c-purple' },
  ]
  const quick = QUICK.filter(a => enabled.has(a.path.slice(1)) && (!staff?.role || canAccess(staff.role, a.path)))

  return (
    <div className="page-wrap">
      <ReviewNudge />
      <div className="dx-head">
        <div>
          <h1 className="dx-hello">{greet}{firstName ? `, ${firstName}` : ''} 👋</h1>
          <div className="dx-date">{dateStr} · {t('dash.overview')}</div>
        </div>
        <div className="dx-actions">
          <button className="btn dx-icon-btn" onClick={load} title={t('dash.refresh')} aria-label={t('dash.refresh')}>
            <RefreshCw size={17} className={loading ? 'dx-spin' : ''} />
          </button>
          <button className="btn btn-primary dx-new" onClick={() => navigate('/tables')}><Plus size={18} /> {t('dash.newOrder')}</button>
        </div>
      </div>

      <div className="dash-body dx-body">
        {offline && <div className="dx-offline"><WifiOff size={16} /> {t('dash.offlineNote')}</div>}

        {lowStock.length > 0 && (
          <button className="dx-alert" onClick={() => navigate('/inventory')}>
            <AlertTriangle size={18} />
            <span><b>{lowStock.length} {t('dash.items')}</b> {t('dash.lowStock')}:
              {' '}{lowStock.slice(0, 3).map(i => `${i.name} (${i.quantity}${i.unit || ''})`).join(', ')}{lowStock.length > 3 ? ` +${lowStock.length - 3}` : ''}</span>
          </button>
        )}

        <div className="dx-kpis">
          {kpis.map((k, i) => (
            <div key={i} className={`dx-kpi ${k.cls}`}>
              <div className="dx-kpi-ico"><k.Icon size={21} /></div>
              <div className="dx-kpi-val">{loading ? '…' : k.val}</div>
              <div className="dx-kpi-lbl">{k.label}</div>
              {k.delta != null && !loading && (
                <div className={`dx-delta ${k.delta >= 0 ? 'up' : 'down'}`}>
                  {k.delta >= 0 ? <TrendingUp size={14} /> : <TrendingDown size={14} />}
                  {Math.abs(k.delta).toFixed(0)}% <span>{t('dash.vsYesterday')}</span>
                </div>
              )}
            </div>
          ))}
        </div>

        <div className="dx-section-title">{t('dash.live')}</div>
        <div className="dx-live">
          {live5.map((q, i) => (
            <button key={i} className={`dx-live-item ${q.c}`} onClick={() => navigate(q.path)}>
              <span className="dx-live-val">{q.v}</span>
              <span className="dx-live-lbl">{q.l}</span>
            </button>
          ))}
        </div>

        {quick.length > 0 && (<>
          <div className="dx-section-title">{t('dash.quick')}</div>
          <div className="dx-quick">
            {quick.map(a => (
              <button key={a.path} className="dx-q" onClick={() => navigate(a.path)}>
                <span className="dx-q-ico"><a.Icon size={21} /></span>
                <span className="dx-q-lbl">{t(a.tk)}</span>
              </button>
            ))}
          </div>
        </>)}

        <div className="dx-grid">
          <div className="card dx-card">
            <div className="card-head">
              <div className="card-title">{t('dash.recent')}</div>
              <span className="link" onClick={() => navigate('/orders')}>{t('dash.viewAll')} →</span>
            </div>
            {loading ? <div className="empty-state">{t('dash.loading')}</div> : orders.length === 0 ? (
              <div className="empty-state">{t('dash.noOrders')}</div>
            ) : (
              <div className="dx-table-wrap">
                <table className="data-table">
                  <thead><tr><th>{t('dash.order')}</th><th>{t('dash.amount')}</th><th>{t('dash.status')}</th><th>{t('dash.time')}</th></tr></thead>
                  <tbody>
                    {orders.slice(0, 8).map(o => (
                      <tr key={o.id} onClick={() => navigate(`/orders/${o.id}`)} style={{ cursor: 'pointer' }}>
                        <td><strong>{o.order_number}</strong></td>
                        <td>{money(o.total)}</td>
                        <td><span className={`pill ${STATUS_COLOR[o.status] || ''}`}>{o.status}</span></td>
                        <td className="dx-time">{timeAgo(o.created_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="dx-col">
            <div className="card dx-card">
              <div className="card-head">
                <div className="card-title">{t('dash.week')}</div>
                <span className="dx-week-total">{money(weekTotal)}</span>
              </div>
              <div className="card-body">
                <div className="bar-chart dx-chart">
                  {week.map((d, i) => (
                    <div key={d.key} className="bc-col">
                      <div className="bc-amt">{d.total > 0 ? short(d.total) : ''}</div>
                      <div className="bc-track"><div className={`bc-fill ${i === 6 ? 'today' : ''}`} style={{ height: `${Math.max((d.total / maxW) * 100, 3)}%` }} /></div>
                      <div className="bc-day">{d.label}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {!offline && (
              <div className="card dx-card">
                <div className="card-head"><div className="card-title"><Trophy size={15} className="dx-trophy" /> {t('dash.top')}</div></div>
                <div className="card-body dx-top">
                  {topItems.length === 0
                    ? <div className="dx-empty-sm">{t('dash.noSales')}</div>
                    : topItems.map((it, i) => (
                      <div key={it.name} className="dx-top-row">
                        <span className="dx-rank">{i + 1}</span>
                        <span className="dx-top-name">{it.name}</span>
                        <span className="dx-top-qty">{it.qty} {t('dash.sold')}</span>
                        <span className="dx-top-bar"><i style={{ width: `${(it.qty / topItems[0].qty) * 100}%` }} /></span>
                      </div>
                    ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

function timeAgo(ts) {
  const mins = Math.floor((Date.now() - new Date(ts)) / 60000)
  if (mins < 1) return '•'
  if (mins < 60) return `${mins}m`
  return `${Math.floor(mins / 60)}h`
}
