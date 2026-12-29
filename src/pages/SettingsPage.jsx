// src/pages/SettingsPage.jsx — settings for any size of business (EN / සිං / த)
import { useEffect, useMemo, useState } from 'react'
import { Building2, Sparkles, Receipt, Globe, ChefHat, ShieldCheck, Gem, Info, Plus, Trash2, Check, Upload, Store, Wine, Hotel, Crown, ShoppingBag, Copy, ExternalLink } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useStore } from '../store/useStore'
import toast from 'react-hot-toast'
import './SettingsPage.css'
import { INV_MODES } from '../lib/inventoryEngine'
import { calcTotals, fxLines } from '../lib/pricing'
import { useI18n } from '../lib/i18n'
import { useTr } from '../lib/tr'
import PosterButton from '../components/PosterButton'
import AboutSection from '../components/AboutSection'
import BackupCard from '../components/BackupCard'
import { enabledModules } from '../lib/features'

const CURRENCIES = ['LKR', 'USD', 'EUR', 'GBP', 'INR']
const FX_CHOICES = ['USD', 'EUR', 'GBP', 'AUD', 'INR', 'CNY', 'RUB', 'JPY', 'AED']
const SECTIONS = [
  { id: 'business', Icon: Building2,  tk: 'st.sec.business' },
  { id: 'quick',    Icon: Sparkles,   tk: 'st.sec.quick' },
  { id: 'billing',  Icon: Receipt,    tk: 'st.sec.billing' },
  { id: 'tourist',  Icon: Globe,      tk: 'st.sec.tourist' },
  { id: 'kitchen',  Icon: ChefHat,    tk: 'st.sec.kitchen' },
  { id: 'online',   Icon: ShoppingBag, tk: 'st.sec.online' },
  { id: 'security', Icon: ShieldCheck, tk: 'st.sec.security' },
  { id: 'plan',     Icon: Gem,        tk: 'st.sec.plan' },
  { id: 'about',    Icon: Info,       tk: 'st.sec.about' },
]
// Starting points — they only fill the form; nothing is saved until the owner presses Save.
const PRESETS = [
  { id: 'small',  Icon: Store,  vals: { order_accept_mode: 'auto',    inventory_mode: 'simple', kds_kitchen_touch: true, kds_bar_touch: true, kds_warn_min: 10, kds_urgent_min: 20, idle_logout_minutes: 15 }, cur: [] },
  { id: 'rb',     Icon: Wine,   vals: { order_accept_mode: 'cashier', inventory_mode: 'recipe', kds_kitchen_touch: true, kds_bar_touch: true, kds_warn_min: 10, kds_urgent_min: 20, idle_logout_minutes: 15 }, cur: [] },
  { id: 'hotel',  Icon: Hotel,  vals: { order_accept_mode: 'cashier', inventory_mode: 'issue',  kds_kitchen_touch: true, kds_bar_touch: true, kds_warn_min: 10, kds_urgent_min: 20, idle_logout_minutes: 10 }, cur: ['USD', 'EUR', 'GBP'] },
  { id: 'luxury', Icon: Crown,  vals: { order_accept_mode: 'cashier', inventory_mode: 'issue',  kds_kitchen_touch: true, kds_bar_touch: true, kds_warn_min: 8,  kds_urgent_min: 15, idle_logout_minutes: 5 },  cur: ['USD', 'EUR', 'GBP', 'AUD', 'INR'] },
]
const BLANK = {
  name: '', slug: '', address: '', phone: '', email: '', website: '',
  currency: 'LKR', service_charge: 10, service_charge_enabled: true, tax_rate: 8,
  corkage_fee: 0, corkage_type: 'bottle', receipt_width: 80, receipt_footer: '',
  vat_enabled: false, vat_number: '', prices_include_vat: false, inventory_mode: 'simple', pay_qr_url: '',
  order_accept_mode: 'auto', idle_logout_minutes: 15,
  kds_kitchen_touch: true, kds_bar_touch: true, kds_warn_min: 10, kds_urgent_min: 20,
  business_type: 'restaurant', display_currencies: [], extra_levies: [],
  online_enabled: false, online_pickup: true, online_delivery: true, online_card_ok: true,
  online_delivery_fee: 0, online_min_order: 0, online_prep_min: 30,
  online_bank_ok: false, online_qr_ok: false, online_bank_details: '', online_accept_sec: 60, google_review_url: '', online_review_enabled: true, software_feedback_enabled: true, online_require_location: true,
}
const fromTenant = tn => ({
  ...BLANK,
  name: tn.name || '', slug: tn.slug || '', address: tn.address || '', phone: tn.phone || '', email: tn.email || '', website: tn.website || '',
  currency: tn.currency || 'LKR', service_charge: tn.service_charge ?? 10, service_charge_enabled: tn.service_charge_enabled !== false, tax_rate: tn.tax_rate ?? 8,
  corkage_fee: tn.corkage_fee ?? 0, corkage_type: tn.corkage_type || 'bottle', receipt_width: tn.receipt_width || 80, receipt_footer: tn.receipt_footer || '',
  vat_enabled: !!tn.vat_enabled, vat_number: tn.vat_number || '', prices_include_vat: !!tn.prices_include_vat,
  inventory_mode: tn.inventory_mode || 'simple', pay_qr_url: tn.pay_qr_url || '',
  order_accept_mode: tn.order_accept_mode || 'auto', idle_logout_minutes: tn.idle_logout_minutes ?? 15,
  kds_kitchen_touch: tn.kds_kitchen_touch !== false, kds_bar_touch: tn.kds_bar_touch !== false,
  kds_warn_min: tn.kds_warn_min ?? 10, kds_urgent_min: tn.kds_urgent_min ?? 20,
  business_type: tn.business_type || 'restaurant',
  online_enabled: !!tn.online_enabled, online_pickup: tn.online_pickup !== false, online_delivery: tn.online_delivery !== false, online_card_ok: tn.online_card_ok !== false,
  online_delivery_fee: tn.online_delivery_fee ?? 0, online_min_order: tn.online_min_order ?? 0, online_prep_min: tn.online_prep_min ?? 30,
  online_bank_ok: !!tn.online_bank_ok, online_qr_ok: !!tn.online_qr_ok, online_bank_details: tn.online_bank_details || '', online_accept_sec: tn.online_accept_sec ?? 60, google_review_url: tn.google_review_url || '', online_review_enabled: tn.online_review_enabled !== false, software_feedback_enabled: tn.software_feedback_enabled !== false, online_require_location: tn.online_require_location !== false,
  display_currencies: Array.isArray(tn.display_currencies) ? tn.display_currencies.map(c => ({ code: c.code, rate: c.rate })) : [],
  extra_levies: Array.isArray(tn.extra_levies) ? tn.extra_levies.map(l => ({ name: l.name, rate: l.rate, compound: l.compound !== false })) : [],
})

function Field({ label, hint, children }) {
  return (
    <div className="mn-field">
      {label && <label>{label}</label>}
      {children}
      {hint && <div className="st-hint">{hint}</div>}
    </div>
  )
}
function Switch({ checked, onChange, disabled, label }) {
  return (
    <button type="button" className={`st-switch ${checked ? 'on' : ''}`} onClick={() => !disabled && onChange(!checked)} disabled={disabled} role="switch" aria-checked={checked}>
      <span className="st-knob" /><span className="st-switch-label">{label}</span>
    </button>
  )
}

export default function SettingsPage() {
  const { tenant, setTenant, staff } = useStore()
  const { t } = useI18n()
  const { L } = useTr()
  const [tab, setTab] = useState('business')
  const modOnline = enabledModules(tenant).has('online')
  const [form, setForm] = useState(BLANK)
  const [initial, setInitial] = useState(JSON.stringify(BLANK))
  const [uploading, setUploading] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (tenant) { const f = fromTenant(tenant); setForm(f); setInitial(JSON.stringify(f)) }
  }, [tenant])

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))
  const isOwner = staff?.role === 'owner' || staff?.role === 'manager'
  const dirty = JSON.stringify(form) !== initial

  function applyPreset(p) {
    setForm(f => {
      const have = new Set(f.display_currencies.map(c => c.code))
      const extra = p.cur.filter(c => !have.has(c)).map(c => ({ code: c, rate: '' }))
      return { ...f, ...p.vals, business_type: p.id, display_currencies: [...f.display_currencies, ...extra] }
    })
    toast.success(t('st.applied'))
  }

  async function save() {
    if (!form.name.trim()) { toast.error(t('st.nameReq')); return }
    const scv = Number(form.service_charge)
    if (form.service_charge_enabled && (!(scv >= 0) || scv > 100)) { toast.error(L('Service charge must be between 0 and 100 %', 'Service charge එක 0% ත් 100% ත් අතර විය යුතුයි', 'சேவைக் கட்டணம் 0%–100% இடையே இருக்க வேண்டும்')); return }
    if (form.corkage_type === 'percent' && Number(form.corkage_fee) > 100) { toast.error(L('Corkage % must be 100 or less', 'Corkage % එක 100 ට වැඩි විය නොහැක', 'Corkage % 100-ஐ மீறக்கூடாது')); return }
    setSaving(true)
    try {
      const cleanCur = form.display_currencies.filter(c => c.code).map(c => ({ code: String(c.code).toUpperCase(), rate: Number(c.rate) || 0 }))
      const cleanLev = form.extra_levies.filter(l => String(l.name).trim()).map(l => ({ name: String(l.name).trim(), rate: Number(l.rate) || 0, compound: l.compound !== false }))
      const payload = {
        ...form,
        service_charge: Math.min(100, Math.max(0, Number(form.service_charge) || 0)), service_charge_enabled: !!form.service_charge_enabled, corkage_type: form.corkage_type || 'bottle', tax_rate: Number(form.tax_rate),
        corkage_fee: Number(form.corkage_fee || 0), receipt_width: Number(form.receipt_width),
        kds_warn_min: Number(form.kds_warn_min) || 10, kds_urgent_min: Number(form.kds_urgent_min) || 20,
        online_delivery_fee: Number(form.online_delivery_fee) || 0, online_min_order: Number(form.online_min_order) || 0, online_prep_min: Number(form.online_prep_min) || 30,
        online_bank_ok: !!form.online_bank_ok, online_qr_ok: !!form.online_qr_ok, online_accept_sec: Math.min(600, Math.max(15, Number(form.online_accept_sec) || 60)),
        online_review_enabled: !!form.online_review_enabled, software_feedback_enabled: !!form.software_feedback_enabled, online_require_location: !!form.online_require_location,
        google_review_url: /^https?:\/\//i.test(String(form.google_review_url || '').trim()) ? String(form.google_review_url).trim() : null,
        display_currencies: cleanCur, extra_levies: cleanLev,
      }
      if (JSON.stringify(cleanCur) !== JSON.stringify(fromTenant(tenant).display_currencies.map(c => ({ code: c.code, rate: Number(c.rate) || 0 })))) payload.currencies_updated_at = new Date().toISOString()
      // columns that do not exist yet (SQL patch not run) are dropped one by one so the rest still saves
      const dropped = []
      let data = null, error = null
      for (let i = 0; i < 24; i++) {
        ;({ data, error } = await supabase.from('tenants').update(payload).eq('id', tenant.id).select().single())
        const m = error && (/'([a-z_0-9]+)' column/i.exec(error.message || '') || /column "?([a-z_0-9]+)"? of relation/i.exec(error.message || ''))
        if (m && m[1] in payload) { dropped.push(m[1]); delete payload[m[1]]; continue }
        break
      }
      if (error) throw error
      setTenant(data)
      if (dropped.length) toast(`${t('st.sqlNote')} ${dropped.join(', ')}`, { icon: 'ℹ️', duration: 8000 })
      else toast.success(t('st.saved'))
    } catch (e) { toast.error(e.message) }
    finally { setSaving(false) }
  }

  async function uploadLogo(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!file.type.startsWith('image/')) { toast.error('Please choose an image'); return }
    setUploading(true)
    try {
      // resize to max 480px so receipts stay light
      const bmp = await createImageBitmap(file)
      const scale = Math.min(1, 480 / Math.max(bmp.width, bmp.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(bmp.width * scale); canvas.height = Math.round(bmp.height * scale)
      const ctx = canvas.getContext('2d')
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height)
      const blob = await new Promise(r => canvas.toBlob(r, 'image/png'))
      const path = `${tenant.id}/logo-${Date.now()}.png`
      const { error: upErr } = await supabase.storage.from('logos').upload(path, blob, { contentType: 'image/png', upsert: true })
      if (upErr) throw upErr
      const { data: pub } = supabase.storage.from('logos').getPublicUrl(path)
      const { data, error } = await supabase.from('tenants').update({ logo_url: pub.publicUrl }).eq('id', tenant.id).select().single()
      if (error) throw error
      setTenant(data)
      toast.success('Logo updated!')
    } catch (err) { toast.error(err.message || 'Upload failed') }
    finally { setUploading(false) }
  }

  async function uploadPayQr(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!file.type.startsWith('image/')) { toast.error('Please choose an image'); return }
    try {
      const bmp = await createImageBitmap(file)
      const scale = Math.min(1, 700 / Math.max(bmp.width, bmp.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(bmp.width * scale); canvas.height = Math.round(bmp.height * scale)
      const ctx = canvas.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height)
      const blob = await new Promise(r => canvas.toBlob(r, 'image/png'))
      const path = `${tenant.id}/payqr-${Date.now()}.png`
      const { error: upErr } = await supabase.storage.from('logos').upload(path, blob, { contentType: 'image/png', upsert: true })
      if (upErr) throw upErr
      const { data: pub } = supabase.storage.from('logos').getPublicUrl(path)
      const { data, error } = await supabase.from('tenants').update({ pay_qr_url: pub.publicUrl }).eq('id', tenant.id).select().single()
      if (error) throw error
      setTenant(data); setForm(f => ({ ...f, pay_qr_url: pub.publicUrl })); toast.success('Payment QR saved')
    } catch (err) { toast.error(/pay_qr_url/.test(err.message || '') ? 'Run supabase/10_kot_vat_inventory_payments.sql first' : (err.message || 'Upload failed')) }
  }


  // live bill preview with the REAL billing engine
  const previewTenant = useMemo(() => ({
    service_charge: Number(form.service_charge) || 0, service_charge_enabled: form.service_charge_enabled, tax_rate: Number(form.tax_rate) || 0,
    vat_enabled: form.vat_enabled, prices_include_vat: form.prices_include_vat,
    extra_levies: form.extra_levies.map(l => ({ name: l.name || '…', rate: Number(l.rate) || 0, compound: l.compound !== false })),
    display_currencies: form.display_currencies.map(c => ({ code: c.code, rate: Number(c.rate) || 0 })),
  }), [form])
  const pv = calcTotals({ items: [{ price: 1000, quantity: 1 }], tenant: previewTenant })
  const pvFx = fxLines(pv.total, previewTenant)
  const money = v => 'Rs. ' + v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })

  const dis = !isOwner
  const addCurrency = code => { if (!form.display_currencies.some(c => c.code === code)) set('display_currencies', [...form.display_currencies, { code, rate: '' }]) }
  const setCur = (i, rate) => set('display_currencies', form.display_currencies.map((c, k) => k === i ? { ...c, rate } : c))
  const delCur = i => set('display_currencies', form.display_currencies.filter((_, k) => k !== i))
  const addLevy = (name = '') => set('extra_levies', [...form.extra_levies, { name, rate: '', compound: true }])
  const setLevy = (i, patch) => set('extra_levies', form.extra_levies.map((l, k) => k === i ? { ...l, ...patch } : l))
  const delLevy = i => set('extra_levies', form.extra_levies.filter((_, k) => k !== i))

  return (
    <div className="page-wrap">
      <div className="topbar"><div className="topbar-title">{t('st.title')}</div></div>

      <div className="st-layout">
        <nav className="st-nav">
          {SECTIONS.filter(s => s.id !== 'online' || modOnline).map(s => (
            <button key={s.id} className={`st-nav-item ${tab === s.id ? 'active' : ''}`} onClick={() => setTab(s.id)}>
              <s.Icon size={18} /> <span>{t(s.tk)}</span>
            </button>
          ))}
        </nav>

        <div className="st-content">
          {dis && tab !== 'plan' && tab !== 'about' && <div className="set-readonly-note">⚠️ {t('st.ownerOnly')}</div>}

          {tab === 'business' && (
            <div className="card st-card">
              <div className="card-head"><div className="card-title">{t('st.sec.business')}</div></div>
              <div className="card-body">
                <Field label={t('st.logo')}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    {tenant?.logo_url
                      ? <img src={tenant.logo_url} alt="logo" style={{ width: 64, height: 64, objectFit: 'contain', background: '#fff', borderRadius: 10 }} />
                      : <div style={{ width: 64, height: 64, borderRadius: 10, background: 'var(--s3)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--t3)', fontSize: 11 }}>{t('st.noLogo')}</div>}
                    {isOwner && <label className="btn" style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <Upload size={16} /> {uploading ? t('st.uploading') : t('st.upload')}
                      <input type="file" accept="image/*" onChange={uploadLogo} disabled={uploading} style={{ display: 'none' }} />
                    </label>}
                  </div>
                </Field>
                <Field label={t('st.name') + ' *'}><input className="mn-input" value={form.name} onChange={e => set('name', e.target.value)} disabled={dis} /></Field>
                <Field label={t('st.slug')}><input className="mn-input" value={form.slug} disabled /></Field>
                <Field label={t('st.address')}><textarea className="mn-input mn-textarea" rows={2} value={form.address} onChange={e => set('address', e.target.value)} disabled={dis} /></Field>
                <div className="mn-field-row">
                  <Field label={t('st.phone')}><input className="mn-input" value={form.phone} onChange={e => set('phone', e.target.value)} disabled={dis} /></Field>
                  <Field label={t('st.email')}><input className="mn-input" type="email" value={form.email} onChange={e => set('email', e.target.value)} disabled={dis} /></Field>
                </div>
                <Field label="Website"><input className="mn-input" placeholder="www.example.lk" value={form.website} onChange={e => set('website', e.target.value)} disabled={dis} /></Field>
              </div>
            </div>
          )}

          {tab === 'quick' && (
            <div className="card st-card">
              <div className="card-head"><div className="card-title">{t('st.quickTitle')}</div></div>
              <div className="card-body">
                <div className="st-hint" style={{ marginBottom: 14 }}>{t('st.quickSub')}</div>
                <div className="st-presets">
                  {PRESETS.map(p => (
                    <div key={p.id} className={`st-preset ${form.business_type === p.id ? 'on' : ''}`}>
                      <div className="stp-ico"><p.Icon size={22} /></div>
                      <div className="stp-name">{t('st.p.' + p.id)} {form.business_type === p.id && <span className="stp-cur">{t('st.current')}</span>}</div>
                      <div className="stp-desc">{t('st.p.' + p.id + '.d')}</div>
                      <button className="btn" disabled={dis} onClick={() => applyPreset(p)}><Check size={15} /> {t('st.apply')}</button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'billing' && (<>
            <div className="card st-card">
              <div className="card-head"><div className="card-title">{t('st.sec.billing')}</div></div>
              <div className="card-body">
                <div style={{ marginBottom: 12 }}>
                  <Switch checked={form.service_charge_enabled} onChange={v => set('service_charge_enabled', v)} disabled={dis}
                          label={L('Charge a service charge on bills', 'බිල් වලට service charge එකක් අය කරන්න', 'பில்களில் சேவைக் கட்டணம் வசூலிக்கவும்')} />
                </div>
                <div className="mn-field-row">
                  <Field label={t('st.currency')}>
                    <select className="mn-input" value={form.currency} onChange={e => set('currency', e.target.value)} disabled={dis}>{CURRENCIES.map(c => <option key={c} value={c}>{c}</option>)}</select>
                  </Field>
                  <Field label={t('st.sc')}>
                    <input className="mn-input" type="number" min="0" max="100" step="0.5" value={form.service_charge} onChange={e => set('service_charge', e.target.value)} disabled={dis || !form.service_charge_enabled} />
                    {Number(form.service_charge) > 100 && <div className="st-hint" style={{ color: 'var(--red)' }}>{L('Must be 0–100. Right now bills ignore this value.', '0–100 අතර විය යුතුයි. දැන් බිල් වල මේ අගය නොසලකා හරිනවා.', '0–100 இடையே இருக்க வேண்டும். தற்போது பில்கள் இந்த மதிப்பைப் புறக்கணிக்கின்றன.')}</div>}
                  </Field>
                </div>
                <Field label={t('st.vat')}>
                  <select className="mn-input" value={form.vat_enabled ? 'on' : 'off'} onChange={e => set('vat_enabled', e.target.value === 'on')} disabled={dis}>
                    <option value="off">{t('st.vatOff')}</option><option value="on">{t('st.vatOn')}</option>
                  </select>
                </Field>
                {form.vat_enabled && (<>
                  <div className="mn-field-row">
                    <Field label={t('st.vatRate')}><input className="mn-input" type="number" min="0" max="100" step="0.5" value={form.tax_rate} onChange={e => set('tax_rate', e.target.value)} disabled={dis} /></Field>
                    <Field label={t('st.vatNo')}><input className="mn-input" value={form.vat_number} onChange={e => set('vat_number', e.target.value)} disabled={dis} placeholder={t('st.vatNoPh')} /></Field>
                  </div>
                  <Field label={t('st.prices')}>
                    <select className="mn-input" value={form.prices_include_vat ? 'incl' : 'excl'} onChange={e => set('prices_include_vat', e.target.value === 'incl')} disabled={dis}>
                      <option value="excl">{t('st.exclVat')}</option><option value="incl">{t('st.inclVat')}</option>
                    </select>
                  </Field>
                </>)}

                <div className="st-sub">{t('st.levies')}</div>
                <div className="st-hint" style={{ marginBottom: 10 }}>{t('st.leviesSub')}</div>
                {form.extra_levies.length === 0 && <div className="st-empty">{t('st.noLevies')}</div>}
                {form.extra_levies.map((l, i) => (
                  <div key={i} className="st-levy">
                    <input className="mn-input" placeholder={t('st.levyName')} value={l.name} onChange={e => setLevy(i, { name: e.target.value })} disabled={dis} />
                    <input className="mn-input st-rate" type="number" min="0" step="0.1" placeholder={t('st.levyRate')} value={l.rate} onChange={e => setLevy(i, { rate: e.target.value })} disabled={dis} />
                    <Switch checked={l.compound !== false} onChange={v => setLevy(i, { compound: v })} disabled={dis} label={t('st.compound')} />
                    {!dis && <button className="st-del" onClick={() => delLevy(i)} aria-label={t('st.remove')}><Trash2 size={16} /></button>}
                  </div>
                ))}
                {form.extra_levies.some(l => l.compound !== false) && <div className="st-hint">{t('st.compound')}: {t('st.compoundHint')}</div>}
                {!dis && (
                  <div className="st-chips">
                    <button className="st-chip" onClick={() => addLevy('')}><Plus size={14} /> {t('st.addLevy')}</button>
                    <button className="st-chip" onClick={() => addLevy('TDL')}>+ TDL</button>
                    <button className="st-chip" onClick={() => addLevy('SSCL')}>+ SSCL</button>
                  </div>
                )}

                <div className="st-sub">{t('st.sec.billing')} · {t('st.footer')}</div>
                <div className="mn-field-row">
                  <Field label={t('st.corkage')} hint={form.corkage_type === 'percent' ? L('% of the bill, charged when at least 1 BYOB bottle is added', 'බිලේ %, BYOB බෝතලයක් එක් කළොත් අය කරයි', 'பில்லின் %, குறைந்தது 1 BYOB பாட்டில் சேர்த்தால் வசூலிக்கப்படும்') : form.corkage_type === 'flat' ? L('One fixed amount per bill when a BYOB bottle is added', 'BYOB බෝතලයක් එක් කළොත් බිලට එකවර ස්ථාවර මුදලක්', 'BYOB பாட்டில் சேர்த்தால் ஒரு பில்லுக்கு ஒரு நிலையான தொகை') : L('Amount per BYOB bottle', 'BYOB බෝතලයකට මුදල', 'ஒரு BYOB பாட்டிலுக்கான தொகை')}>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <input className="mn-input" type="number" min="0" step="1" value={form.corkage_fee} onChange={e => set('corkage_fee', e.target.value)} disabled={dis} />
                      <select className="mn-input" value={form.corkage_type} onChange={e => set('corkage_type', e.target.value)} disabled={dis}>
                        <option value="bottle">{L('Rs / bottle', 'Rs / බෝතලය', 'Rs / பாட்டில்')}</option>
                        <option value="flat">{L('Rs / bill', 'Rs / බිලට', 'Rs / பில்')}</option>
                        <option value="percent">% {L('of bill', 'බිලේ', 'பில்லின்')}</option>
                      </select>
                    </div>
                  </Field>
                  <Field label={t('st.paper')}>
                    <select className="mn-input" value={form.receipt_width} onChange={e => set('receipt_width', e.target.value)} disabled={dis}><option value={58}>58 mm</option><option value={80}>80 mm</option></select>
                  </Field>
                </div>
                <Field label={t('st.footer')}><input className="mn-input" placeholder={t('st.footerPh')} value={form.receipt_footer} onChange={e => set('receipt_footer', e.target.value)} disabled={dis} /></Field>
                <Field label={'📱 ' + t('st.payQr')} hint={t('st.payQrSub')}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    {form.pay_qr_url && <img src={form.pay_qr_url} alt="" style={{ width: 84, height: 84, objectFit: 'contain', background: '#fff', borderRadius: 8 }} />}
                    {isOwner && <label className="btn" style={{ cursor: 'pointer' }}>📷 {form.pay_qr_url ? t('st.change') : t('st.uploadQr')}<input type="file" accept="image/*" style={{ display: 'none' }} onChange={uploadPayQr} /></label>}
                  </div>
                </Field>
              </div>
            </div>

            <div className="card st-card">
              <div className="card-head"><div className="card-title">{t('st.preview')}</div></div>
              <div className="card-body">
                <div className="set-preview" style={{ margin: 0 }}>
                  <div className="set-preview-row"><span>{t('st.pvSub')}</span><span>{money(pv.subtotal)}</span></div>
                  {pv.sc > 0 && <div className="set-preview-row"><span>{t('st.pvService')} ({pv.scRate}%)</span><span>{money(pv.sc)}</span></div>}
                  {pv.levies.map((l, i) => <div key={i} className="set-preview-row"><span>{l.name} ({l.rate}%)</span><span>{money(l.amount)}</span></div>)}
                  {form.vat_enabled && <div className="set-preview-row"><span>{t('st.pvVat')} ({pv.taxRate}%){pv.incl ? ' incl.' : ''}</span><span>{money(pv.tax)}</span></div>}
                  <div className="set-preview-row total"><span>{t('st.pvTotal')}</span><span>{money(pv.total)}</span></div>
                  {pvFx.map(f => <div key={f.code} className="set-preview-row"><span>≈ {f.code}</span><span>{f.amount.toFixed(2)}</span></div>)}
                </div>
              </div>
            </div>
          </>)}

          {tab === 'tourist' && (
            <div className="card st-card">
              <div className="card-head"><div className="card-title">{t('st.touristTitle')}</div></div>
              <div className="card-body">
                <div className="st-hint" style={{ marginBottom: 12 }}>{t('st.touristSub')}</div>
                {form.display_currencies.length === 0 && <div className="st-empty">{t('st.noCur')}</div>}
                {form.display_currencies.map((c, i) => (
                  <div key={c.code} className="st-cur">
                    <div className="st-cur-code">{c.code}</div>
                    <div className="st-cur-eq">1 {c.code} =</div>
                    <input className="mn-input st-rate" type="number" min="0" step="0.01" placeholder={t('st.rate')} value={c.rate} onChange={e => setCur(i, e.target.value)} disabled={dis} />
                    <div className="st-cur-eq">Rs.</div>
                    {!dis && <button className="st-del" onClick={() => delCur(i)} aria-label={t('st.remove')}><Trash2 size={16} /></button>}
                  </div>
                ))}
                {form.display_currencies.some(c => !(Number(c.rate) > 0)) && <div className="st-hint warn">{t('st.rateMissing')}</div>}
                {!dis && (
                  <div className="st-chips">
                    {FX_CHOICES.filter(c => !form.display_currencies.some(x => x.code === c)).map(c => (
                      <button key={c} className="st-chip" onClick={() => addCurrency(c)}><Plus size={14} /> {c}</button>
                    ))}
                  </div>
                )}
                {tenant?.currencies_updated_at && <div className="st-hint" style={{ marginTop: 12 }}>{t('st.rateUpdated')}: {new Date(tenant.currencies_updated_at).toLocaleString()}</div>}
              </div>
            </div>
          )}

          {tab === 'kitchen' && (<>
            <div className="card st-card">
              <div className="card-head"><div className="card-title">{t('st.accept')}</div></div>
              <div className="card-body">
                <select className="mn-input" value={form.order_accept_mode} onChange={e => set('order_accept_mode', e.target.value)} disabled={dis}>
                  <option value="auto">{t('st.acceptAuto')}</option><option value="cashier">{t('st.acceptCashier')}</option>
                </select>
                <div className="st-hint" style={{ marginTop: 8 }}>{t('st.acceptHint')}</div>
              </div>
            </div>
            <div className="card st-card">
              <div className="card-head"><div className="card-title">{t('st.screens')}</div></div>
              <div className="card-body">
                <Switch checked={form.kds_kitchen_touch} onChange={v => set('kds_kitchen_touch', v)} disabled={dis} label={t('st.kTouch')} />
                <Switch checked={form.kds_bar_touch} onChange={v => set('kds_bar_touch', v)} disabled={dis} label={t('st.bTouch')} />
                <div className="st-hint" style={{ margin: '10px 0 14px' }}>{t('st.touchHint')}</div>
                <div className="mn-field-row">
                  <Field label={t('st.warn')}><input className="mn-input" type="number" min="1" max="120" value={form.kds_warn_min} onChange={e => set('kds_warn_min', e.target.value)} disabled={dis} /></Field>
                  <Field label={t('st.urgent')}><input className="mn-input" type="number" min="1" max="240" value={form.kds_urgent_min} onChange={e => set('kds_urgent_min', e.target.value)} disabled={dis} /></Field>
                </div>
              </div>
            </div>
            <div className="card st-card">
              <div className="card-head"><div className="card-title">📦 {t('st.inv')}</div></div>
              <div className="card-body">
                <select className="mn-input" value={form.inventory_mode} onChange={e => set('inventory_mode', e.target.value)} disabled={dis}>
                  {INV_MODES.map(m => <option key={m.k} value={m.k}>{m.label}</option>)}
                </select>
              </div>
            </div>
          </>)}

          {tab === 'online' && modOnline && (
            <div className="card st-card">
              <div className="card-head"><div className="card-title">🛍️ {L('Online ordering', 'ඔන්ලයින් ඇණවුම්', 'ஆன்லைன் ஆர்டர்')}</div></div>
              <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <Switch checked={form.online_enabled} onChange={v => set('online_enabled', v)} disabled={dis}
                        label={L('Accept online orders', 'ඔන්ලයින් ඇණවුම් භාර ගන්න', 'ஆன்லைன் ஆர்டர்களை ஏற்கவும்')} />
                <Switch checked={form.online_pickup} onChange={v => set('online_pickup', v)} disabled={dis}
                        label={L('Pickup', 'Pickup (රැගෙන යාම)', 'பிக்கப்')} />
                <Switch checked={form.online_delivery} onChange={v => set('online_delivery', v)} disabled={dis}
                        label={L('Delivery', 'Delivery (ගෙදරටම)', 'டெலிவரி')} />
                <Switch checked={form.online_card_ok} onChange={v => set('online_card_ok', v)} disabled={dis}
                        label={L('Card machine at pickup / delivery', 'Pickup / Delivery වලදී card machine එකෙන් ගෙවීම', 'பிக்கப் / டெலிவரியில் கார்டு இயந்திரம்')} />
                <Switch checked={form.online_bank_ok} onChange={v => set('online_bank_ok', v)} disabled={dis}
                        label={L('Bank transfer', 'Bank transfer (බැංකු මාරු කිරීම)', 'வங்கி பரிமாற்றம்')} />
                {form.online_bank_ok && (
                  <Field label={L('Bank details shown to customers', 'ගනුදෙනුකරුවන්ට පෙන්වන bank විස්තර', 'வாடிக்கையாளர்களுக்குக் காட்டப்படும் வங்கி விவரங்கள்')}
                         hint={L('Bank, branch, account name and number.', 'Bank, branch, ගිණුම් නම සහ අංකය.', 'வங்கி, கிளை, கணக்கு பெயர் மற்றும் எண்.')}>
                    <textarea className="mn-input" rows={4} value={form.online_bank_details} onChange={e => set('online_bank_details', e.target.value)} disabled={dis} />
                  </Field>
                )}
                <Switch checked={form.online_qr_ok} onChange={v => set('online_qr_ok', v)} disabled={dis}
                        label={L('QR pay (uses the Payment QR image from the Payments tab)', 'QR pay (Payments tab එකේ Payment QR image එක භාවිතා කරයි)', 'QR கட்டணம் (Payments tab-இல் உள்ள QR படம்)')} />
                {form.online_qr_ok && !form.pay_qr_url && <div className="st-hint">⚠ {L('Upload your Payment QR image first, otherwise QR pay will not show.', 'මුලින් Payment QR image එක upload කරන්න, නැත්නම් QR pay පෙනෙන්නේ නෑ.', 'முதலில் Payment QR படத்தை பதிவேற்றவும்; இல்லையெனில் QR கட்டணம் தெரியாது.')}</div>}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12 }}>
                  <Field label={L('Accept target (seconds)', 'Accept කළ යුතු කාලය (තත්පර)', 'ஏற்க வேண்டிய நேரம் (வினாடி)')} hint={L('Alarm turns red LATE after this.', 'මෙයට පසු alarm එක රතු LATE වේ.', 'இதன் பின் அலாரம் சிவப்பு LATE ஆகும்.')}>
                    <input className="mn-input" type="number" min="15" max="600" value={form.online_accept_sec} onChange={e => set('online_accept_sec', e.target.value)} disabled={dis} />
                  </Field>
                  <Field label={L('Delivery fee', 'Delivery ගාස්තුව', 'டெலிவரி கட்டணம்')}>
                    <input className="mn-input" type="number" min="0" value={form.online_delivery_fee} onChange={e => set('online_delivery_fee', e.target.value)} disabled={dis} />
                  </Field>
                  <Field label={L('Minimum order', 'අවම ඇණවුම', 'குறைந்தபட்ச ஆர்டர்')}>
                    <input className="mn-input" type="number" min="0" value={form.online_min_order} onChange={e => set('online_min_order', e.target.value)} disabled={dis} />
                  </Field>
                  <Field label={L('Preparation time (min)', 'සූදානම් කාලය (මිනි.)', 'தயாரிப்பு நேரம் (நிமி.)')}>
                    <input className="mn-input" type="number" min="5" value={form.online_prep_min} onChange={e => set('online_prep_min', e.target.value)} disabled={dis} />
                  </Field>
                </div>
                <Switch checked={form.online_require_location} onChange={v => set('online_require_location', v)} disabled={dis}
                        label={L('Customer must share GPS location for delivery', 'Delivery එකට customer GPS location එක දිය යුතුයි', 'டெலிவரிக்கு வாடிக்கையாளர் GPS இருப்பிடம் தர வேண்டும்')} />
                <Switch checked={form.software_feedback_enabled} onChange={v => set('software_feedback_enabled', v)} disabled={dis}
                        label={L('Show “Rate this ordering system (powered by SmartBiz)” after the review', 'Review එකට පස්සේ “මේ ordering system එක ඇගයීම (powered by SmartBiz)” පෙන්වන්න', 'மதிப்புரைக்குப் பின் “இந்த ஆர்டர் முறையை மதிப்பிடுங்கள் (powered by SmartBiz)” காட்டு')} />
                <Switch checked={form.online_review_enabled} onChange={v => set('online_review_enabled', v)} disabled={dis}
                        label={L('Ask customers for a review after delivery', 'Delivery එකෙන් පස්සේ customer ගෙන් review එකක් ඉල්ලන්න', 'டெலிவரிக்குப் பின் மதிப்புரை கேட்கவும்')} />
                {form.online_review_enabled && <Field label={L('Google review link (optional)', 'Google review link එක (අත්‍යවශ්‍ය නොවේ)', 'Google மதிப்புரை இணைப்பு (விருப்பம்)')}
                       hint={L('Customers see a "Leave a Google review" button after their order arrives. Google Maps → your business → "Get more reviews" → copy the link.', 'Order එක ලැබුණාම customer ට "Google review එකක් දාන්න" button එක පෙන්වනවා. Google Maps → ඔබේ business → "Get more reviews" → link එක copy කරන්න.', 'ஆர்டர் வந்ததும் "Google மதிப்புரை இடுங்கள்" பொத்தான் தெரியும். Google Maps → உங்கள் வணிகம் → "Get more reviews" → இணைப்பை நகலெடுக்கவும்.')}>
                  <input className="mn-input" placeholder="https://g.page/r/..." value={form.google_review_url} onChange={e => set('google_review_url', e.target.value)} disabled={dis} />
                </Field>}
                <Field label={L('Your online ordering link', 'ඔබේ ඔන්ලයින් ඇණවුම් link එක', 'உங்கள் ஆன்லைன் ஆர்டர் இணைப்பு')}
                       hint={L('Put this link on Facebook, WhatsApp and Google. Customers need no account. Save the settings first.', 'මෙම link එක Facebook, WhatsApp සහ Google වල දාන්න. ගනුදෙනුකරුවන්ට ගිණුමක් අවශ්‍ය නෑ. මුලින් settings සුරකින්න.', 'இந்த இணைப்பை Facebook, WhatsApp, Google-இல் வையுங்கள். வாடிக்கையாளர்களுக்குக் கணக்கு தேவையில்லை. முதலில் அமைப்புகளைச் சேமிக்கவும்.')}>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <input className="mn-input" readOnly style={{ flex: 1, minWidth: 200 }} value={`${window.location.origin}/order/${form.slug}`} />
                    <button type="button" className="btn btn-ghost" onClick={() => { navigator.clipboard?.writeText(`${window.location.origin}/order/${form.slug}`); toast.success(L('Link copied', 'Link එක copy කළා', 'இணைப்பு நகலெடுக்கப்பட்டது')) }}><Copy size={16} /> {L('Copy', 'Copy', 'நகல்')}</button>
                    <a className="btn btn-ghost" href={`/order/${form.slug}`} target="_blank" rel="noreferrer"><ExternalLink size={16} /> {L('Open', 'විවෘත කරන්න', 'திற')}</a>
                    <PosterButton name={form.name} logo={tenant?.logo_url} slug={form.slug} />
                  </div>
                </Field>
                <div className="st-hint">💳 {L('Customers can pay cash, card machine at the door, bank transfer or QR pay (you check the payment before accepting). Automatic online card payment (PayHere etc.) needs a payment gateway account — later. Online orders always wait for your Accept (own alarm tone).', 'ගනුදෙනුකරුවන්ට cash, දොරකඩදී card machine, bank transfer හෝ QR pay කළ හැක (Accept කරන්න කලින් ගෙවීම ඔබ පරීක්ෂා කරන්න). ස්වයංක්‍රීය ඔන්ලයින් card ගෙවීමට (PayHere ආදිය) payment gateway ගිණුමක් ඕන — පසුව. ඔන්ලයින් ඇණවුම් සැමවිටම ඔබේ Accept එක බලා සිටී (වෙනම alarm tone එකක්).', 'வாடிக்கையாளர்கள் பணம், வாசலில் கார்டு, வங்கி பரிமாற்றம் அல்லது QR மூலம் செலுத்தலாம் (ஏற்கும் முன் நீங்கள் சரிபார்க்கவும்). தானியங்கி ஆன்லைன் கார்டு கட்டணத்துக்கு payment gateway கணக்கு தேவை — பின்னர். ஆன்லைன் ஆர்டர்கள் எப்போதும் உங்கள் Accept-க்காகக் காத்திருக்கும் (தனி அலாரம்).')}</div>
              </div>
            </div>
          )}

          {tab === 'security' && (
            <div className="card st-card">
              <div className="card-head"><div className="card-title">🔒 {t('st.idle')}</div></div>
              <div className="card-body">
                <select className="mn-input" value={form.idle_logout_minutes} onChange={e => set('idle_logout_minutes', Number(e.target.value))} disabled={dis}>
                  {[5, 10, 15, 30].map(m => <option key={m} value={m}>{m} {t('st.min')}</option>)}
                  <option value={60}>{t('st.hour')}</option><option value={0}>{t('st.never')}</option>
                </select>
                <div className="st-hint" style={{ marginTop: 8 }}>{t('st.idleHint')}</div>
              </div>
            </div>
          )}

          {tab === 'security' && isOwner && <BackupCard />}

          {tab === 'plan' && (
            <div className="card st-card">
              <div className="card-head"><div className="card-title">{t('st.subPlan')}</div></div>
              <div className="card-body">
                <div className="set-plan-current">
                  <div><div className="set-plan-label">{t('st.curPlan')}</div><div className="set-plan-name">{(tenant?.plan || 'free').toUpperCase()}</div></div>
                  <span className="inv-status-pill green">{t('st.active')}</span>
                </div>
                <div className="set-plan-grid">
                  {[
                    { id: 'free', name: 'Free', price: 'Rs. 0', features: ['1 location', 'Up to 5 staff', 'Basic reports'] },
                    { id: 'pro', name: 'Pro', price: 'Rs. 4,990/mo', features: ['Unlimited staff', 'Advanced reports', 'Priority support', 'Loyalty & CRM'] },
                    { id: 'enterprise', name: 'Enterprise', price: 'Custom', features: ['Multi-branch', 'API access', 'Dedicated support'] },
                  ].map(p => (
                    <div key={p.id} className={`set-plan-card ${tenant?.plan === p.id ? 'active' : ''}`}>
                      <div className="set-plan-card-name">{p.name}</div>
                      <div className="set-plan-card-price">{p.price}</div>
                      <ul className="set-plan-features">{p.features.map(f => <li key={f}>✓ {f}</li>)}</ul>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'about' && (
            <div className="card st-card">
              <div className="card-head"><div className="card-title">SmartBiz</div></div>
              <div className="card-body">
                <AboutSection />
                <hr style={{ margin: '16px 0', opacity: .2 }} />
                <div className="sf-detail">Tenant ID: {tenant?.id}</div>
                <div className="sf-detail">Plan: {tenant?.plan}</div>
                <div className="sf-detail">{staff?.name} ({staff?.role})</div>
              </div>
            </div>
          )}
        </div>
      </div>

      {isOwner && dirty && (
        <div className="st-savebar">
          <span>{t('st.unsaved')}</span>
          <div>
            <button className="btn" onClick={() => setForm(JSON.parse(initial))} disabled={saving}>{t('st.discard')}</button>
            <button className="btn btn-primary" onClick={save} disabled={saving}>{saving ? t('st.saving') : t('st.save')}</button>
          </div>
        </div>
      )}
    </div>
  )
}
