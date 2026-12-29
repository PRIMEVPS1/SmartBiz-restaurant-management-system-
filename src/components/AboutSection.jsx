// src/components/AboutSection.jsx — about the software and the company (EN / සිං / த)
import { Link } from 'react-router-dom'
import { useTr } from '../lib/tr'
import LogoMark from './Logo'
import { SUPPORT } from '../lib/support'

export default function AboutSection() {
  const { L } = useTr()
  const groups = [
    [L('Restaurant', 'අවන්හල', 'உணவகம்'), [
      L('POS billing, split payments, discounts, VAT and service charge', 'POS බිල්පත්, split payment, discount, VAT සහ service charge', 'POS பில்லிங், பகிர் கட்டணம், தள்ளுபடி, VAT, சேவைக் கட்டணம்'),
      L('Table QR ordering and kitchen / bar screens', 'Table QR ඇණවුම් සහ kitchen / bar screens', 'மேசை QR ஆர்டர், சமையலறை / பார் திரைகள்'),
      L('Online pickup and delivery orders, rider tracking and rider cash', 'Online pickup සහ delivery, rider tracking, rider cash', 'ஆன்லைன் பிக்அப் / டெலிவரி, ரைடர் கண்காணிப்பு'),
    ]],
    [L('Hotel and banquet', 'හෝටල් සහ banquet', 'ஹோட்டல், விருந்து மண்டபம்'), [
      L('Reservations, room calendar, check-in, room bill and check-out', 'Reservations, room calendar, check-in, room bill, check-out', 'முன்பதிவு, அறை நாட்காட்டி, check-in, அறை பில், check-out'),
      L('Banquet bookings with advances, balance and receipts', 'Banquet booking, advance, ඉතිරිය සහ රිසිට්පත්', 'விருந்து முன்பதிவு, முன்பணம், நிலுவை, ரசீது'),
    ]],
    [L('Back office', 'කළමනාකරණය', 'நிர்வாகம்'), [
      L('Inventory, recipes, suppliers, purchase orders and goods received', 'තොග, recipes, සැපයුම්කරුවන්, PO, GRN', 'சரக்கு, செய்முறை, வழங்குநர், PO, GRN'),
      L('Attendance and payroll with EPF, ETF and APIT', 'පැමිණීම සහ EPF, ETF, APIT සමඟ වැටුප්', 'வருகை, EPF, ETF, APIT உடன் சம்பளம்'),
      L('Reports with PDF, Excel and CSV export, and an audit log', 'PDF, Excel, CSV වාර්තා සහ audit log', 'PDF, Excel, CSV அறிக்கைகள், audit log'),
      L('Role based staff logins; English, Sinhala and Tamil', 'තනතුර අනුව staff logins; ඉංග්‍රීසි, සිංහල, දෙමළ', 'பணிநிலை அடிப்படையிலான உள்நுழைவு; ஆங்கிலம், சிங்களம், தமிழ்'),
    ]],
  ]
  return (
    <div style={{ display: 'grid', gap: 14, lineHeight: 1.6 }}>
      <div>
        <LogoMark size={56} />
        <h3 style={{ margin: '0 0 6px' }}>SmartBiz Restaurant &amp; Hotel Management System</h3>
        <p style={{ margin: 0 }}>{L('One web system for restaurants, hotels and banquet halls: from the customer\'s order to the kitchen, the bill, the stock and the reports. It runs in the browser on phones, tablets and computers. Available features depend on your plan.',
          'අවන්හල්, හෝටල් සහ banquet ශාලා සඳහා එකම web පද්ධතියක්: පාරිභෝගිකයාගේ ඇණවුමේ සිට කුස්සිය, බිල, තොග සහ වාර්තා දක්වා. දුරකථන, tablet සහ පරිගණකවල browser එකෙන් ක්‍රියා කරයි. ලැබෙන පහසුකම් ඔබේ plan එක අනුව වෙනස් වේ.',
          'உணவகங்கள், ஹோட்டல்கள், விருந்து மண்டபங்களுக்கான ஒரே இணைய அமைப்பு. வாடிக்கையாளர் ஆர்டர் முதல் சமையலறை, பில், சரக்கு, அறிக்கைகள் வரை. கிடைக்கும் வசதிகள் உங்கள் திட்டத்தைப் பொறுத்தது.')}</p>
      </div>
      {groups.map(([title, items]) => (
        <div key={title}>
          <b>{title}</b>
          <ul style={{ margin: '4px 0 0', paddingLeft: 20 }}>{items.map(t => <li key={t}>{t}</li>)}</ul>
        </div>
      ))}
      <div>
        <b>SmartBiz Software Solutions</b>
        <p style={{ margin: '4px 0' }}>{L('A software company in Sri Lanka, building business software for local businesses.', 'දේශීය ව්‍යාපාර සඳහා මෘදුකාංග නිපදවන ශ්‍රී ලංකාවේ මෘදුකාංග ආයතනයක්.', 'உள்ளூர் வணிகங்களுக்கான மென்பொருள் உருவாக்கும் இலங்கை நிறுவனம்.')}</p>
        <div>📅 {L('Established 2005', 'ආරම්භය: 2005', 'ஆரம்பம்: 2005')}</div>
        <div>📍 Kahatapitiya, Kananvila, Horana, Sri Lanka</div>
        <div>✉️ <a href={`mailto:${SUPPORT.email}`}>{SUPPORT.email}</a></div>
        {SUPPORT.whatsapp && <div>💬 <a href={`https://wa.me/${SUPPORT.whatsapp}`} target="_blank" rel="noreferrer">WhatsApp +{SUPPORT.whatsapp}</a></div>}
      </div>
      <div>
        <b>Lakmal Kulasinghe</b> · Founder &amp; CEO
        <p style={{ margin: '4px 0' }}>{L('SmartBiz started because Sri Lankan small and medium businesses need software that is simple, easy to understand and supported in their own language. See whether our systems fit your business with a free demo.',
          'ශ්‍රී ලංකාවේ කුඩා සහ මධ්‍ය පරිමාණ ව්‍යාපාරවලට සරල, තේරුම් ගන්න ලේසි, තමන්ගේම භාෂාවෙන් සහාය ලැබෙන මෘදුකාංග අවශ්‍ය නිසා SmartBiz ආරම්භ විය. අපගේ පද්ධති ඔබේ ව්‍යාපාරයට ගැළපෙනවාදැයි නොමිලේ demo එකකින් බලන්න.',
          'இலங்கையின் சிறு, நடுத்தர வணிகங்களுக்கு எளிமையான, எளிதில் புரியும், சொந்த மொழியில் ஆதரவு கிடைக்கும் மென்பொருள் தேவை என்பதால் SmartBiz தொடங்கப்பட்டது. எங்கள் அமைப்புகள் உங்கள் வணிகத்திற்குப் பொருந்துமா என்பதை இலவச demo மூலம் பாருங்கள்.')}</p>
      </div>
      <div><a href="https://www.facebook.com/share/1A43FqqZd6/" target="_blank" rel="noreferrer">📘 Facebook page</a></div>
      <div>
        <Link to="/terms">{L('Terms & Conditions', 'නියම සහ කොන්දේසි', 'விதிமுறைகள்')}</Link>{' · '}
        <Link to="/privacy">{L('Privacy Policy', 'පෞද්ගලිකත්ව ප්‍රතිපත්තිය', 'தனியுரிமைக் கொள்கை')}</Link>
      </div>
    </div>
  )
}
