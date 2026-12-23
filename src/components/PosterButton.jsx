// src/components/PosterButton.jsx — printable A4 poster with the online-order QR
import { useState } from 'react'
import { createPortal } from 'react-dom'
import { Printer } from 'lucide-react'
import { useTr } from '../lib/tr'

const CSS = `.order-poster{display:none}
@media print{
  @page{size:A4;margin:12mm}
  body.printing-poster{background:#fff!important}
  body.printing-poster>*:not(.order-poster){display:none!important}
  body.printing-poster>.order-poster{display:block!important;text-align:center;color:#000;font-family:Arial,sans-serif}
  .order-poster h1{font-size:34pt;margin:8mm 0 3mm}
  .order-poster h2{font-size:22pt;margin:0 0 8mm}
  .order-poster img.qr{width:120mm;height:120mm}
  .order-poster img.logo{max-height:35mm;max-width:80mm}
  .order-poster p{font-size:14pt;margin:5mm 0;word-break:break-all}
}`

export default function PosterButton({ name, logo, slug }) {
  const { L } = useTr()
  const [on, setOn] = useState(false)
  const url = `${window.location.origin}/order/${slug}`
  const qr = `https://api.qrserver.com/v1/create-qr-code/?size=800x800&margin=0&data=${encodeURIComponent(url)}`

  function print() {
    document.body.classList.add('printing-poster')
    const done = () => { document.body.classList.remove('printing-poster'); setOn(false); window.removeEventListener('afterprint', done) }
    window.addEventListener('afterprint', done)
    setTimeout(() => window.print(), 300)
  }

  return (
    <>
      <button type="button" className="btn btn-ghost" disabled={on} onClick={() => setOn(true)}>
        <Printer size={16} /> {L('Print poster', 'Poster එක print කරන්න', 'போஸ்டர் அச்சிடு')}
      </button>
      {on && createPortal(
        <div className="order-poster">
          <style>{CSS}</style>
          {logo && <img className="logo" src={logo} alt="" />}
          <h1>{name}</h1>
          <h2>Scan to order online<br />Online ඇණවුම් කිරීමට scan කරන්න</h2>
          <img className="qr" src={qr} alt="QR" onLoad={print} onError={() => setOn(false)} />
          <p>{url}</p>
          <p>Powered by SmartBiz</p>
        </div>, document.body)}
    </>
  )
}
