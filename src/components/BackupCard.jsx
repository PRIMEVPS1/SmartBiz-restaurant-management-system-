// src/components/BackupCard.jsx — owner sets up the daily Google Drive + email backup
import { useState } from 'react'
import toast from 'react-hot-toast'
import { supabase } from '../lib/supabase'
import { useTr } from '../lib/tr'
import { backupScript } from '../lib/backupScript'

export default function BackupCard() {
  const { L } = useTr()
  const [code, setCode] = useState('')
  async function make() {
    const { data, error } = await supabase.rpc('create_backup_key')
    if (error) return toast.error(error.message)
    setCode(backupScript(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY, data))
  }
  const copy = () => navigator.clipboard.writeText(code).then(() => toast.success('Copied'), () => toast.error('Copy failed'))
  return (
    <div className="card st-card">
      <div className="card-head"><div className="card-title">💾 {L('Automatic backup', 'Auto backup', 'தானியங்கி காப்புப்பிரதி')}</div></div>
      <div className="card-body">
        <ol style={{ paddingLeft: 20, lineHeight: 1.7 }}>
          <li>{L('Press the button below and copy the script.', 'පහළ button එක ඔබලා script එක copy කරන්න.', 'கீழே உள்ள பொத்தானை அழுத்தி script ஐ நகலெடுக்கவும்.')}</li>
          <li>{L('Open script.google.com with your Google account → New project → delete the code, paste, Save.', 'ඔබේ Google account එකෙන් script.google.com → New project → තියෙන code එක මකා paste කර Save කරන්න.', 'script.google.com → New project → ஒட்டி Save செய்யவும்.')}</li>
          <li>{L('Choose "setup" at the top → Run → Allow.', 'උඩින් "setup" තෝරා → Run → Allow.', 'மேலே "setup" → Run → Allow.')}</li>
        </ol>
        <p className="st-hint">{L('Every night a zip of CSV files goes to Drive and your email. Do not share the script. A new script cancels the old one.', 'හැම රෑකම CSV files zip එකක් Drive එකට සහ email එකට යයි. Script එක කාටවත් දෙන්න එපා. අලුත් script එකක් හැදූ විට පරණ එක අවලංගු වේ.', 'ஒவ்வொரு இரவும் zip கோப்பு Drive மற்றும் email க்கு செல்லும். script ஐ பகிர வேண்டாம்.')}</p>
        <button type="button" className="btn btn-primary" onClick={make}>{L('Create backup script', 'Backup script එක හදන්න', 'script உருவாக்கு')}</button>
        {code && <>
          <textarea className="mn-input" readOnly value={code} rows={8} style={{ width: '100%', marginTop: 10, fontFamily: 'monospace', fontSize: 11 }} />
          <button type="button" className="btn" onClick={copy}>📋 {L('Copy', 'Copy', 'நகலெடு')}</button>
        </>}
      </div>
    </div>
  )
}
