// src/lib/theme.js — dark / light theme (saved on this device). Import once in main.jsx so there is no flash.
import { useSyncExternalStore } from 'react'

const KEY = 'smartbiz-theme'
let current = 'dark'
try { const s = localStorage.getItem(KEY); if (s === 'light' || s === 'dark') current = s } catch { /* ignore */ }
const listeners = new Set()

function apply() {
  try {
    document.documentElement.setAttribute('data-theme', current)
    const m = document.querySelector('meta[name="theme-color"]')
    if (m) m.setAttribute('content', current === 'light' ? '#f3f6fb' : '#0a0f16')
  } catch { /* ignore */ }
}
apply()

export function setTheme(t) {
  if (t !== 'light' && t !== 'dark') return
  current = t
  try { localStorage.setItem(KEY, t) } catch { /* ignore */ }
  apply()
  listeners.forEach(fn => fn())
}
export const toggleTheme = () => setTheme(current === 'dark' ? 'light' : 'dark')

export function useTheme() {
  const theme = useSyncExternalStore(cb => { listeners.add(cb); return () => listeners.delete(cb) }, () => current)
  return { theme, setTheme, toggleTheme }
}
