// src/lib/alarm.js — loud "new order" alarm (Web Audio, no sound file). Browsers need one tap on the page first — unlock() is hooked to the first touch.
let ctx = null
// each device decides whether it rings (e.g. the cashier's phone yes, the owner's personal phone no) — kept in this browser only
export const deviceAlarmOff = () => { try { return localStorage.getItem('sb_alarm_off') === '1' } catch { return false } }
export const setDeviceAlarmOff = off => { try { off ? localStorage.setItem('sb_alarm_off', '1') : localStorage.removeItem('sb_alarm_off') } catch { /* ignore */ } }
export const isAlarmReady = () => !!ctx && ctx.state === 'running'

export function unlockAlarm() {
  try {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)()
    if (ctx.state === 'suspended') ctx.resume()
  } catch { /* no audio */ }
  return !!ctx && ctx.state === 'running'
}
if (typeof window !== 'undefined') window.addEventListener('pointerdown', unlockAlarm, { passive: true })

// three rings of a two-tone bell
export function ringNewOrder(times = 3) {
  if (!ctx || ctx.state !== 'running') return false
  if (deviceAlarmOff()) return true
  const t0 = ctx.currentTime
  for (let r = 0; r < times; r++) {
    ;[[1046, 0], [784, 0.22], [1046, 0.44], [784, 0.66]].forEach(([f, d]) => {
      const o = ctx.createOscillator(), g = ctx.createGain()
      const at = t0 + r * 1.3 + d
      o.type = 'triangle'; o.frequency.value = f
      g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(0.7, at + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.2)
      o.connect(g); g.connect(ctx.destination); o.start(at); o.stop(at + 0.25)
    })
  }
  try { navigator.vibrate && navigator.vibrate([300, 150, 300]) } catch { /* ignore */ }
  return true
}

// ONLINE order tone — a rising "siren" that sounds clearly different from the normal bell.  late=true → faster and higher (order waiting too long)
export function ringOnlineOrder(late = false) {
  if (!ctx || ctx.state !== 'running') return false
  if (deviceAlarmOff()) return true
  const t0 = ctx.currentTime
  const sweeps = late ? 4 : 2
  for (let r = 0; r < sweeps; r++) {
    const o = ctx.createOscillator(), g = ctx.createGain()
    const at = t0 + r * (late ? 0.45 : 0.7), len = late ? 0.4 : 0.6
    o.type = 'sawtooth'
    o.frequency.setValueAtTime(late ? 700 : 420, at)
    o.frequency.exponentialRampToValueAtTime(late ? 1500 : 980, at + len * 0.9)
    g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(0.45, at + 0.04); g.gain.exponentialRampToValueAtTime(0.0001, at + len)
    o.connect(g); g.connect(ctx.destination); o.start(at); o.stop(at + len + 0.05)
  }
  try { navigator.vibrate && navigator.vibrate(late ? [500, 120, 500, 120, 500] : [400, 150, 400]) } catch { /* ignore */ }
  return true
}

// DOORBELL "ding-dong" — played on the CUSTOMER's phone when the rider taps "I'm at the door"
export function ringDoorbell() {
  if (!ctx || ctx.state !== 'running') return false
  const t0 = ctx.currentTime
  for (let r = 0; r < 2; r++) {
    ;[[880, 0], [659, 0.55]].forEach(([f, d]) => {
      const o = ctx.createOscillator(), g = ctx.createGain()
      const at = t0 + r * 1.6 + d
      o.type = 'sine'; o.frequency.value = f
      g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(0.8, at + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.9)
      o.connect(g); g.connect(ctx.destination); o.start(at); o.stop(at + 0.95)
    })
  }
  try { navigator.vibrate && navigator.vibrate([400, 150, 400]) } catch { /* ignore */ }
  return true
}
