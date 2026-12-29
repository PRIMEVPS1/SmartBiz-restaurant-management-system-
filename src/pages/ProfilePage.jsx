// src/pages/ProfilePage.jsx — every staff member can update their own name, phone and password
import { useState } from 'react'
import toast from 'react-hot-toast'
import { supabase } from '../lib/supabase'
import { useStore } from '../store/useStore'
import { useTr } from '../lib/tr'

export default function ProfilePage() {
  const { staff } = useStore()
  const { L } = useTr()
  const [name, setName] = useState(staff?.name || '')
  const [phone, setPhone] = useState(staff?.phone || '')
  const [pw, setPw] = useState('')

  async function save() {
    const { error } = await supabase.rpc('update_my_profile', { p_name: name, p_phone: phone })
    if (error) return toast.error(error.message)
    toast.success(L('Saved. It shows fully after the next login.', 'Save වුණා. ඊළඟ login එකෙන් සම්පූර්ණයෙන් පේනවා.', 'சேமிக்கப்பட்டது'))
  }
  async function changePw() {
    if (pw.length < 6) return toast.error(L('At least 6 characters', 'අකුරු 6ක්වත් ඕන', 'குறைந்தது 6 எழுத்துகள்'))
    const { error } = await supabase.auth.updateUser({ password: pw })
    if (error) return toast.error(error.message)
    setPw(''); toast.success('✓')
  }
  return (
    <div style={{ padding: 14, display: 'grid', gap: 10, maxWidth: 480 }}>
      <h3>👤 {L('My profile', 'මගේ profile', 'என் சுயவிவரம்')} · {staff?.role}</h3>
      <label>{L('Name', 'නම', 'பெயர்')}<input className="mn-input" value={name} onChange={e => setName(e.target.value)} /></label>
      <label>{L('Phone', 'දුරකථනය', 'தொலைபேசி')}<input className="mn-input" type="tel" value={phone} onChange={e => setPhone(e.target.value)} /></label>
      <button className="btn btn-primary" onClick={save}>💾 {L('Save', 'Save', 'சேமி')}</button>
      <label>{L('New password', 'අලුත් password', 'புதிய கடவுச்சொல்')}<input className="mn-input" type="password" autoComplete="new-password" value={pw} onChange={e => setPw(e.target.value)} /></label>
      <button className="btn" onClick={changePw}>🔑 {L('Change password', 'Password මාරු කරන්න', 'கடவுச்சொல்லை மாற்று')}</button>
    </div>
  )
}
