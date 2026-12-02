// src/components/layout/AppShell.jsx
import { useEffect, useState } from 'react'
import { Outlet, useNavigate, useLocation } from 'react-router-dom'
import LogoMark from '../Logo'
import { useStore } from '../../store/useStore'
import { supabase } from '../../lib/supabase'
import toast from 'react-hot-toast'
import { enabledModules, moduleForPath } from '../../lib/features'
import { canAccess } from '../../lib/permissions'
import IncomingOrders from '../IncomingOrders'
import IdleGuard from '../IdleGuard'
import './AppShell.css'
import './AppShellExtra.css'

const NAV = [
  { section: 'Main' },
  { path: '/dashboard',    icon: '📊', label: 'Dashboard' },
  { path: '/tables',       icon: '🍽️', label: 'Tables & QR' },
  { path: '/orders',       icon: '📋', label: 'Orders' },
  { path: '/kitchen',      icon: '👨‍🍳', label: 'Kitchen Display' },
  { path: '/print-station', icon: '🖨️', label: 'Print Station', module: 'kitchen' },
  { path: '/pos',          icon: '💵', label: 'Billing & POS' },
  { section: 'Hotel' },
  { path: '/rooms',        icon: '🛏️', label: 'Rooms' },
  { path: '/reservations', icon: '📅', label: 'Reservations' },
  { section: 'Management' },
  { path: '/menu',         icon: '🍜', label: 'Menu Management' },
  { path: '/modifiers',    icon: '⚙️', label: 'Modifiers' },
  { path: '/inventory',    icon: '📦', label: 'Inventory' },
  { path: '/staff',        icon: '👥', label: 'Staff & HR' },
  { path: '/customers',    icon: '🎁', label: 'Loyalty & CRM' },
  { section: 'Finance' },
  { path: '/cash-drawer',  icon: '🏦', label: 'Cash Drawer' },
  { path: '/voids',        icon: '↩️', label: 'Void & Refunds' },
  { path: '/reports',      icon: '📈', label: 'Reports' },
  { section: 'System' },
  { path: '/settings',     icon: '🔧', label: 'Settings' },
]

export default function AppShell() {
  const navigate  = useNavigate()
  const location  = useLocation()
  const display   = new URLSearchParams(location.search).get('display') === '1'   // Kitchen / Bar screen window (no sidebar)
  const { staff, tenant, isOnline, pendingSyncCount, sidebarOpen, setSidebarOpen } = useStore()
  const sub = useStore(s => s.sub)

  const [isAdmin, setIsAdmin] = useState(false)
  const enabled = enabledModules(tenant)
  const mod = moduleForPath(location.pathname)
  const allowed = !mod || enabled.has(mod)

  useEffect(() => {
    if (window.innerWidth <= 768) setSidebarOpen(false)
    supabase.rpc('is_platform_admin').then(({ data }) => setIsAdmin(!!data))
  }, [])

  function go(path) {
    navigate(path)
    if (window.innerWidth <= 768) setSidebarOpen(false)
  }

  async function handleLogout() {
    await supabase.auth.signOut()
    useStore.getState().logout()
    navigate('/login')
    toast.success('Logged out successfully')
  }

  // hide disabled modules and empty sections
  // module enabled for the restaurant AND allowed for this staff role
  const show = it => enabled.has(it.module || it.path.slice(1)) && (!staff?.role || canAccess(staff.role, it.path))
  const visibleNav = NAV.filter((item, i) => {
    if (item.section) {
      for (let j = i + 1; j < NAV.length && !NAV[j].section; j++) {
        if (show(NAV[j])) return true
      }
      return false
    }
    return show(item)
  })

  // payment reminder (owner / manager only)
  const dl = sub?.days_left
  const showBill = ['owner', 'manager'].includes(staff?.role) && dl != null && dl <= 7
  const overdue = dl != null && dl < 0
  const lockIn  = overdue ? Math.max((sub?.grace_days ?? 3) + dl, 0) : null

  const initials = staff?.name
    ? staff.name.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase()
    : 'SB'

  return (
    <div className={`shell ${sidebarOpen ? '' : 'sidebar-collapsed'} ${display ? 'display-mode' : ''}`}>
      <aside className="sidebar">
        <div className="sb-head">
          <div className="sb-brand">
            <LogoMark size={36} />
            <div>
              <div className="sb-name">Smart<span>Biz</span></div>
              <div className="sb-tag">Restaurant Management</div>
            </div>
          </div>
          <button className="sb-toggle" onClick={() => setSidebarOpen(!sidebarOpen)}>☰</button>
        </div>

        <div className="sb-tenant">
          {tenant?.logo_url
            ? <img src={tenant.logo_url} alt="" className="sb-t-av" style={{ objectFit: 'contain', background: '#fff' }} />
            : <div className="sb-t-av">🏩</div>}
          <div className="sb-t-info">
            <div className="sb-t-name">{tenant?.name || 'SmartBiz'}</div>
            <div className="sb-t-plan">{tenant?.plan || 'free'}</div>
          </div>
        </div>

        {!isOnline && (
          <div className="offline-banner">
            🔴 Offline Mode
            {pendingSyncCount > 0 && <span className="sync-count">{pendingSyncCount} pending</span>}
          </div>
        )}

        <nav className="sb-nav">
          {visibleNav.map((item, i) => {
            if (item.section) return <div key={i} className="sb-section">{item.section}</div>
            const active = location.pathname === item.path ||
              (item.path !== '/dashboard' && location.pathname.startsWith(item.path))
            return (
              <div key={item.path} className={`nav-item ${active ? 'active' : ''}`} onClick={() => go(item.path)}>
                <span className="nav-icon">{item.icon}</span>
                <span className="nav-label">{item.label}</span>
              </div>
            )
          })}
          {isAdmin && (
            <div className={`nav-item ${location.pathname === '/admin' ? 'active' : ''}`} onClick={() => go('/admin')}>
              <span className="nav-icon">👑</span><span className="nav-label">Super Admin</span>
            </div>
          )}
        </nav>

        <div className="sb-foot">
          <div className="sb-user">
            <div className="sb-avatar" style={{ background: staff?.avatar_color || '#29b6f6' }}>{initials}</div>
            <div className="sb-uinfo">
              <div className="sb-uname">{staff?.name || 'Admin'}</div>
              <div className="sb-urole">{staff?.role || 'owner'} · {tenant?.name || ''}</div>
            </div>
            <button className="sb-logout" onClick={handleLogout} title="Logout">↩ Logout</button>
          </div>
        </div>
      </aside>

      <main className="main-content">
        {showBill && (
          <div style={{ background: overdue ? '#5c1a1a' : '#4a3512', color: '#fff', padding: '10px 16px', fontSize: 13, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <span>{overdue ? '⛔' : '⚠️'}</span>
            <span style={{ flex: 1 }}>
              {overdue
                ? `Payment overdue by ${-dl} day(s). The system will lock ${lockIn > 0 ? `in ${lockIn} day(s)` : 'today'} if not paid.`
                : dl === 0 ? 'Subscription payment is due today.' : `Subscription payment is due in ${dl} day(s).`}
              {Number(sub?.monthly_fee) > 0 ? ` Amount: Rs. ${Number(sub.monthly_fee).toLocaleString()}.` : ''}
            </span>
          </div>
        )}
        {allowed ? <Outlet /> : (
          <div className="locked-box">
            <div style={{ fontSize: 40 }}>🔒</div>
            <h3>Not available on your plan</h3>
            <p>This feature is turned off for your restaurant. Contact SmartBiz to enable it.</p>
          </div>
        )}
      </main>

      <IdleGuard />
      {!display && <IncomingOrders />}
      {!sidebarOpen && <button className="sb-edge" onClick={() => setSidebarOpen(true)} aria-label="Open menu">›</button>}
      {sidebarOpen && <div className="sidebar-overlay" onClick={() => setSidebarOpen(false)} />}
    </div>
  )
}
