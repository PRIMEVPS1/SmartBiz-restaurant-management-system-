// src/lib/pricing.js — one place for bill maths
// Order:  subtotal − discount → service charge → extra levies (TDL, SSCL …) → VAT
// VAT is OFF by default. prices_include_vat=false → VAT added on top; true → VAT is inside the prices.
export const vatOn = (tenant) => !!tenant?.vat_enabled

const n = (v) => Number(v) || 0
const r2 = (v) => Math.round((v + Number.EPSILON) * 100) / 100

// Service charge % that really applies: off when the owner switched it off, and anything outside 0–100 is a typing mistake → ignored
export const serviceRate = (tenant) => {
  if (tenant?.service_charge_enabled === false) return 0
  const r = n(tenant?.service_charge)
  return r > 0 && r <= 100 ? r : 0
}

// BYOB / corkage: tenant.corkage_fee + tenant.corkage_type  →  'bottle' (Rs per bottle) | 'flat' (Rs once per bill) | 'percent' (% of the bill)
export function corkageAmount({ tenant = {}, bottles = 0, subtotal = 0 }) {
  const fee = n(tenant?.corkage_fee), b = Math.max(0, n(bottles))
  if (!(fee > 0) || b <= 0) return 0
  const type = tenant?.corkage_type || 'bottle'
  if (type === 'flat') return r2(fee)
  if (type === 'percent') return r2(n(subtotal) * Math.min(fee, 100) / 100)
  return r2(b * fee)
}

// tenant.extra_levies = [{ name, rate, compound }]   compound=true → levy is charged on the running total (tax-on-tax)
// discountType: 'amt' (Rs) | 'pct' (% of subtotal).  serviceRateOverride: null = use Settings, number = rate for this bill only (0 = no service charge)
export function calcTotals({ items = [], tenant = {}, discount = 0, discountType = 'amt', serviceRateOverride = null }) {
  const live = items.filter(i => i.status !== 'cancelled')
  const subtotal = r2(live.reduce((s, i) => s + n(i.price) * n(i.quantity), 0))
  const disc = discountType === 'pct'
    ? r2(subtotal * Math.min(Math.max(n(discount), 0), 100) / 100)
    : Math.min(Math.max(n(discount), 0), subtotal)
  const base = subtotal - disc

  const scRate = serviceRateOverride != null ? Math.min(Math.max(n(serviceRateOverride), 0), 100) : serviceRate(tenant)
  const sc = r2(base * scRate / 100)

  const levies = []
  let running = base + sc
  const list = Array.isArray(tenant?.extra_levies) ? tenant.extra_levies : []
  for (const lv of list) {
    const rate = n(lv?.rate)
    if (!(rate > 0) || lv?.enabled === false) continue
    const onBase = lv.compound === false ? (base + sc) : running
    const amount = r2(onBase * rate / 100)
    levies.push({ name: lv.name || 'Levy', rate, amount })
    running += amount
  }
  const levyTotal = r2(levies.reduce((s, l) => s + l.amount, 0))
  const gross0 = base + sc + levyTotal

  const on = vatOn(tenant)
  const rate = on ? n(tenant?.tax_rate) : 0
  const incl = on && !!tenant?.prices_include_vat

  let tax = 0, total
  if (!on || rate <= 0) {
    total = gross0
  } else if (incl) {
    tax = r2(gross0 - gross0 / (1 + rate / 100))
    total = gross0
  } else {
    tax = r2(gross0 * rate / 100)
    total = gross0 + tax
  }
  return { subtotal, discount: disc, sc, scRate, levies, levyTotal, tax, taxRate: rate, incl, total: r2(total) }
}

// Tourist currencies: tenant.display_currencies = [{ code:'USD', rate:300 }]  (rate = LKR per 1 unit). Information only.
export function fxLines(total, tenant) {
  const list = Array.isArray(tenant?.display_currencies) ? tenant.display_currencies : []
  return list.filter(c => c?.code && n(c.rate) > 0)
             .map(c => ({ code: String(c.code).toUpperCase(), amount: r2(n(total) / n(c.rate)) }))
}
