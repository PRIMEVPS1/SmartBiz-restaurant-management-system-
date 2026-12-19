// src/components/NewOrderAlarm.jsx — rings an alarm when a NEW order arrives (waiter, QR menu …).
// Used for "Auto-accept" restaurants. With "Cashier accepts first" the Incoming-orders panel already rings, so this stays silent there.
import { useEffect, useRef } from 'react'
import toast from 'react-hot-toast'
import { supabase } from '../lib/supabase'
import { useStore } from '../store/useStore'
import { ringNewOrder, unlockAlarm } from '../lib/alarm'

export default function NewOrderAlarm() {
  const { tenant, staff } = useStore()
  const enabled = !!tenant?.id && tenant?.order_accept_mode !== 'cashier' && ['owner', 'manager', 'cashier'].includes(staff?.role)
  const seen = useRef(null)          // null = first load (silent)

  useEffect(() => {
    if (!enabled) return
    seen.current = null
    let stop = false
    async function check() {
      if (!navigator.onLine || stop) return
      const d0 = new Date(); d0.setHours(0, 0, 0, 0)
      const q = cols => supabase.from('orders').select(cols)
        .eq('tenant_id', tenant.id).gte('created_at', d0.toISOString()).neq('status', 'cancelled')
        .order('created_at', { ascending: false }).limit(100)
      let { data, error } = await q('id, order_number, waiter_id, status, source, restaurant_tables(number)')
      if (error) ({ data, error } = await q('id, order_number, waiter_id, status, restaurant_tables(number)'))   // SQL patch 15 not run yet
      if (error || stop) return
      const list = (data || []).filter(o => o.source !== 'online')   // online orders ring on the Incoming-orders panel (own tone)
      if (seen.current) {
        const fresh = list.filter(o => !seen.current.has(o.id) && o.waiter_id !== staff?.id)   // own orders don't ring
        if (fresh.length) {
          const ok = ringNewOrder(3)
          const names = fresh.map(o => o.restaurant_tables?.number ? `Table ${o.restaurant_tables.number}` : o.order_number).join(', ')
          toast(`🔔 New order: ${names}${ok ? '' : '  (tap the screen once to turn the alarm sound on)'}`, { duration: 9000 })
        }
      }
      seen.current = new Set(list.map(o => o.id))
    }
    check()
    const ch = supabase.channel('neworder-' + tenant.id)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'orders', filter: `tenant_id=eq.${tenant.id}` }, () => setTimeout(check, 1500))
      .subscribe()
    const iv = setInterval(check, 10000)
    window.addEventListener('pointerdown', unlockAlarm, { once: true })
    return () => { stop = true; supabase.removeChannel(ch); clearInterval(iv) }
  }, [enabled, tenant?.id, staff?.id])

  return null
}
