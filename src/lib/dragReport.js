// src/lib/dragReport.js — makes the floating yellow "Report a problem" button (injected by the external report-problem.js) draggable.
// Hold & drag it anywhere; the position is remembered on this device. A short tap still opens the report form.
const KEY = 'smartbiz-report-pos'
const done = new WeakSet()

function textOf(el) {
  try { return ((el.textContent || '') + ' ' + (el.shadowRoot ? el.shadowRoot.textContent : '')).toLowerCase() } catch { return '' }
}
function looksLikeIt(el) {
  if (!(el instanceof HTMLElement) || done.has(el)) return false
  if (el.id === 'root' || el.tagName === 'SCRIPT' || el.tagName === 'STYLE') return false
  const cs = getComputedStyle(el)
  if (cs.position !== 'fixed') return false
  const r = el.getBoundingClientRect()
  if (r.width < 30 || r.width > 320 || r.height > 120) return false
  return /report|problem|ගැටලු|சிக்கல்/.test(textOf(el)) || /report/i.test(el.id + ' ' + el.className)
}

function place(el, x, y) {
  const r = el.getBoundingClientRect()
  const nx = Math.min(Math.max(4, x), window.innerWidth - r.width - 4)
  const ny = Math.min(Math.max(4, y), window.innerHeight - r.height - 4)
  el.style.setProperty('left', nx + 'px', 'important')
  el.style.setProperty('top', ny + 'px', 'important')
  el.style.setProperty('right', 'auto', 'important')
  el.style.setProperty('bottom', 'auto', 'important')
  return { x: nx, y: ny }
}

function attach(el) {
  done.add(el)
  el.classList.add('sb-report-btn')   // print CSS hides this class (see ShellTop.css)
  el.style.touchAction = 'none'
  el.style.userSelect = 'none'
  el.setAttribute('draggable', 'false')
  try { const p = JSON.parse(localStorage.getItem(KEY) || 'null'); if (p && typeof p.x === 'number') place(el, p.x, p.y) } catch { /* ignore */ }
  window.addEventListener('resize', () => { const r = el.getBoundingClientRect(); place(el, r.left, r.top) })

  let st = null, moved = false
  el.addEventListener('pointerdown', e => {
    const r = el.getBoundingClientRect()
    st = { sx: e.clientX, sy: e.clientY, ox: r.left, oy: r.top, id: e.pointerId }
    moved = false
    try { el.setPointerCapture(e.pointerId) } catch { /* ignore */ }
  }, true)
  el.addEventListener('pointermove', e => {
    if (!st) return
    const dx = e.clientX - st.sx, dy = e.clientY - st.sy
    if (!moved && Math.abs(dx) + Math.abs(dy) < 8) return
    moved = true
    e.preventDefault()
    place(el, st.ox + dx, st.oy + dy)
  }, true)
  const end = () => {
    if (st && moved) { const r = el.getBoundingClientRect(); try { localStorage.setItem(KEY, JSON.stringify({ x: r.left, y: r.top })) } catch { /* ignore */ } }
    st = null
  }
  el.addEventListener('pointerup', end, true)
  el.addEventListener('pointercancel', end, true)
  // a drag must not count as a tap
  el.addEventListener('click', e => { if (moved) { e.stopImmediatePropagation(); e.preventDefault(); moved = false } }, true)
}

function scan(root) {
  const list = root === document.body ? Array.from(document.body.children) : [root]
  list.forEach(el => { if (looksLikeIt(el)) attach(el) })
}

// ── Never print the Report button on bills / KOT / QR sheets ──
// Hide every fixed-position element that sits directly in <body> (except the printable portals) while printing.
const hiddenForPrint = []
function hideForPrint() {
  if (hiddenForPrint.length) return
  Array.from(document.body.children).forEach(el => {
    if (!(el instanceof HTMLElement)) return
    if (el.id === 'root' || el.tagName === 'SCRIPT' || el.tagName === 'STYLE') return
    if (el.classList.contains('print-receipt') || el.classList.contains('qr-sheet')) return
    if (el.querySelector('.print-receipt, .qr-sheet')) return
    const isReport = el.classList.contains('sb-report-btn') || getComputedStyle(el).position === 'fixed'
    if (!isReport) return
    hiddenForPrint.push([el, el.style.getPropertyValue('display'), el.style.getPropertyPriority('display')])
    el.style.setProperty('display', 'none', 'important')
  })
}
function showAfterPrint() {
  while (hiddenForPrint.length) {
    const [el, v, pr] = hiddenForPrint.pop()
    if (v) el.style.setProperty('display', v, pr); else el.style.removeProperty('display')
  }
}
if (typeof window !== 'undefined') {
  window.addEventListener('beforeprint', hideForPrint)
  window.addEventListener('afterprint', showAfterPrint)
  try {
    const mq = window.matchMedia('print')
    const onMq = e => { if (e.matches) hideForPrint(); else showAfterPrint() }
    if (mq.addEventListener) mq.addEventListener('change', onMq); else if (mq.addListener) mq.addListener(onMq)
  } catch { /* ignore */ }
}

if (typeof document !== 'undefined') {
  const start = () => {
    scan(document.body)
    new MutationObserver(muts => muts.forEach(m => m.addedNodes.forEach(n => { if (n.nodeType === 1) scan(n) }))).observe(document.body, { childList: true })
    let tries = 0
    const iv = setInterval(() => { scan(document.body); if (++tries > 30) clearInterval(iv) }, 1000)   // the script loads late: look for ~30 s
  }
  if (document.body) start(); else window.addEventListener('DOMContentLoaded', start)
}
