// src/lib/push.js — Web Push helpers (rider alerts)
export const pushSupported = () => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

function b64ToU8(b64) {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4)
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from([...raw].map(c => c.charCodeAt(0)))
}

// asks permission and returns the push subscription (JSON) — throws a readable Error if anything is missing
export async function subscribePush() {
  const key = import.meta.env.VITE_VAPID_PUBLIC_KEY
  if (!key) throw new Error('Push alerts are not set up yet (VITE_VAPID_PUBLIC_KEY is missing)')
  if (!pushSupported()) throw new Error('This browser does not support push alerts')
  const perm = await Notification.requestPermission()
  if (perm !== 'granted') throw new Error('Notification permission was not given')
  const reg = await navigator.serviceWorker.ready
  const sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToU8(key) }))
  return sub.toJSON()
}
