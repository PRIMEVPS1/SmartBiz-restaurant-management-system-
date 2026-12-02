// src/lib/inventoryEngine.js — inventory modes + automatic stock deduction
import { supabase } from './supabase'

export const INV_MODES = [
  { k: 'off',    label: 'Off — no stock tracking' },
  { k: 'simple', label: 'Simple — match dish name to stock item' },
  { k: 'recipe', label: 'Recipe — deduct ingredients from store' },
  { k: 'issue',  label: 'Issue — store → kitchen, sales deduct kitchen stock' },
]

// Deduct ingredients for newly sold items (modes: recipe | issue).
// Returns a list of low-stock messages.
export async function consumeByRecipe({ tenant, staff, orderItems = [] }) {
  const mode = tenant?.inventory_mode || 'simple'
  if (mode !== 'recipe' && mode !== 'issue') return []
  const menuIds = [...new Set(orderItems.map(i => i.menu_item_id).filter(Boolean))]
  if (!menuIds.length) return []

  const { data: lines, error } = await supabase.from('recipe_lines')
    .select('menu_item_id, inventory_item_id, quantity').in('menu_item_id', menuIds)
  if (error) throw error
  if (!lines?.length) return []

  // total need per inventory item
  const need = {}
  for (const it of orderItems) {
    if (it.status === 'cancelled') continue
    for (const l of lines.filter(x => x.menu_item_id === it.menu_item_id)) {
      need[l.inventory_item_id] = (need[l.inventory_item_id] || 0) + Number(l.quantity) * Number(it.quantity || 1)
    }
  }
  const ids = Object.keys(need)
  if (!ids.length) return []
  const { data: stock, error: e2 } = await supabase.from('inventory_items')
    .select('id, name, quantity, kitchen_quantity, min_quantity').in('id', ids)
  if (e2) throw e2

  const low = []
  for (const s of stock || []) {
    const used = need[s.id]
    const field = mode === 'issue' ? 'kitchen_quantity' : 'quantity'
    const left = Math.max(0, Number(s[field] || 0) - used)
    const { error: e3 } = await supabase.from('inventory_items').update({ [field]: left }).eq('id', s.id)
    if (e3) throw e3
    await supabase.from('inventory_log').insert({
      tenant_id: tenant.id, item_id: s.id, type: 'sale', quantity: used,
      reason: 'Auto deduct (' + mode + ')', staff_id: staff?.id || null,
    })
    if (left <= Number(s.min_quantity || 0)) low.push(`${s.name} (${left})`)
  }
  return low
}
