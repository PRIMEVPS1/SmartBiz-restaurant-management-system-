// src/pages/InventoryExtras.jsx — Recipes tab + Issue-to-Kitchen tab (used by InventoryPage)
import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import toast from 'react-hot-toast'

const fmt = v => Number(v || 0).toLocaleString(undefined, { maximumFractionDigits: 3 })
const money = v => 'Rs. ' + Number(v || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })

/* ───────────── 🍳 Recipes ───────────── */
export function RecipesTab({ tenant, items }) {
  const [menu, setMenu]       = useState([])
  const [lines, setLines]     = useState([])        // all recipe_lines of this tenant
  const [sel, setSel]         = useState('')
  const [invId, setInvId]     = useState('')
  const [qty, setQty]         = useState('')
  const [busy, setBusy]       = useState(false)

  useEffect(() => { if (tenant?.id) load() }, [tenant?.id])

  async function load() {
    const [m, l] = await Promise.all([
      supabase.from('menu_items').select('id, name, price').eq('tenant_id', tenant.id).order('name'),
      supabase.from('recipe_lines').select('*').eq('tenant_id', tenant.id),
    ])
    if (m.error) return toast.error(m.error.message)
    if (l.error) return toast.error('Run RUN_ME_ALL_PATCHES.sql first: ' + l.error.message)
    setMenu(m.data || []); setLines(l.data || [])
  }

  const dish   = menu.find(m => m.id === sel)
  const mine   = lines.filter(l => l.menu_item_id === sel)
  const invOf  = id => items.find(i => i.id === id)
  const cost   = mine.reduce((s, l) => s + Number(l.quantity) * Number(invOf(l.inventory_item_id)?.cost_per_unit || 0), 0)
  const pct    = dish && Number(dish.price) > 0 ? (cost / Number(dish.price)) * 100 : 0

  async function add() {
    if (!sel) return toast.error('Choose a dish first')
    if (!invId) return toast.error('Choose an ingredient')
    const q = Number(qty)
    if (!q || q <= 0) return toast.error('Enter the quantity per portion')
    if (mine.some(l => l.inventory_item_id === invId)) return toast.error('Ingredient already added')
    setBusy(true)
    const { error } = await supabase.from('recipe_lines').insert({ tenant_id: tenant.id, menu_item_id: sel, inventory_item_id: invId, quantity: q })
    setBusy(false)
    if (error) return toast.error(error.message)
    setInvId(''); setQty(''); load()
  }
  async function remove(id) {
    const { error } = await supabase.from('recipe_lines').delete().eq('id', id)
    if (error) return toast.error(error.message)
    setLines(ls => ls.filter(l => l.id !== id))
  }

  return (
    <div className="inv-body">
      <div className="ix-card">
        <label className="ix-label">Dish</label>
        <select className="mn-select ix-full" value={sel} onChange={e => setSel(e.target.value)}>
          <option value="">— choose a dish —</option>
          {menu.map(m => <option key={m.id} value={m.id}>{m.name} · {money(m.price)} {lines.some(l => l.menu_item_id === m.id) ? '✓' : ''}</option>)}
        </select>
      </div>

      {sel && (
        <div className="ix-card">
          <div className="ix-title">Ingredients for 1 portion of <b>{dish?.name}</b></div>
          {mine.length === 0 && <div className="ix-empty">No ingredients yet</div>}
          {mine.map(l => {
            const inv = invOf(l.inventory_item_id)
            return (
              <div className="ix-row" key={l.id}>
                <div className="ix-main">{inv?.name || '(deleted item)'}</div>
                <div className="ix-sub">{fmt(l.quantity)} {inv?.unit} · {money(Number(l.quantity) * Number(inv?.cost_per_unit || 0))}</div>
                <button className="ix-x" onClick={() => remove(l.id)} aria-label="Remove">✕</button>
              </div>
            )
          })}

          <div className="ix-add">
            <select className="mn-select" value={invId} onChange={e => setInvId(e.target.value)}>
              <option value="">Ingredient…</option>
              {items.map(i => <option key={i.id} value={i.id}>{i.name} ({i.unit})</option>)}
            </select>
            <input className="mn-input ix-qty" type="number" min="0" step="any" placeholder="Qty" value={qty} onChange={e => setQty(e.target.value)} />
            <button className="btn btn-primary" disabled={busy} onClick={add}>＋ Add</button>
          </div>

          <div className="ix-total">
            <div><span>Cost / portion</span><b>{money(cost)}</b></div>
            <div><span>Selling price</span><b>{money(dish?.price)}</b></div>
            <div><span>Food cost</span><b className={pct > 40 ? 'ix-bad' : 'ix-good'}>{pct.toFixed(1)}%</b></div>
          </div>
        </div>
      )}
    </div>
  )
}

/* ───────────── 🚚 Issue to Kitchen ───────────── */
const ACTIONS = {
  issue:  { label: '➡️ Issue to kitchen', hint: 'Store → Kitchen' },
  return: { label: '↩️ Return to store',   hint: 'Kitchen → Store' },
  waste:  { label: '🗑 Waste / spoiled',   hint: 'Removed from kitchen' },
  count:  { label: '🔢 Kitchen count',     hint: 'Set the real kitchen quantity' },
}

export function IssueTab({ tenant, staff, items, reload }) {
  const [modal, setModal]   = useState(null)   // { item }
  const [kind, setKind]     = useState('issue')
  const [qty, setQty]       = useState('')
  const [note, setNote]     = useState('')
  const [saving, setSaving] = useState(false)

  async function save() {
    const q = Number(qty)
    if (kind !== 'count' && (!q || q <= 0)) return toast.error('Enter a quantity')
    if (kind === 'count' && (qty === '' || q < 0)) return toast.error('Enter the counted quantity')
    const it = modal.item
    const store = Number(it.quantity || 0), kit = Number(it.kitchen_quantity || 0)
    let newStore = store, newKit = kit
    if (kind === 'issue')  { if (q > store) return toast.error('Not enough in store'); newStore = store - q; newKit = kit + q }
    if (kind === 'return') { if (q > kit)   return toast.error('Not enough in kitchen'); newStore = store + q; newKit = kit - q }
    if (kind === 'waste')  { if (q > kit)   return toast.error('Not enough in kitchen'); newKit = kit - q }
    if (kind === 'count')  { newKit = q }
    setSaving(true)
    try {
      const { error: e1 } = await supabase.from('inventory_items').update({ quantity: newStore, kitchen_quantity: newKit }).eq('id', it.id)
      if (e1) throw e1
      const { error: e2 } = await supabase.from('inventory_log').insert({
        tenant_id: tenant.id, item_id: it.id,
        type: kind === 'count' ? 'adjustment' : kind,
        quantity: kind === 'count' ? Math.abs(newKit - kit) : q,
        reason: (note || ACTIONS[kind].hint) + (kind === 'count' ? ' (kitchen count)' : ''),
        staff_id: staff?.id || null,
      })
      if (e2) throw e2
      toast.success('Saved')
      setModal(null); setQty(''); setNote(''); reload()
    } catch (e) { toast.error(e.message) } finally { setSaving(false) }
  }

  return (
    <div className="inv-body">
      <div className="ix-hint">Store stock is deducted when you <b>issue</b> to the kitchen. Sales then deduct from <b>kitchen</b> stock.</div>
      {items.length === 0 && <div className="ix-empty">No stock items yet</div>}
      <div className="ix-list">
        {items.map(i => (
          <div className="ix-row ix-row-big" key={i.id}>
            <div className="ix-main">{i.name}</div>
            <div className="ix-split">
              <span>🏬 Store <b>{fmt(i.quantity)}</b> {i.unit}</span>
              <span>👨‍🍳 Kitchen <b>{fmt(i.kitchen_quantity)}</b> {i.unit}</span>
            </div>
            <button className="btn" onClick={() => { setKind('issue'); setQty(''); setNote(''); setModal({ item: i }) }}>Move</button>
          </div>
        ))}
      </div>

      {modal && (
        <div className="mn-overlay" onClick={() => setModal(null)}>
          <div className="mn-modal mn-modal-sm" onClick={e => e.stopPropagation()}>
            <div className="mn-modal-head">
              <div className="mn-modal-title">{modal.item.name}</div>
              <button className="mn-modal-close" onClick={() => setModal(null)}>✕</button>
            </div>
            <div className="mn-modal-body">
              <div className="ix-pills">
                {Object.entries(ACTIONS).map(([k, a]) => (
                  <button key={k} className={`pill ${kind === k ? 'active' : ''}`} onClick={() => setKind(k)}>{a.label}</button>
                ))}
              </div>
              <div className="mn-field">
                <label>{kind === 'count' ? 'Counted quantity' : 'Quantity'} ({modal.item.unit})</label>
                <input className="mn-input" type="number" min="0" step="any" value={qty} onChange={e => setQty(e.target.value)} autoFocus />
              </div>
              <div className="mn-field">
                <label>Note (optional)</label>
                <input className="mn-input" value={note} onChange={e => setNote(e.target.value)} />
              </div>
            </div>
            <div className="mn-modal-foot">
              <button className="btn" onClick={() => setModal(null)}>Cancel</button>
              <button className="btn btn-primary" disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
