// src/lib/reportEngine.js — pure report builders (no network, no DOM) so they can be tested.
// Every builder takes the loaded data + a context and returns { columns, rows, totals?, summary? }
//   column.type: text | int | money | pct | date | datetime | stars
const n  = v => Number(v) || 0
const r2 = v => Math.round(n(v) * 100) / 100
const pad = x => String(x).padStart(2, '0')
export const dayKey   = ts => { const d = new Date(ts); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` }
export const monthKey = ts => dayKey(ts).slice(0, 7)
const billTs = b => b.paid_at || b.created_at
const byId = list => Object.fromEntries((list || []).map(x => [x.id, x]))
const sum = (rows, f) => r2(rows.reduce((s, r) => s + n(f(r)), 0))

export const METHOD_LABEL = { cash: 'Cash', card: 'Card', mobile: 'QR / Mobile', qr: 'QR', bank: 'Bank', rider: 'Cash on delivery (rider)', split: 'Split', room: 'Charged to room' }
const mLabel = m => METHOD_LABEL[m] || (m ? String(m) : 'Other')

function orderTypeOf(o) {
  if (!o) return 'Other'
  if (o.source === 'online') return o.type === 'delivery' ? 'Online delivery' : 'Online pickup'
  if (o.table_id) return 'Dine-in'
  if (o.room_id) return 'Room service'
  if (o.type === 'takeaway') return 'Takeaway'
  if (o.type === 'delivery') return 'Delivery'
  return 'Other'
}

function groupBills(bills, keyFn) {
  const g = {}
  bills.forEach(b => { const k = keyFn(b); (g[k] = g[k] || []).push(b) })
  return g
}
const billLine = bs => ({
  bills: bs.length, subtotal: sum(bs, b => b.subtotal), service: sum(bs, b => b.service_charge), tax: sum(bs, b => b.tax),
  discount: sum(bs, b => b.discount), delivery: sum(bs, b => b.delivery_fee), tips: sum(bs, b => b.tip), total: sum(bs, b => b.total),
  avg: bs.length ? r2(sum(bs, b => b.total) / bs.length) : 0,
})
const SALES_COLS = [
  { key: 'bills', label: 'Bills', type: 'int' }, { key: 'subtotal', label: 'Subtotal', type: 'money' },
  { key: 'service', label: 'Service charge', type: 'money' }, { key: 'tax', label: 'Tax / VAT', type: 'money' },
  { key: 'discount', label: 'Discount', type: 'money' }, { key: 'delivery', label: 'Delivery', type: 'money' },
  { key: 'tips', label: 'Tips', type: 'money' }, { key: 'total', label: 'Total sales', type: 'money' }, { key: 'avg', label: 'Avg bill', type: 'money' },
]
function totalsOf(rows, cols) {
  const t = {}
  cols.forEach(c => { if (['int', 'money'].includes(c.type) && c.key !== 'avg') t[c.key] = r2(rows.reduce((s, r) => s + n(r[c.key]), 0)) })
  if (cols.some(c => c.key === 'avg') && t.bills) t.avg = r2(t.total / t.bills)
  return t
}
const salesSummary = bills => [
  { label: 'Total sales', value: sum(bills, b => b.total), type: 'money' }, { label: 'Bills', value: bills.length, type: 'int' },
  { label: 'Average bill', value: bills.length ? r2(sum(bills, b => b.total) / bills.length) : 0, type: 'money' },
]

export const REPORTS = [
  // ───────── SALES ─────────
  { id: 'daily_sales', group: 'Sales', title: 'Daily sales summary', needs: ['bills'], build: ({ bills }) => {
      const g = groupBills(bills, b => dayKey(billTs(b)))
      const columns = [{ key: 'date', label: 'Date', type: 'date' }, ...SALES_COLS]
      const rows = Object.keys(g).sort().map(k => ({ date: k, ...billLine(g[k]) }))
      return { columns, rows, totals: totalsOf(rows, columns), summary: salesSummary(bills) }
  } },
  { id: 'monthly_sales', group: 'Sales', title: 'Monthly sales summary', needs: ['bills'], build: ({ bills }) => {
      const g = groupBills(bills, b => monthKey(billTs(b)))
      const columns = [{ key: 'month', label: 'Month', type: 'text' }, ...SALES_COLS]
      const rows = Object.keys(g).sort().map(k => ({ month: k, ...billLine(g[k]) }))
      return { columns, rows, totals: totalsOf(rows, columns), summary: salesSummary(bills) }
  } },
  { id: 'payment_methods', group: 'Sales', title: 'Sales by payment method', needs: ['bills', 'splits'], build: ({ bills, splits }) => {
      const sb = {}; (splits || []).forEach(s => { (sb[s.bill_id] = sb[s.bill_id] || []).push(s) })
      const m = {}
      const add = (k, amt, billId) => { m[k] = m[k] || { bills: new Set(), amount: 0 }; m[k].bills.add(billId); m[k].amount += n(amt) }
      bills.forEach(b => {
        if (b.payment_method === 'split' && sb[b.id]) sb[b.id].forEach(s => add(s.payment_method, s.amount, b.id))
        else add(b.payment_method, b.total, b.id)
      })
      const all = Object.values(m).reduce((s, x) => s + x.amount, 0)
      const columns = [{ key: 'method', label: 'Payment method', type: 'text' }, { key: 'bills', label: 'Bills', type: 'int' }, { key: 'amount', label: 'Amount', type: 'money' }, { key: 'share', label: 'Share', type: 'pct' }]
      const rows = Object.entries(m).sort((a, b) => b[1].amount - a[1].amount).map(([k, x]) => ({ method: mLabel(k), bills: x.bills.size, amount: r2(x.amount), share: all ? r2(x.amount / all * 100) : 0 }))
      return { columns, rows, totals: { bills: bills.length, amount: r2(all) }, summary: salesSummary(bills) }
  } },
  { id: 'hourly_sales', group: 'Sales', title: 'Sales by hour of day', needs: ['bills'], build: ({ bills }) => {
      const g = groupBills(bills, b => new Date(billTs(b)).getHours())
      const columns = [{ key: 'hour', label: 'Hour', type: 'text' }, { key: 'bills', label: 'Bills', type: 'int' }, { key: 'total', label: 'Total sales', type: 'money' }, { key: 'avg', label: 'Avg bill', type: 'money' }]
      const rows = Object.keys(g).map(Number).sort((a, b) => a - b).map(h => ({ hour: `${pad(h)}:00 – ${pad(h)}:59`, bills: g[h].length, total: sum(g[h], b => b.total), avg: r2(sum(g[h], b => b.total) / g[h].length) }))
      return { columns, rows, totals: { bills: bills.length, total: sum(bills, b => b.total) }, summary: salesSummary(bills) }
  } },
  { id: 'item_sales', group: 'Sales', title: 'Sales by menu item', needs: ['bills', 'items', 'menuItems', 'categories'], build: ({ items, menuItems, categories }) => {
      const mi = byId(menuItems), cat = byId(categories), g = {}
      ;(items || []).filter(i => i.status !== 'cancelled').forEach(i => {
        const k = i.menu_item_id || i.name
        g[k] = g[k] || { item: i.name, category: cat[mi[i.menu_item_id]?.category_id]?.name || '—', qty: 0, revenue: 0 }
        g[k].qty += n(i.quantity); g[k].revenue += n(i.price) * n(i.quantity)
      })
      const columns = [{ key: 'item', label: 'Item', type: 'text' }, { key: 'category', label: 'Category', type: 'text' }, { key: 'qty', label: 'Qty sold', type: 'int' }, { key: 'revenue', label: 'Revenue', type: 'money' }, { key: 'avg', label: 'Avg price', type: 'money' }]
      const rows = Object.values(g).sort((a, b) => b.revenue - a.revenue).map(x => ({ ...x, revenue: r2(x.revenue), avg: x.qty ? r2(x.revenue / x.qty) : 0 }))
      return { columns, rows, totals: { qty: rows.reduce((s, r) => s + r.qty, 0), revenue: r2(rows.reduce((s, r) => s + r.revenue, 0)) } }
  } },
  { id: 'category_sales', group: 'Sales', title: 'Sales by category', needs: ['bills', 'items', 'menuItems', 'categories'], build: ({ items, menuItems, categories }) => {
      const mi = byId(menuItems), cat = byId(categories), g = {}
      ;(items || []).filter(i => i.status !== 'cancelled').forEach(i => {
        const k = cat[mi[i.menu_item_id]?.category_id]?.name || '—'
        g[k] = g[k] || { category: k, qty: 0, revenue: 0 }
        g[k].qty += n(i.quantity); g[k].revenue += n(i.price) * n(i.quantity)
      })
      const all = Object.values(g).reduce((s, x) => s + x.revenue, 0)
      const columns = [{ key: 'category', label: 'Category', type: 'text' }, { key: 'qty', label: 'Qty sold', type: 'int' }, { key: 'revenue', label: 'Revenue', type: 'money' }, { key: 'share', label: 'Share', type: 'pct' }]
      const rows = Object.values(g).sort((a, b) => b.revenue - a.revenue).map(x => ({ ...x, revenue: r2(x.revenue), share: all ? r2(x.revenue / all * 100) : 0 }))
      return { columns, rows, totals: { qty: rows.reduce((s, r) => s + r.qty, 0), revenue: r2(all) } }
  } },
  { id: 'cashier_sales', group: 'Sales', title: 'Sales by cashier', needs: ['bills', 'staff'], build: ({ bills, staff }) => {
      const st = byId(staff), g = groupBills(bills, b => b.cashier_id || 'none')
      const columns = [{ key: 'cashier', label: 'Cashier', type: 'text' }, ...SALES_COLS.filter(c => ['bills', 'discount', 'tips', 'total', 'avg'].includes(c.key))]
      const rows = Object.entries(g).map(([k, bs]) => ({ cashier: st[k]?.name || 'Unknown', ...billLine(bs) })).sort((a, b) => b.total - a.total)
      return { columns, rows, totals: totalsOf(rows, columns), summary: salesSummary(bills) }
  } },
  { id: 'order_type_sales', group: 'Sales', title: 'Sales by order type', needs: ['bills', 'orders'], build: ({ bills, orders }) => {
      const od = byId(orders), g = groupBills(bills, b => orderTypeOf(od[b.order_id]))
      const columns = [{ key: 'type', label: 'Order type', type: 'text' }, ...SALES_COLS.filter(c => ['bills', 'delivery', 'total', 'avg'].includes(c.key))]
      const rows = Object.entries(g).map(([k, bs]) => ({ type: k, ...billLine(bs) })).sort((a, b) => b.total - a.total)
      return { columns, rows, totals: totalsOf(rows, columns), summary: salesSummary(bills) }
  } },
  { id: 'discounts', group: 'Sales', title: 'Discounts given', needs: ['bills', 'staff'], build: ({ bills, staff }) => {
      const st = byId(staff)
      const columns = [{ key: 'date', label: 'Date', type: 'datetime' }, { key: 'bill', label: 'Bill no.', type: 'text' }, { key: 'cashier', label: 'Cashier', type: 'text' }, { key: 'subtotal', label: 'Subtotal', type: 'money' }, { key: 'discount', label: 'Discount', type: 'money' }, { key: 'total', label: 'Total', type: 'money' }]
      const rows = bills.filter(b => n(b.discount) > 0).map(b => ({ date: billTs(b), bill: b.bill_number, cashier: st[b.cashier_id]?.name || '—', subtotal: r2(b.subtotal), discount: r2(b.discount), total: r2(b.total) }))
      return { columns, rows, totals: { discount: sum(rows, r => r.discount), total: sum(rows, r => r.total) } }
  } },
  { id: 'tax_summary', group: 'Sales', title: 'Tax & service charge summary', needs: ['bills'], build: ({ bills }) => {
      const g = groupBills(bills, b => dayKey(billTs(b)))
      const columns = [{ key: 'date', label: 'Date', type: 'date' }, { key: 'bills', label: 'Bills', type: 'int' }, { key: 'net', label: 'Sales (after discount)', type: 'money' }, { key: 'service', label: 'Service charge', type: 'money' }, { key: 'tax', label: 'Tax / VAT', type: 'money' }, { key: 'total', label: 'Total', type: 'money' }]
      const rows = Object.keys(g).sort().map(k => ({ date: k, bills: g[k].length, net: r2(sum(g[k], b => b.subtotal) - sum(g[k], b => b.discount)), service: sum(g[k], b => b.service_charge), tax: sum(g[k], b => b.tax), total: sum(g[k], b => b.total) }))
      return { columns, rows, totals: totalsOf(rows, columns), summary: [{ label: 'Tax / VAT collected', value: sum(bills, b => b.tax), type: 'money' }, { label: 'Service charge', value: sum(bills, b => b.service_charge), type: 'money' }] }
  } },
  // ───────── OPERATIONS ─────────
  { id: 'voids', group: 'Operations', title: 'Voids & refunds', needs: ['voids', 'staff'], build: ({ voids, staff }) => {
      const st = byId(staff)
      const columns = [{ key: 'date', label: 'Date', type: 'datetime' }, { key: 'type', label: 'Type', type: 'text' }, { key: 'reason', label: 'Reason', type: 'text' }, { key: 'amount', label: 'Amount', type: 'money' }, { key: 'by', label: 'By', type: 'text' }, { key: 'approved', label: 'Approved by', type: 'text' }]
      const rows = (voids || []).map(v => ({ date: v.created_at, type: v.type || '—', reason: v.reason || '—', amount: r2(v.amount), by: st[v.created_by]?.name || '—', approved: st[v.approved_by]?.name || '—' }))
      return { columns, rows, totals: { amount: sum(rows, r => r.amount) } }
  } },
  { id: 'shift_z', group: 'Operations', title: 'Cash shift (Z) report', needs: ['shifts', 'moves', 'bills', 'staff'], build: ({ shifts, moves, bills, staff }) => {
      const st = byId(staff)
      const columns = [
        { key: 'cashier', label: 'Cashier', type: 'text' }, { key: 'opened', label: 'Opened', type: 'datetime' }, { key: 'closed', label: 'Closed', type: 'datetime' },
        { key: 'float', label: 'Opening float', type: 'money' }, { key: 'cashSales', label: 'Cash sales', type: 'money' }, { key: 'otherIn', label: 'Other cash in', type: 'money' },
        { key: 'out', label: 'Payouts', type: 'money' }, { key: 'refund', label: 'Refunds', type: 'money' }, { key: 'expected', label: 'Expected cash', type: 'money' },
        { key: 'counted', label: 'Counted', type: 'money' }, { key: 'variance', label: 'Variance', type: 'money' },
        { key: 'card', label: 'Card', type: 'money' }, { key: 'mobile', label: 'QR / Mobile', type: 'money' }, { key: 'bank', label: 'Bank', type: 'money' }, { key: 'rider', label: 'Rider COD', type: 'money' },
      ]
      const rows = (shifts || []).map(s => {
        const mv = (moves || []).filter(m => m.shift_id === s.id)
        const t = type => sum(mv.filter(m => m.type === type), m => m.amount)
        const float = n(s.opening_float)
        const otherIn = r2(t('in') - float)
        const expected = s.expected_cash != null ? r2(s.expected_cash) : r2(float + t('sale') + otherIn - t('out') - t('refund'))
        const from = new Date(s.opened_at).getTime(), to = s.closed_at ? new Date(s.closed_at).getTime() : Date.now()
        const inWin = bills.filter(b => { const x = new Date(billTs(b)).getTime(); return x >= from && x <= to })
        const m = k => sum(inWin.filter(b => b.payment_method === k), b => b.total)
        return { cashier: st[s.staff_id]?.name || '—', opened: s.opened_at, closed: s.closed_at || null, float, cashSales: t('sale'), otherIn, out: t('out'), refund: t('refund'),
                 expected, counted: s.closing_cash != null ? r2(s.closing_cash) : null, variance: s.variance != null ? r2(s.variance) : null, card: m('card'), mobile: m('mobile') + m('qr'), bank: m('bank'), rider: m('rider') }
      })
      return { columns, rows, totals: totalsOf(rows, columns), summary: [{ label: 'Shifts', value: rows.length, type: 'int' }, { label: 'Total variance', value: sum(rows, r => r.variance), type: 'money' }] }
  } },
  { id: 'rider_report', group: 'Operations', title: 'Delivery riders & cash hand-over', needs: ['onlineOrders', 'riders'], build: ({ onlineOrders, riders }) => {
      const rd = byId(riders), g = {}
      ;(onlineOrders || []).filter(o => o.rider_id).forEach(o => { (g[o.rider_id] = g[o.rider_id] || []).push(o) })
      const columns = [{ key: 'rider', label: 'Rider', type: 'text' }, { key: 'assigned', label: 'Assigned', type: 'int' }, { key: 'delivered', label: 'Delivered', type: 'int' }, { key: 'avgMin', label: 'Avg minutes (assign→deliver)', type: 'int' },
                       { key: 'collected', label: 'Cash collected', type: 'money' }, { key: 'received', label: 'Handed over', type: 'money' }, { key: 'outstanding', label: 'Outstanding', type: 'money' }]
      const rows = Object.entries(g).map(([id, os]) => {
        const del = os.filter(o => o.delivered_at)
        const mins = del.filter(o => o.rider_assigned_at).map(o => (new Date(o.delivered_at) - new Date(o.rider_assigned_at)) / 60000)
        const coll = os.filter(o => o.cash_collected)
        return { rider: rd[id]?.name || 'Unknown', assigned: os.length, delivered: del.length, avgMin: mins.length ? Math.round(mins.reduce((a, b) => a + b, 0) / mins.length) : 0,
                 collected: sum(coll, o => o.collected_amount), received: sum(coll.filter(o => o.rider_cash_received_at), o => o.collected_amount), outstanding: sum(coll.filter(o => !o.rider_cash_received_at), o => o.collected_amount) }
      })
      return { columns, rows, totals: { assigned: sum(rows, r => r.assigned), delivered: sum(rows, r => r.delivered), collected: sum(rows, r => r.collected), received: sum(rows, r => r.received), outstanding: sum(rows, r => r.outstanding) } }
  } },
  { id: 'online_orders', group: 'Operations', title: 'Online orders summary', needs: ['onlineOrders'], build: ({ onlineOrders }) => {
      const os = (onlineOrders || []).filter(o => o.status !== 'cancelled')
      const g = {}; os.forEach(o => { (g[dayKey(o.created_at)] = g[dayKey(o.created_at)] || []).push(o) })
      const columns = [{ key: 'date', label: 'Date', type: 'date' }, { key: 'orders', label: 'Orders', type: 'int' }, { key: 'delivery', label: 'Delivery', type: 'int' }, { key: 'pickup', label: 'Pickup', type: 'int' }, { key: 'fees', label: 'Delivery fees', type: 'money' }, { key: 'total', label: 'Total', type: 'money' }, { key: 'cancelled', label: 'Cancelled', type: 'int' }]
      const can = {}; (onlineOrders || []).filter(o => o.status === 'cancelled').forEach(o => { can[dayKey(o.created_at)] = (can[dayKey(o.created_at)] || 0) + 1 })
      const keys = [...new Set([...Object.keys(g), ...Object.keys(can)])].sort()
      const rows = keys.map(k => { const a = g[k] || []; return { date: k, orders: a.length, delivery: a.filter(o => o.type === 'delivery').length, pickup: a.filter(o => o.type !== 'delivery').length, fees: sum(a, o => o.delivery_fee), total: sum(a, o => o.total), cancelled: can[k] || 0 } })
      return { columns, rows, totals: totalsOf(rows, columns) }
  } },
  { id: 'reviews', group: 'Operations', title: 'Customer reviews (online orders)', needs: ['onlineOrders'], build: ({ onlineOrders }) => {
      const rs = (onlineOrders || []).filter(o => o.review_stars)
      const columns = [{ key: 'date', label: 'Date', type: 'datetime' }, { key: 'order', label: 'Order', type: 'text' }, { key: 'customer', label: 'Customer', type: 'text' }, { key: 'stars', label: 'Stars', type: 'int' }, { key: 'comment', label: 'Comment', type: 'text' }]
      const rows = rs.map(o => ({ date: o.reviewed_at || o.created_at, order: o.order_number, customer: o.customer_name || '—', stars: o.review_stars, comment: o.review_comment || '' }))
      const avg = rs.length ? r2(rs.reduce((s, o) => s + o.review_stars, 0) / rs.length) : 0
      return { columns, rows, summary: [{ label: 'Average rating', value: avg, type: 'text' }, { label: 'Reviews', value: rs.length, type: 'int' }] }
  } },
  // ───────── INVENTORY ─────────
  { id: 'stock_levels', group: 'Inventory', title: 'Stock on hand', needs: ['inventory'], snapshot: true, build: ({ inventory }) => {
      const columns = [{ key: 'item', label: 'Item', type: 'text' }, { key: 'category', label: 'Category', type: 'text' }, { key: 'unit', label: 'Unit', type: 'text' }, { key: 'qty', label: 'On hand', type: 'int' }, { key: 'min', label: 'Minimum', type: 'int' }, { key: 'status', label: 'Status', type: 'text' }, { key: 'cost', label: 'Cost / unit', type: 'money' }, { key: 'value', label: 'Stock value', type: 'money' }]
      const rows = (inventory || []).map(i => ({ item: i.name, category: i.category || '—', unit: i.unit || '', qty: n(i.quantity), min: n(i.min_quantity), status: n(i.quantity) <= n(i.min_quantity) ? 'LOW' : 'OK', cost: r2(i.cost_per_unit), value: r2(n(i.quantity) * n(i.cost_per_unit)) })).sort((a, b) => a.item.localeCompare(b.item))
      return { columns, rows, totals: { value: sum(rows, r => r.value) }, summary: [{ label: 'Items', value: rows.length, type: 'int' }, { label: 'Low stock', value: rows.filter(r => r.status === 'LOW').length, type: 'int' }, { label: 'Stock value', value: sum(rows, r => r.value), type: 'money' }] }
  } },
  { id: 'low_stock', group: 'Inventory', title: 'Low stock (re-order list)', needs: ['inventory'], snapshot: true, build: ({ inventory }) => {
      const columns = [{ key: 'item', label: 'Item', type: 'text' }, { key: 'supplier', label: 'Supplier', type: 'text' }, { key: 'unit', label: 'Unit', type: 'text' }, { key: 'qty', label: 'On hand', type: 'int' }, { key: 'min', label: 'Minimum', type: 'int' }, { key: 'short', label: 'Short by', type: 'int' }]
      const rows = (inventory || []).filter(i => n(i.quantity) <= n(i.min_quantity)).map(i => ({ item: i.name, supplier: i.supplier || '—', unit: i.unit || '', qty: n(i.quantity), min: n(i.min_quantity), short: Math.max(0, n(i.min_quantity) - n(i.quantity)) }))
      return { columns, rows }
  } },
  { id: 'stock_movements', group: 'Inventory', title: 'Stock movements', needs: ['inventory', 'invLog', 'staff'], build: ({ inventory, invLog, staff }) => {
      const it = byId(inventory), st = byId(staff)
      const columns = [{ key: 'date', label: 'Date', type: 'datetime' }, { key: 'item', label: 'Item', type: 'text' }, { key: 'type', label: 'Type', type: 'text' }, { key: 'qty', label: 'Quantity', type: 'int' }, { key: 'reason', label: 'Reason', type: 'text' }, { key: 'by', label: 'By', type: 'text' }]
      const rows = (invLog || []).map(l => ({ date: l.created_at, item: it[l.item_id]?.name || '—', type: l.type, qty: n(l.quantity), reason: l.reason || '', by: st[l.staff_id]?.name || '—' }))
      return { columns, rows }
  } },
  // ───────── GUESTS ─────────
  { id: 'reservations', group: 'Guests', title: 'Reservations', needs: ['reservations', 'tables', 'rooms'], build: ({ reservations, tables, rooms }) => {
      const tb = byId(tables), rm = byId(rooms)
      const columns = [{ key: 'from', label: 'From', type: 'datetime' }, { key: 'to', label: 'To', type: 'datetime' }, { key: 'guest', label: 'Guest', type: 'text' }, { key: 'phone', label: 'Phone', type: 'text' }, { key: 'pax', label: 'Guests', type: 'int' }, { key: 'for', label: 'Table / Room', type: 'text' }, { key: 'status', label: 'Status', type: 'text' }]
      const rows = (reservations || []).map(r => ({ from: r.date_from, to: r.date_to || null, guest: r.guest_name || '—', phone: r.guest_phone || '', pax: n(r.guest_count), for: r.room_id ? `Room ${rm[r.room_id]?.number || ''}` : r.table_id ? `Table ${tb[r.table_id]?.number || ''}` : '—', status: r.status || '' }))
      return { columns, rows, totals: { pax: sum(rows, r => r.pax) } }
  } },
  { id: 'rooms_status', group: 'Guests', title: 'Rooms list & rates', needs: ['rooms'], snapshot: true, build: ({ rooms }) => {
      const columns = [{ key: 'number', label: 'Room', type: 'text' }, { key: 'type', label: 'Type', type: 'text' }, { key: 'floor', label: 'Floor', type: 'text' }, { key: 'cap', label: 'Capacity', type: 'int' }, { key: 'rate', label: 'Rate / night', type: 'money' }, { key: 'status', label: 'Status', type: 'text' }]
      const rows = (rooms || []).map(r => ({ number: String(r.number), type: r.type || '', floor: r.floor != null ? String(r.floor) : '', cap: n(r.capacity), rate: r2(r.rate_per_night), status: r.status || '' }))
      return { columns, rows }
  } },
  { id: 'top_customers', group: 'Guests', title: 'Top customers', needs: ['customers'], snapshot: true, build: ({ customers }) => {
      const columns = [{ key: 'name', label: 'Customer', type: 'text' }, { key: 'phone', label: 'Phone', type: 'text' }, { key: 'visits', label: 'Visits', type: 'int' }, { key: 'spent', label: 'Total spent', type: 'money' }, { key: 'points', label: 'Loyalty points', type: 'int' }]
      const rows = [...(customers || [])].sort((a, b) => n(b.total_spent) - n(a.total_spent)).slice(0, 200).map(c => ({ name: c.name, phone: c.phone || '', visits: n(c.visit_count), spent: r2(c.total_spent), points: n(c.loyalty_points) }))
      return { columns, rows, totals: { spent: sum(rows, r => r.spent) } }
  } },
]

REPORTS.push(
  { id: 'guest_register', group: 'Hotel', title: 'Guest register (keep 3 years)', needs: ['stays', 'rooms'], build: ({ stays, rooms }) => {
      const rm = byId(rooms)
      const columns = [{ key: 'in', label: 'Arrival', type: 'datetime' }, { key: 'out', label: 'Departure', type: 'datetime' }, { key: 'room', label: 'Room', type: 'text' }, { key: 'guest', label: 'Guest', type: 'text' }, { key: 'idno', label: 'NIC / Passport', type: 'text' }, { key: 'nationality', label: 'Nationality', type: 'text' }, { key: 'address', label: 'Address', type: 'text' }, { key: 'phone', label: 'Phone', type: 'text' }, { key: 'guests', label: 'Guests', type: 'int' }]
      const rows = (stays || []).map(s => ({ in: s.check_in, out: s.check_out || '', room: String(rm[s.room_id]?.number || ''), guest: s.guest_name, idno: s.id_no || '', nationality: s.nationality || '', address: s.address || '', phone: s.guest_phone || '', guests: n(s.guests) }))
      return { columns, rows }
  } },
  { id: 'occupancy', group: 'Hotel', title: 'Occupancy, ADR & RevPAR', needs: ['stays', 'rooms'], build: ({ stays, rooms }, range) => {
      const count = (rooms || []).length, rows = []
      const next = d => { const x = new Date(d); x.setDate(x.getDate() + 1); return x }
      const today = dayKey(Date.now())
      for (let d = new Date(range.start); d < range.end && dayKey(d) <= today; d = next(d)) {
        const k = dayKey(d)
        const inHouse = (stays || []).filter(s => {
          const a = dayKey(s.check_in), out = dayKey(s.check_out || Date.now()), b = out > a ? out : dayKey(next(s.check_in))
          return a <= k && k < b
        })
        const revenue = sum(inHouse, s => s.rate), sold = inHouse.length
        rows.push({ date: k, rooms: count, sold, occ: count ? r2(sold * 100 / count) : 0, revenue, adr: sold ? r2(revenue / sold) : 0, revpar: count ? r2(revenue / count) : 0 })
      }
      const columns = [{ key: 'date', label: 'Date', type: 'date' }, { key: 'rooms', label: 'Rooms', type: 'int' }, { key: 'sold', label: 'Occupied', type: 'int' },
        { key: 'occ', label: 'Occupancy', type: 'pct' }, { key: 'revenue', label: 'Room revenue (before tax)', type: 'money' }, { key: 'adr', label: 'ADR', type: 'money' }, { key: 'revpar', label: 'RevPAR', type: 'money' }]
      const sold = sum(rows, r => r.sold), revenue = sum(rows, r => r.revenue), avail = count * rows.length
      return { columns, rows, totals: { sold, revenue, occ: avail ? r2(sold * 100 / avail) : 0, adr: sold ? r2(revenue / sold) : 0, revpar: avail ? r2(revenue / avail) : 0 } }
  } },
  { id: 'checkouts', group: 'Hotel', title: 'Room check-outs', needs: ['checkouts', 'rooms'], build: ({ checkouts, rooms }) => {
      const rm = byId(rooms)
      const rows = (checkouts || []).map(s => ({ date: s.check_out, room: String(rm[s.room_id]?.number || '—'), guest: s.guest_name, nights: n(s.bill?.nights),
        rent: n(s.bill?.room), service: n(s.bill?.sc), tax: n(s.bill?.vat), total: n(s.total) }))
      const columns = [{ key: 'date', label: 'Check-out', type: 'datetime' }, { key: 'room', label: 'Room', type: 'text' }, { key: 'guest', label: 'Guest', type: 'text' }, { key: 'nights', label: 'Nights', type: 'int' },
        { key: 'rent', label: 'Room rent', type: 'money' }, { key: 'service', label: 'Service charge', type: 'money' }, { key: 'tax', label: 'VAT', type: 'money' }, { key: 'total', label: 'Bill total (incl. restaurant)', type: 'money' }]
      return { columns, rows, totals: totalsOf(rows, columns) }
  } },
)

REPORTS.push(
  { id: 'food_cost', group: 'Inventory', title: 'Food cost %', needs: ['bills', 'invLog', 'inventory'], build: ({ bills, invLog, inventory }) => {
      const item = byId(inventory), days = {}
      const at = k => (days[k] = days[k] || { date: k, sales: 0, used: 0, waste: 0 })
      ;(bills || []).forEach(b => { at(dayKey(billTs(b))).sales += n(b.subtotal) - n(b.discount) })
      ;(invLog || []).filter(l => ['sale', 'out', 'waste'].includes(l.type)).forEach(l => {
        at(dayKey(l.created_at))[l.type === 'waste' ? 'waste' : 'used'] += Math.abs(n(l.quantity)) * n(item[l.item_id]?.cost_per_unit)
      })
      const pct = r => r.sales > 0 ? r2((r.used + r.waste) * 100 / r.sales) : 0
      const rows = Object.values(days).sort((a, b) => a.date.localeCompare(b.date)).map(r => ({ date: r.date, sales: r2(r.sales), used: r2(r.used), waste: r2(r.waste), pct: pct(r) }))
      const columns = [{ key: 'date', label: 'Date', type: 'date' }, { key: 'sales', label: 'Net sales', type: 'money' }, { key: 'used', label: 'Stock used (cost)', type: 'money' },
        { key: 'waste', label: 'Wastage (cost)', type: 'money' }, { key: 'pct', label: 'Food cost %', type: 'pct' }]
      const t = { sales: sum(rows, r => r.sales), used: sum(rows, r => r.used), waste: sum(rows, r => r.waste) }
      return { columns, rows, totals: { ...t, pct: pct(t) } }
  } },
)

REPORTS.push(
  { id: 'vat', group: 'Sales', title: 'VAT summary', needs: ['bills', 'checkouts', 'vatExtra'], build: ({ bills, checkouts, tenant, eventPays, refunds, refundBills }) => {
      const days = {}
      const at = k => (days[k] = days[k] || { date: k, rGross: 0, rVat: 0, hGross: 0, hVat: 0, bGross: 0, bVat: 0, ref: 0, refVat: 0 })
      const rate = tenant?.vat_enabled ? n(tenant.tax_rate) : 0
      ;(bills || []).forEach(b => { const d = at(dayKey(billTs(b))); d.rGross += n(b.total); d.rVat += n(b.tax) })
      ;(checkouts || []).forEach(s => {   // room part only: restaurant bills charged to the room are already counted above
        const b = s.bill || {}, extra = (b.levies || []).reduce((t, l) => t + n(l.amount), 0)
        const charges = (b.taxable != null ? n(b.taxable) : n(b.room))
        const d = at(dayKey(s.check_out)); d.hVat += n(b.vat); d.hGross += charges + n(b.sc) + extra + (b.vat_incl ? 0 : n(b.vat))
      })
      // banquet: money received; VAT is estimated as included in the agreed total
      ;(eventPays || []).forEach(p => {
        if (p.events?.status === 'cancelled') return
        const d = at(dayKey(p.created_at)); d.bGross += n(p.amount); d.bVat += n(p.amount) * rate / (100 + rate)
      })
      // refunds of paid bills, VAT share in proportion to that bill
      const byOrder = {}
      ;(refundBills || []).forEach(b => { if (b.payment_status === 'paid') byOrder[b.order_id] = b })
      ;(refunds || []).forEach(v => {
        const b = byOrder[v.order_id]
        if (!b || !(n(b.total) > 0)) return
        const amt = Math.min(n(v.amount), n(b.total)), d = at(dayKey(v.created_at))
        d.ref += amt; d.refVat += amt * n(b.tax) / n(b.total)
      })
      const rows = Object.values(days).sort((a, b) => a.date.localeCompare(b.date)).map(r => ({ date: r.date, rGross: r2(r.rGross), rVat: r2(r.rVat), hGross: r2(r.hGross), hVat: r2(r.hVat), bGross: r2(r.bGross), bVat: r2(r.bVat), ref: r2(r.ref), refVat: r2(r.refVat), vat: r2(r.rVat + r.hVat + r.bVat - r.refVat) }))
      const columns = [{ key: 'date', label: 'Date', type: 'date' }, { key: 'rGross', label: 'Restaurant total', type: 'money' }, { key: 'rVat', label: 'Restaurant VAT', type: 'money' },
        { key: 'hGross', label: 'Room total', type: 'money' }, { key: 'hVat', label: 'Room VAT', type: 'money' },
        { key: 'bGross', label: 'Banquet received', type: 'money' }, { key: 'bVat', label: 'Banquet VAT (est.)', type: 'money' },
        { key: 'ref', label: 'Refunds', type: 'money' }, { key: 'refVat', label: 'Refund VAT', type: 'money' }, { key: 'vat', label: 'Net VAT', type: 'money' }]
      return { columns, rows, totals: totalsOf(rows, columns) }
  } },
)

REPORTS.push(
  { id: 'audit', group: 'Operations', title: 'Audit log (owner only)', needs: ['audit'], build: ({ audit }) => {
      const columns = [{ key: 'date', label: 'Time', type: 'datetime' }, { key: 'who', label: 'Who', type: 'text' }, { key: 'action', label: 'Action', type: 'text' },
        { key: 'detail', label: 'Detail', type: 'text' }, { key: 'amount', label: 'Amount', type: 'money' }]
      const rows = (audit || []).map(a => ({ date: a.created_at, who: a.staff_name || 'System / customer', action: a.action, detail: a.detail || '', amount: n(a.amount) }))
      return { columns, rows, totals: {} }
  } },
)

export const REPORT_GROUPS = ['Sales', 'Operations', 'Inventory', 'Guests', 'Hotel']
export const getReport = id => REPORTS.find(r => r.id === id)

// ── display / export helpers ──
export function fmtCell(v, type) {
  if (v === null || v === undefined || v === '') return type === 'money' || type === 'int' ? '' : '—'
  if (type === 'money') return Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  if (type === 'int') return Number(v).toLocaleString('en-US')
  if (type === 'pct') return Number(v).toFixed(1) + '%'
  if (type === 'date') return String(v)
  if (type === 'datetime') { const d = new Date(v); return isNaN(d) ? String(v) : `${dayKey(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}` }
  return String(v)
}
// tabular form for CSV / Excel / PDF:  { head:[...], body:[[...]], foot:[...]|null, align:[...] }
export function toTable(report, raw = false) {
  const { columns, rows, totals } = report
  const head = columns.map(c => c.label)
  const cell = (r, c) => raw && ['money', 'int', 'pct'].includes(c.type) ? (r[c.key] ?? '') : fmtCell(r[c.key], c.type)
  const body = rows.map(r => columns.map(c => cell(r, c)))
  let foot = null
  if (totals && Object.keys(totals).length) foot = columns.map((c, i) => i === 0 ? 'TOTAL' : (totals[c.key] !== undefined ? (raw && ['money', 'int', 'pct'].includes(c.type) ? totals[c.key] : fmtCell(totals[c.key], c.type)) : ''))
  return { head, body, foot, align: columns.map(c => ['money', 'int', 'pct'].includes(c.type) ? 'right' : 'left') }
}
