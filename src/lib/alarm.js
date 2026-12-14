// src/lib/alarm.js — loud "new order" alarm (Web Audio, no sound file). Browsers need one tap on the page first — unlock() is hooked to the first touch.
let ctx = null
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
