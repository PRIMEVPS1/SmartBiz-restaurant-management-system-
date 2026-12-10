// src/lib/orderFlow.js — move a whole order through the kitchen stages from the cashier side.
// Used when the Kitchen / Bar screen is view-only (no touch). It updates the ITEMS too, so every KDS screen follows.
import { supabase } from './supabase'

const FROM = {
  preparing: ['pending', 'confirmed'],
  ready:     ['pending', 'confirmed', 'preparing'],
  served:    ['pending', 'confirmed', 'preparing', 'ready'],
}

export async function setOrderStage(orderId, stage) {
  const { data: items, error } = await supabase.from('order_items').select('id, status, accepted_at').eq('order_id', orderId)
  if (error) throw error
  const ids = (items || [])
    .filter(i => i.status !== 'cancelled' && i.accepted_at !== null && (FROM[stage] || []).includes(i.status))
    .map(i => i.id)
  if (ids.length) {
    const { error: e2 } = await supabase.from('order_items').update({ status: stage }).in('id', ids)
    if (e2) throw e2
  }
  const { error: e3 } = await supabase.from('orders').update({ status: stage, updated_at: new Date().toISOString() }).eq('id', orderId)
  if (e3) throw e3
}
