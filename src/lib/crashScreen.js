// src/lib/crashScreen.js — shows a readable error on screen instead of a blank page (imported FIRST in main.jsx)
export function showCrash(title, detail) {
  try {
    let box = document.getElementById('sbz-crash')
    if (!box) {
      box = document.createElement('div')
      box.id = 'sbz-crash'
      box.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:#0b1220;color:#f1f5f9;padding:20px;overflow:auto;font:14px/1.5 system-ui,sans-serif'
      document.body.appendChild(box)
    }
    const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]))
    box.innerHTML =
      '<div style="font-size:20px;font-weight:800;margin-bottom:6px">⚠️ SmartBiz error</div>' +
      '<div style="color:#fca5a5;margin-bottom:12px;word-break:break-word">' + esc(title) + '</div>' +
      '<pre style="white-space:pre-wrap;word-break:break-word;background:#111a2b;padding:12px;border-radius:10px;font-size:12px;max-height:50vh;overflow:auto">' + esc(detail || '') + '</pre>' +
      '<div style="margin-top:14px;display:flex;gap:10px;flex-wrap:wrap">' +
      '<button id="sbz-clear" style="padding:12px 18px;border-radius:12px;border:0;background:#29b6f6;color:#04121f;font-weight:700;font-size:15px">Clear cache &amp; reload</button>' +
      '<button id="sbz-reload" style="padding:12px 18px;border-radius:12px;border:1px solid #334155;background:transparent;color:#f1f5f9;font-size:15px">Reload</button></div>' +
      '<div style="margin-top:12px;color:#94a3b8;font-size:12px">Send a screenshot of this screen to the developer.</div>'
    document.getElementById('sbz-reload').onclick = () => location.reload()
    document.getElementById('sbz-clear').onclick = async () => {
      try {
        const regs = await navigator.serviceWorker?.getRegistrations?.()
        for (const r of regs || []) await r.unregister()
        for (const k of await caches.keys()) await caches.delete(k)
      } catch { /* ignore */ }
      location.reload()
    }
  } catch { /* nothing more we can do */ }
}

window.addEventListener('error', e => {
  if (!e.error && /ResizeObserver/.test(e.message || '')) return
  showCrash(e.message || 'Error', (e.error && e.error.stack) || (e.filename + ':' + e.lineno))
})
window.addEventListener('unhandledrejection', e => {
  const r = e.reason
  const msg = (r && r.message) || String(r)
  if (/Failed to fetch|NetworkError|Load failed|AbortError/i.test(msg)) return   // normal when offline
  showCrash('Unhandled: ' + msg, (r && r.stack) || '')
})
