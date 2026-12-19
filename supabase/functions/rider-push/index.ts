// supabase/functions/rider-push/index.ts
// Sends a Web Push "New delivery" alert to the rider assigned to an order.
// Called by the Online Orders page right after the cashier assigns a rider.
// Secrets needed (Edge Functions → Secrets): VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (optional, "mailto:you@example.com")
import webpush from 'npm:web-push@3.6.7'
import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const { order_id } = await req.json()
    const url = Deno.env.get('SUPABASE_URL')!
    // the caller's own login → row-level security makes sure the order belongs to THEIR restaurant
    const asUser = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } })
    const { data: o } = await asUser.from('orders').select('id,order_number,customer_name,delivery_address,rider_id,tenant_id').eq('id', order_id).maybeSingle()
    if (!o || !o.rider_id) return json({ ok: false, error: 'order_not_found' }, 404)

    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
    const { data: r } = await admin.from('delivery_riders').select('id,tenant_id,token,push_sub').eq('id', o.rider_id).maybeSingle()
    if (!r || r.tenant_id !== o.tenant_id) return json({ ok: false, error: 'rider_not_found' }, 404)
    if (!r.push_sub) return json({ ok: false, error: 'no_subscription' })

    webpush.setVapidDetails(Deno.env.get('VAPID_SUBJECT') ?? 'mailto:info.smartbizsoftwares@gmail.com', Deno.env.get('VAPID_PUBLIC_KEY')!, Deno.env.get('VAPID_PRIVATE_KEY')!)
    try {
      await webpush.sendNotification(r.push_sub, JSON.stringify({
        title: '🛵 New delivery', body: `${o.order_number} · ${o.customer_name ?? ''} · ${o.delivery_address ?? ''}`.slice(0, 160),
        url: `/rider/${r.token}`, tag: `order-${o.id}`,
      }))
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode
      if (code === 404 || code === 410) await admin.from('delivery_riders').update({ push_sub: null }).eq('id', r.id)   // phone unsubscribed
      return json({ ok: false, error: 'push_failed', code })
    }
    return json({ ok: true })
  } catch (e) {
    return json({ ok: false, error: String(e) }, 500)
  }
})
