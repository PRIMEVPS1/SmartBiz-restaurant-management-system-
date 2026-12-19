// src/components/ReviewNudge.jsx — asks the restaurant OWNER (the real user of the software) for a Google review of SmartBiz, once, after 30 days
import { useState } from 'react'
import { useStore } from '../store/useStore'
import { useTr } from '../lib/tr'
import { SMARTBIZ_REVIEW_URL } from '../lib/brand'

export default function ReviewNudge() {
  const { tenant, staff } = useStore()
  const { L } = useTr()
  const key = `sb_review_${tenant?.id}`
  const [gone, setGone] = useState(() => {
    try { const v = localStorage.getItem(key); return v === 'never' || (v && Number(v) > Date.now()) } catch { return false }
  })
  const ageDays = tenant?.created_at ? (Date.now() - new Date(tenant.created_at).getTime()) / 86400000 : 0
  if (!SMARTBIZ_REVIEW_URL || gone || staff?.role !== 'owner' || ageDays < 30) return null
  const hide = v => { try { localStorage.setItem(key, v) } catch { /* ignore */ } setGone(true) }
  return (
    <div style={{ background: 'rgba(41,182,246,.1)', border: '1px solid var(--accent,#29b6f6)', borderRadius: 14, padding: '12px 14px', marginBottom: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <b>⭐ {L('Enjoying SmartBiz?', 'SmartBiz ඔබට ප්‍රයෝජනවත්ද?', 'SmartBiz பயனுள்ளதா?')}</b>
      <span style={{ fontSize: 13.5, color: 'var(--t2,#9aa7bd)' }}>{L('Please share your honest experience with a Google review — it helps us a lot.', 'ඔබේ අවංක අත්දැකීම Google review එකක් ලෙස බෙදාගන්න — එය අපට ලොකු උදව්වක්.', 'உங்கள் நேர்மையான அனுபவத்தை Google மதிப்புரையாகப் பகிருங்கள் — அது எங்களுக்கு பெரிதும் உதவும்.')}</span>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <a className="btn btn-primary" href={SMARTBIZ_REVIEW_URL} target="_blank" rel="noreferrer" onClick={() => hide('never')}>{L('Write a review', 'Review එකක් ලියන්න', 'மதிப்புரை எழுது')}</a>
        <button className="btn" onClick={() => hide(String(Date.now() + 14 * 86400000))}>{L('Later', 'පස්සේ', 'பிறகு')}</button>
        <button className="btn btn-ghost" onClick={() => hide('never')}>{L("Don't ask again", 'නැවත අහන්න එපා', 'மீண்டும் கேட்காதே')}</button>
      </div>
    </div>
  )
}
