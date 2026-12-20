// src/components/DeliveryNotifier.jsx — tells the cashier / owner when a rider marks an online order "picked up" or "delivered + payment collected"
import { useEffect, useRef } from 'react'
import toast from 'react-hot-toast'
import { supabase } from '../lib/supabase'
import { useStore } from '../store/useStore'

export default function DeliveryNotifier() {
  const { tenant, staff } = useStore()
  const enabled = !!tenant?.id && !!tenant?.online_enabled && ['owner', 'manager', 'cashier'].includes(staff?.role)
  const seen = useRef(new Set())

  useEffect(() => {
    if (!enabled) return
    const cur = !tenant.currency || tenant.currency === 'LKR' ? 'Rs.' : tenant.currency
    const ch = supabase.channel('delivery-' + tenant.id)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'orders', filter: `tenant_id=eq.${tenant.id}` }, payload => {
        const o = payload.new || {}
        if (o.source !== 'online' || !o.delivery_status) return
        const key = `${o.id}:${o.delivery_status}`
        if (seen.current.has(key)) return
        if (o.delivery_status === 'delivered') {
          // ignore later updates of an old delivery (e.g. when the bill is paid)
          if (!o.delivered_at || Date.now() - new Date(o.delivered_at).getTime() > 3 * 60 * 1000) return
          seen.current.add(key)
          const money = o.cash_collected ? ` · 💰 ${cur} ${Number(o.collected_amount || 0).toLocaleString()} collected` : ' · no cash to collect'
          toast.success(`✅ Delivered: ${o.order_number || ''} (${o.customer_name || 'customer'})${money}`, { duration: 20000 })
        } else if (o.delivery_status === 'arrived') {
          seen.current.add(key)
          toast(`📍 Rider is at ${o.customer_name || 'the customer'}'s door (${o.order_number || ''})`, { duration: 8000 })
        } else if (o.delivery_status === 'picked') {
          seen.current.add(key)
          toast(`🛵 Rider picked up ${o.order_number || ''} — on the way to ${o.customer_name || 'customer'}`, { duration: 8000 })
        }
      })
      .subscribe()
    return () => { supabase.removeChannel(ch) }
  }, [enabled, tenant?.id])

  return null
}
