// src/lib/printAgent.js — talk to the SmartBiz Print Agent (Windows app) running on THIS computer
const AGENT = 'http://127.0.0.1:7777'

export async function agentAlive() {
  try {
    const r = await fetch(AGENT + '/ping', { signal: AbortSignal.timeout(700) })
    return r.ok
  } catch { return false }
}

// job = { role: 'receipt' | 'kitchen' | 'bar', lines: [{ text, align, bold, size, rule, pair }] }
export async function agentPrint(job) {
  const r = await fetch(AGENT + '/print', {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain' },       // "simple" request → no CORS pre-flight needed
    body: JSON.stringify(job),
    signal: AbortSignal.timeout(8000),
  })
  if (!r.ok) {
    let m = 'Print failed'
    try { m = (await r.json()).error || m } catch { /* ignore */ }
    throw new Error(m)
  }
}

// call the agent's settings API (used by the Print Station page to set printers up)
export async function agentApi(path, body) {
  const r = await fetch(AGENT + path, {
    method: body ? 'POST' : 'GET',
    headers: body ? { 'Content-Type': 'text/plain' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(8000),
  })
  let j = {}
  try { j = await r.json() } catch { /* ignore */ }
  if (!r.ok) throw new Error(j.error || 'Agent error')
  return j
}
