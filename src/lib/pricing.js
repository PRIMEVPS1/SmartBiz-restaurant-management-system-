// src/lib/pricing.js — one place for bill maths (service charge → VAT)
// VAT is OFF by default. When ON: prices_include_vat=false → VAT added on top; true → VAT is inside the prices.
export const vatOn = (tenant) => !!tenant?.vat_enabled

const n = (v) => Number(v) || 0
const r2 = (v) => Math.round((v + Number.EPSILON) * 100) / 100

// items: [{ price, quantity, status }]   discount: amount (Rs.)
export function calcTotals({ items = [], tenant = {}, discount = 0 }) {
  const live = items.filter(i => i.status !== 'cancelled')
  const subtotal = r2(live.reduce((s, i) => s + n(i.price) * n(i.quantity), 0))
  const disc = Math.min(Math.max(n(discount), 0), subtotal)
  const base = subtotal - disc

  const scRate = n(tenant?.service_charge)
  const sc = r2(base * scRate / 100)

  const on = vatOn(tenant)
  const rate = on ? n(tenant?.tax_rate) : 0
  const incl = on && !!tenant?.prices_include_vat

  let tax = 0, total
  if (!on || rate <= 0) {
    total = base + sc
  } else if (incl) {
    const gross = base + sc                       // VAT already inside
    tax = r2(gross - gross / (1 + rate / 100))
    total = gross
  } else {
    tax = r2((base + sc) * rate / 100)
    total = base + sc + tax
  }
  return { subtotal, discount: disc, sc, scRate, tax, taxRate: rate, incl, total: r2(total) }
}
