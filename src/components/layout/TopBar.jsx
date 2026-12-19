// src/components/layout/TopBar.jsx — global top bar: ☰ menu · EN|සිං|த · theme · 🔔 incoming · 🍽 ready · avatar menu
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Menu, Sun, Moon, ChevronDown, Settings, LogOut, User } from 'lucide-react'
import LanguageSwitcher from '../LanguageSwitcher'
import IncomingOrders from '../IncomingOrders'
import ReadyOrders from '../ReadyOrders'
import NewOrderAlarm from '../NewOrderAlarm'
import DeliveryNotifier from '../DeliveryNotifier'
import { useI18n } from '../../lib/i18n'
import { useTheme } from '../../lib/theme'
import { canAccess } from '../../lib/permissions'

export default function TopBar({ staff, tenant, sidebarOpen, onToggleMenu, onLogout }) {
  const navigate = useNavigate()
  const { t } = useI18n()
  const { theme, toggleTheme } = useTheme()
  const [open, setOpen] = useState(false)
  const box = useRef(null)

  useEffect(() => {
    if (!open) return
    const away = e => { if (box.current && !box.current.contains(e.target)) setOpen(false) }
    const esc  = e => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', away)
    window.addEventListener('keydown', esc)
    return () => { document.removeEventListener('pointerdown', away); window.removeEventListener('keydown', esc) }
  }, [open])

  const initials = staff?.name ? staff.name.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase() : 'SB'
  const canSettings = !staff?.role || canAccess(staff.role, '/settings')

  return (
    <header className="gtop">
      <button className="tb-icon" onClick={onToggleMenu} aria-label={t('shell.menu')} aria-expanded={sidebarOpen}><Menu size={21} /></button>
      <div className="gtop-gap" />
      <LanguageSwitcher className="tb" />
      <button className="tb-icon" onClick={toggleTheme} title={t('shell.theme')}
              aria-label={theme === 'dark' ? t('shell.light') : t('shell.dark')}>
        {theme === 'dark' ? <Sun size={19} /> : <Moon size={19} />}
      </button>
      <NewOrderAlarm />
      <DeliveryNotifier />
      <IncomingOrders inline />
      <ReadyOrders inline />
      <div className="tb-user" ref={box}>
        <button className="tb-avatar-btn" onClick={() => setOpen(o => !o)} aria-haspopup="menu" aria-expanded={open}>
          <span className="tb-avatar" title={initials}><User size={24} /></span>
          <ChevronDown size={16} className="tb-chev" />
        </button>
        {open && (
          <div className="tb-menu" role="menu">
            <div className="tb-menu-head">
              <div className="tb-m-name">{staff?.name || 'Admin'}</div>
              <div className="tb-m-sub">{staff?.role || 'owner'}{tenant?.name ? ` · ${tenant.name}` : ''}</div>
            </div>
            {canSettings && (
              <button role="menuitem" onClick={() => { setOpen(false); navigate('/settings') }}><Settings size={17} /> {t('nav.settings')}</button>
            )}
            <button role="menuitem" className="danger" onClick={() => { setOpen(false); onLogout() }}><LogOut size={17} /> {t('nav.logout')}</button>
          </div>
        )}
      </div>
    </header>
  )
}
