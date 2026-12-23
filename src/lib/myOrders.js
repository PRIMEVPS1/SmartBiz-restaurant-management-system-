// src/lib/myOrders.js — the customer's own order list, kept on THIS phone (no login needed). Per restaurant (slug).
const key = slug => 'sb_orders_' + slug
const MAX = 50

export function getMyOrders(slug) {
  try {
    const list = JSON.parse(localStorage.getItem(key(slug)) || '[]')
    // old single "last order" value from update 24 → move into the list once
    const last = JSON.parse(localStorage.getItem('sb_last_' + slug) || 'null')
    if (last && last.token && !list.some(x => x.token === last.token)) list.unshift({ token: last.token, no: last.no, at: last.at })
    return Array.isArray(list) ? list : []
  } catch { return [] }
}

export function addMyOrder(slug, entry) {
  if (!slug || !entry || !entry.token) return
  try {
    const list = getMyOrders(slug).filter(x => x.token !== entry.token)
    list.unshift({ token: entry.token, no: entry.no || '', at: entry.at || Date.now(), total: entry.total, type: entry.type })
    list.sort((a, b) => b.at - a.at)
    localStorage.setItem(key(slug), JSON.stringify(list.slice(0, MAX)))
  } catch { /* ignore */ }
}

export function clearMyOrders(slug) {
  try { localStorage.removeItem(key(slug)); localStorage.removeItem('sb_last_' + slug) } catch { /* ignore */ }
}

// one status line for an order returned by get_online_order  →  { label, tone: ok|go|warn|bad, active }
export function orderStatus(o, L) {
  const delivery = o.type === 'delivery'
  if (o.status === 'cancelled') return { label: L('Cancelled', 'අවලංගුයි', 'ரத்து'), tone: 'bad', active: false }
  if (o.delivery_status === 'delivered' || ['served', 'completed', 'paid'].includes(o.status) || (!delivery && o.status === 'billed')) return { label: delivery ? L('Delivered', 'ලැබුණා', 'டெலிவரி முடிந்தது') : L('Completed', 'අවසන්', 'முடிந்தது'), tone: 'ok', active: false }
  if (o.delivery_status === 'arrived') return { label: '🔔 ' + L('Rider at your door', 'Rider දොර ගාව', 'ரைடர் வாசலில்'), tone: 'go', active: true }
  if (o.delivery_status === 'picked') return { label: '🛵 ' + L('On the way', 'එනවා', 'வழியில்'), tone: 'go', active: true }
  if (o.accepted === false) return { label: '⏳ ' + L('Waiting for the restaurant', 'අවන්හල භාර ගන්නකම්', 'உணவகம் ஏற்கக் காத்திருக்கிறது'), tone: 'warn', active: true }
  if (o.status === 'ready') return { label: '✅ ' + (delivery ? L('Ready — rider soon', 'සූදානම් — rider එනවා', 'தயார் — ரைடர் விரைவில்') : L('Ready for pickup', 'රැගෙන යන්න සූදානම්', 'பிக்கப்புக்குத் தயார்')), tone: 'go', active: true }
  if (o.status === 'preparing') return { label: '👨‍🍳 ' + L('Being prepared', 'හදනවා', 'தயாராகிறது'), tone: 'go', active: true }
  return { label: L('Order accepted', 'ඇණවුම භාර ගත්තා', 'ஆர்டர் ஏற்கப்பட்டது'), tone: 'go', active: true }
}
