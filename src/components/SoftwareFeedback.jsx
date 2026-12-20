// src/components/SoftwareFeedback.jsx — optional "rate the ordering system" block (Powered by SmartBiz), shown after the restaurant review.
// NO rating gating: the Google link is shown the same way to everybody, whatever stars they give.  One feedback per order (server-side unique).
import { useState } from 'react'
import toast from 'react-hot-toast'
import { Star } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useTr } from '../lib/tr'
import { SMARTBIZ_REVIEW_URL, SMARTBIZ_GOOGLE_LIVE } from '../lib/brand'

// state machine: idle → sending → done   (done is also the initial state when the order already has feedback → "Feedback recorded" after a reload)
export default function SoftwareFeedback({ order, token, test, onPayload }) {
  const { L } = useTr()
  const [rating, setRating] = useState(0)
  const [comment, setComment] = useState('')
  const [state, setState] = useState(() => ((test ? order.sf_test_done : order.sf_done) ? 'done' : 'idle'))
  const showGoogle = !!SMARTBIZ_REVIEW_URL && SMARTBIZ_GOOGLE_LIVE && !test

  async function send() {
    if (!rating || state === 'sending') return
    const payload = { p_token: token, p_rating: rating, p_comment: comment.trim() || null, p_test: !!test }
    if (onPayload) onPayload(payload)
    setState('sending')
    try {
      const { data, error } = await supabase.rpc('submit_software_feedback', payload)
      if (error) throw error
      if (data && data.duplicate) toast(L('Feedback was already recorded for this order', 'මේ ඇණවුමට feedback කලින් සටහන් කර ඇත', 'இந்த ஆர்டருக்கு கருத்து ஏற்கனவே பதிவு'))
      setState('done')
    } catch (e) {
      toast.error((e && e.message) || 'Failed')
      setState('idle')
    }
  }

  return (
    <div className="oo-card oo-sf" style={{ marginTop: 12 }}>
      <b>{L('Was ordering easy?', 'Order කරන්න ලේසිද?', 'ஆர்டர் செய்வது எளிதாக இருந்ததா?')}</b>
      <small className="oo-sf-sub">{L('Optional · rate this ordering system (powered by SmartBiz)', 'අත්‍යවශ්‍ය නොවේ · මේ ordering system එක ඇගයීම (powered by SmartBiz)', 'விருப்பம் · இந்த ஆர்டர் முறையை மதிப்பிடுங்கள் (powered by SmartBiz)')}</small>
      {state === 'done' ? (
        <div className="oo-sf-done">✅ {L('Feedback recorded — thank you!', 'Feedback සටහන් කළා — ස්තූතියි!', 'கருத்து பதிவு செய்யப்பட்டது — நன்றி!')}</div>
      ) : (<>
        <div className="oo-stars">{[1, 2, 3, 4, 5].map(n => <button key={n} type="button" onClick={() => setRating(n)} aria-label={`${n}`}><Star size={28} fill={n <= rating ? '#29b6f6' : 'none'} color="#29b6f6" /></button>)}</div>
        <textarea rows={2} value={comment} onChange={e => setComment(e.target.value)} maxLength={500} placeholder={L('Comment (optional)', 'අදහසක් (අත්‍යවශ්‍ය නොවේ)', 'கருத்து (விருப்பம்)')} />
        <button className="oo-place" disabled={!rating || state === 'sending'} onClick={send}>{L('Send feedback', 'Feedback යවන්න', 'கருத்தை அனுப்பு')}</button>
      </>)}
      {showGoogle && <a className="oo-google" href={SMARTBIZ_REVIEW_URL} target="_blank" rel="noreferrer">⭐ {L('Rate SmartBiz on Google', 'Google එකේ SmartBiz ඇගයීම', 'Google-இல் SmartBiz மதிப்பிடுங்கள்')}</a>}
    </div>
  )
}
