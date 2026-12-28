// src/components/AdminProfile.jsx — Super Admin's own photo and details
import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { supabase } from '../lib/supabase'

const FIELDS = [['name', 'Name'], ['title', 'Position'], ['phone', 'Phone'], ['email', 'Email'], ['address', 'Address'], ['about', 'About']]

export default function AdminProfile() {
  const [p, setP] = useState(null)
  useEffect(() => {
    supabase.rpc('admin_profile').then(({ data, error }) => { if (error) toast.error(error.message); setP(data || {}) })
  }, [])

  // shrink the photo on the phone to a 320px JPEG before saving
  function pick(e) {
    const file = e.target.files?.[0]
    if (!file) return
    const img = new Image()
    img.onload = () => {
      const k = Math.min(1, 320 / Math.max(img.width, img.height))
      const c = document.createElement('canvas')
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
      const photo = c.toDataURL('image/jpeg', 0.8)
      URL.revokeObjectURL(img.src)
      setP(v => ({ ...v, photo }))
    }
    img.onerror = () => toast.error('Could not read this image')
    img.src = URL.createObjectURL(file)
  }
  async function save() {
    const { error } = await supabase.rpc('admin_profile', { p })
    if (error) toast.error(error.message); else toast.success('Saved')
  }

  if (!p) return <div className="adm-card">Loading…</div>
  return (
    <div className="adm-card">
      <div className="adm-name" style={{ marginBottom: 10 }}>👤 My profile</div>
      {p.photo && <img src={p.photo} alt="" style={{ width: 96, height: 96, objectFit: 'cover', borderRadius: '50%' }} />}
      <input type="file" accept="image/*" onChange={pick} style={{ display: 'block', margin: '8px 0' }} />
      {FIELDS.map(([k, label]) => (
        <div key={k} style={{ marginBottom: 8 }}>
          <label>{label}</label>
          <input className="adm-input" value={p[k] || ''} onChange={e => setP(v => ({ ...v, [k]: e.target.value }))} />
        </div>
      ))}
      <button className="adm-btn" onClick={save}>💾 Save</button>
    </div>
  )
}
