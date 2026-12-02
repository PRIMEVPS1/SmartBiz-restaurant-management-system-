// src/components/IdleGuard.jsx
// Automatic logout when nobody touches the screen for N minutes (Settings → "Auto logout").
// Kitchen / Bar display windows (?display=1) and the Print Station page are exempt — they stay on all day.
import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useStore } from '../store/useStore'

const KEY = 'sb-last-active'
const DEFAULT_MIN = 15
const WARN_SEC = 60

export default function IdleGuard() {
  const { user, tenant, staff } = useStore()
  const location = useLocation()
  const [left, setLeft] = useState(null)         // seconds left when the warning is showing
  const exempt = new URLSearchParams(location.search).get('display') === '1' || location.pathname.startsWith('/print-station')
  const minutes = tenant?.idle_logout_minutes ?? DEFAULT_MIN       // 0 = never
  const limit = minutes * 60
  const last = useRef(Date.now())

  const touch = () => { last.current = Date.now(); try { sessionStorage.setItem(KEY, String(last.current)) } catch { /* ignore */ } }

  async function logout() {
    try { await supabase.auth.signOut() } catch { /* offline: still clear locally */ }
    useStore.getState().logout()
    try { sessionStorage.setItem('sb-idle-msg', '1') } catch { /* ignore */ }
    window.location.href = '/login'
  }

  useEffect(() => {
    if (!user || exempt || !limit) { setLeft(null); return }
    const saved = Number(sessionStorage.getItem(KEY) || 0)
    if (saved && Date.now() - saved > limit * 1000) { logout(); return }      // reopened after a long break
    touch()
    const evs = ['pointerdown', 'keydown', 'touchstart', 'wheel', 'scroll']
    let throttle = 0
    const onAct = () => { const n = Date.now(); if (n - throttle > 1000) { throttle = n; touch(); setLeft(null) } }
    evs.forEach(e => window.addEventListener(e, onAct, { passive: true }))
    const tick = () => {
      const idle = (Date.now() - last.current) / 1000
      if (idle >= limit) logout()
      else if (idle >= limit - WARN_SEC) setLeft(Math.ceil(limit - idle))
      else setLeft(null)
    }
    const iv = setInterval(tick, 1000)
    const vis = () => { if (!document.hidden) tick() }          // timers sleep in the background → re-check on return
    document.addEventListener('visibilitychange', vis)
    return () => { evs.forEach(e => window.removeEventListener(e, onAct)); clearInterval(iv); document.removeEventListener('visibilitychange', vis) }
  }, [user?.id, exempt, limit])

  if (left === null) return null
  return (
    <div onClick={() => { touch(); setLeft(null) }}
      style={{ position: 'fixed', left: 12, right: 12, bottom: 84, zIndex: 2000, background: '#4a3512', color: '#fff', borderRadius: 14, padding: '12px 16px',
               display: 'flex', alignItems: 'center', gap: 12, boxShadow: '0 10px 30px rgba(0,0,0,.45)', cursor: 'pointer', fontSize: 14 }}>
      <span style={{ fontSize: 22 }}>⏱️</span>
      <span style={{ flex: 1 }}>You will be logged out in <b>{left}s</b> because of inactivity.</span>
      <button style={{ padding: '8px 14px', borderRadius: 10, border: 0, background: '#29b6f6', color: '#04131c', fontWeight: 700 }}>Stay logged in</button>
    </div>
  )
}
