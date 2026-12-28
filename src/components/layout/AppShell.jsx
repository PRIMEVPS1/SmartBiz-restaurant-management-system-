// src/components/layout/AppShell.jsx
import { useEffect, useState } from 'react'
import { Outlet, useNavigate, useLocation } from 'react-router-dom'
import LogoMark from '../Logo'
import { useStore } from '../../store/useStore'
import { supabase } from '../../lib/supabase'
import toast from 'react-hot-toast'
import {
  LayoutDashboard, Armchair, ClipboardList, ChefHat, Printer, Receipt, BedDouble, CalendarDays,
  UtensilsCrossed, SlidersHorizontal, Boxes, Users, Gift, Landmark, Undo2, BarChart3, Settings,
  Crown, LogOut, Sun, Moon, WifiOff, ChevronRight, X, Bike, FileSpreadsheet,
} from 'lucide-react'
import LanguageSwitcher from '../LanguageSwitcher'
import { useI18n } from '../../lib/i18n'
import { useTheme } from '../../lib/theme'
import { enabledModules, moduleForPath } from '../../lib/features'
import { canAccess } from '../../lib/permissions'
import TopBar from './TopBar'
import PageHeader from './PageHeader'
import AppFooter from './AppFooter'
import IdleGuard from '../IdleGuard'
import './AppShell.css'
import './AppShellExtra.css'
import './AppShellV2.css'
import './ShellTop.css'

const NAV = [
  { section: 'Main', sk: 'nav.sec.main' },
  { path: '/dashboard',     Icon: LayoutDashboard, label: 'Dashboard',        tk: 'nav.dashboard' },
  { path: '/tables',        Icon: Armchair,        label: 'Tables & QR',      tk: 'nav.tables' },
  { path: '/orders',        Icon: ClipboardList,   label: 'Orders',           tk: 'nav.orders' },
  { path: '/online-orders', Icon: Bike,            label: 'Online Orders',    tk: 'nav.online', module: 'online' },
  { path: '/kitchen',       Icon: ChefHat,         label: 'Kitchen Display',  tk: 'nav.kitchen' },
  { path: '/print-station', Icon: Printer,         label: 'Print Station',    tk: 'nav.printStation', module: 'kitchen' },
  { path: '/pos',           Icon: Receipt,         label: 'Billing & POS',    tk: 'nav.pos' },
  { section: 'Hotel', sk: 'nav.sec.hotel' },
  { path: '/front-desk',    Icon: BedDouble,       label: 'Front Desk', tk: 'nav.frontdesk', module: 'rooms' },
  { path: '/banquet',       Icon: CalendarDays,    label: 'Banquet', tk: 'nav.banquet', module: 'reservations' },
  { path: '/rooms',         Icon: BedDouble,       label: 'Rooms',            tk: 'nav.rooms' },
  { path: '/reservations',  Icon: CalendarDays,    label: 'Reservations',     tk: 'nav.reservations' },
  { section: 'Management', sk: 'nav.sec.management' },
  { path: '/menu',          Icon: UtensilsCrossed, label: 'Menu Management',  tk: 'nav.menu' },
  { path: '/modifiers',     Icon: SlidersHorizontal, label: 'Modifiers',      tk: 'nav.modifiers' },
  { path: '/inventory',     Icon: Boxes,           label: 'Inventory',        tk: 'nav.inventory' },
  { path: '/purchasing',    Icon: Boxes,           label: 'Purchasing', tk: 'nav.purchasing', module: 'inventory' },
  { path: '/payroll',       Icon: Users,           label: 'Attendance & Pay', tk: 'nav.payroll', module: 'staff' },
  { path: '/staff',         Icon: Users,           label: 'Staff & HR',       tk: 'nav.staff' },
  { path: '/customers',     Icon: Gift,            label: 'Loyalty & CRM',    tk: 'nav.customers' },
  { section: 'Finance', sk: 'nav.sec.finance' },
  { path: '/cash-drawer',   Icon: Landmark,        label: 'Cash Drawer',      tk: 'nav.cashDrawer' },
  { path: '/voids',         Icon: Undo2,           label: 'Void & Refunds',   tk: 'nav.voids' },
  { path: '/reports',       Icon: BarChart3,       label: 'Reports',          tk: 'nav.reports' },
  { path: '/report-center', Icon: FileSpreadsheet, label: 'Report Center',    tk: 'nav.reportcenter', module: 'reports' },
  { section: 'System', sk: 'nav.sec.system' },
  { path: '/settings',      Icon: Settings,        label: 'Settings',         tk: 'nav.settings' },
]

export default function AppShell() {
  const navigate  = useNavigate()
  const location  = useLocation()
  const display   = new URLSearchParams(location.search).get('display') === '1'   // Kitchen / Bar screen window (no sidebar)
  const { staff, tenant, isOnline, pendingSyncCount, sidebarOpen, setSidebarOpen } = useStore()
  const sub = useStore(s => s.sub)
  const { t } = useI18n()
  const { theme, toggleTheme } = useTheme()

  const [isAdmin, setIsAdmin] = useState(false)
  const enabled = enabledModules(tenant)
  const mod = moduleForPath(location.pathname)
  const allowed = !mod || enabled.has(mod)

  // details that the "Report a problem" widget attaches to each report
  useEffect(() => {
    window.SBReportContext = () => ({
      Business: tenant?.name, Tenant: tenant?.id, User: staff?.name, Role: staff?.role,
      Time: new Date().toLocaleString('en-GB', { timeZone: 'Asia/Colombo' }),
    })
    return () => { delete window.SBReportContext }
  }, [tenant, staff])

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

  // big page heading (not on Dashboard / POS / Kitchen — they have their own layout)
  const NO_HEADER = ['/dashboard', '/pos', '/kitchen']
  const cur = location.pathname === '/admin'
    ? { Icon: Crown, tk: 'nav.admin', path: '/admin' }
    : NAV.find(i => i.path && (location.pathname === i.path || location.pathname.startsWith(i.path + '/')))
  const showHeader = !display && allowed && !!cur && !NO_HEADER.includes(cur.path)

  return (
    <div className={`shell ${sidebarOpen ? '' : 'sidebar-collapsed'} ${display ? 'display-mode' : ''} ${showHeader ? 'has-ph' : ''} ${location.pathname.startsWith('/pos') ? 'route-pos' : ''}`}>
      <aside className="sidebar">
        <div className="sb-head">
          <div className="sb-brand">
            <LogoMark size={38} />
            <div>
              <div className="sb-name">Smart<span>Biz</span></div>
              <div className="sb-tag">{t('brand.sub')}</div>
            </div>
          </div>
          <button className="sb-toggle" onClick={() => setSidebarOpen(!sidebarOpen)} aria-label="Close menu"><X size={20} /></button>
        </div>

        <div className="sb-tenant">
          {tenant?.logo_url
            ? <img src={tenant.logo_url} alt="" className="sb-t-av sb-t-logo" />
            : <div className="sb-t-av">{(tenant?.name || 'S').slice(0, 1).toUpperCase()}</div>}
          <div className="sb-t-info">
            <div className="sb-t-name">{tenant?.name || 'SmartBiz'}</div>
            <div className="sb-t-plan">{tenant?.plan || 'free'}</div>
          </div>
        </div>

        {!isOnline && (
          <div className="offline-banner">
            <span className="ob-l"><WifiOff size={15} /> {t('shell.offline')}</span>
            {pendingSyncCount > 0 && <span className="sync-count">{pendingSyncCount} {t('shell.pending')}</span>}
          </div>
        )}

        <nav className="sb-nav">
          {visibleNav.map((item, i) => {
            if (item.section) return <div key={i} className="sb-section">{t(item.sk)}</div>
            const active = location.pathname === item.path ||
              (item.path !== '/dashboard' && location.pathname.startsWith(item.path))
            const Icon = item.Icon
            return (
              <div key={item.path} className={`nav-item ${active ? 'active' : ''}`} onClick={() => go(item.path)}>
                <Icon className="nav-icon" size={19} strokeWidth={active ? 2.2 : 1.8} />
                <span className="nav-label">{t(item.tk)}</span>
                {active && <ChevronRight className="nav-chev" size={15} />}
              </div>
            )
          })}
          {isAdmin && (
            <div className={`nav-item nav-admin ${location.pathname === '/admin' ? 'active' : ''}`} onClick={() => go('/admin')}>
              <Crown className="nav-icon" size={19} strokeWidth={1.8} /><span className="nav-label">{t('nav.admin')}</span>
            </div>
          )}
        </nav>

      </aside>

      <main className="main-content">
        {!display && (
          <TopBar staff={staff} tenant={tenant} sidebarOpen={sidebarOpen}
                  onToggleMenu={() => setSidebarOpen(!sidebarOpen)} onLogout={handleLogout} />
        )}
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
        {showHeader && <PageHeader Icon={cur.Icon} titleKey={cur.tk} descKey={'pg.' + cur.path.slice(1)} />}
        {allowed ? <Outlet /> : (
          <div className="locked-box">
            <div style={{ fontSize: 40 }}>🔒</div>
            <h3>{t('shell.locked')}</h3>
            <p>{t('shell.lockedSub')}</p>
          </div>
        )}
        {!display && <AppFooter staff={staff} tenant={tenant} />}
      </main>

      <IdleGuard />
      {!sidebarOpen && <button className="sb-edge" onClick={() => setSidebarOpen(true)} aria-label={t('shell.menu')}><ChevronRight size={18} /></button>}
      {sidebarOpen && <div className="sidebar-overlay" onClick={() => setSidebarOpen(false)} />}
    </div>
  )
}
