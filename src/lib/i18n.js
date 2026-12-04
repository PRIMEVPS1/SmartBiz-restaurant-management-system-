// src/lib/i18n.js — EN / සිංහල / தமிழ් translations (no extra npm packages)
import { useSyncExternalStore } from 'react'

export const LANGS = [
  { code: 'en', short: 'EN',  name: 'English' },
  { code: 'si', short: 'සිං', name: 'සිංහල' },
  { code: 'ta', short: 'த',   name: 'தமிழ்' },
]

const DICT = {
  en: {
    'login.title': 'Sign in',
    'login.sub': 'Enter your email and password below to log into your workspace.',
    'login.email': 'Email address',
    'login.emailPh': 'Email address',
    'login.password': 'Password',
    'login.passwordPh': 'Password',
    'login.btn': 'Sign in',
    'login.loading': 'Signing in...',
    'login.needBoth': 'Please enter email and password',
    'login.welcome': 'Welcome to SmartBiz!',
    'login.failed': 'Login failed',
    'login.invalid': 'Incorrect email or password',
    'login.offline': 'No internet connection. Please check your network.',
    'login.emailBad': 'Enter a valid email address',
    'login.contact': 'Need an account? Contact',
    'login.powered': 'Powered by SmartBiz · Multi-tenant Cloud Platform',
    'brand.sub': 'RESTAURANT',
    'show': 'Show password', 'hide': 'Hide password',
    // navigation (used when AppShell is translated)
    'nav.dashboard': 'Dashboard', 'nav.tables': 'Tables', 'nav.orders': 'Orders',
    'nav.kitchen': 'Kitchen', 'nav.pos': 'POS / Billing', 'nav.menu': 'Menu',
    'nav.modifiers': 'Modifiers', 'nav.rooms': 'Rooms', 'nav.reservations': 'Reservations',
    'nav.inventory': 'Inventory', 'nav.staff': 'Staff', 'nav.customers': 'Customers',
    'nav.reports': 'Reports', 'nav.settings': 'Settings', 'nav.voids': 'Voids',
    'nav.cashDrawer': 'Cash Drawer', 'nav.logout': 'Logout',
    'nav.printStation': 'Print Station', 'nav.admin': 'Super Admin', 'nav.hotel': 'Hotel',
    'nav.sec.main': 'Main', 'nav.sec.hotel': 'Hotel', 'nav.sec.management': 'Management', 'nav.sec.finance': 'Finance', 'nav.sec.system': 'System',
    'shell.offline': 'Offline mode', 'shell.pending': 'pending', 'shell.theme': 'Theme', 'shell.light': 'Light', 'shell.dark': 'Dark',
    'shell.menu': 'Menu', 'shell.locked': 'Not available on your plan', 'shell.lockedSub': 'This feature is turned off for your restaurant. Contact SmartBiz to enable it.',
    'kd.title': 'Kitchen Display', 'kd.live': 'LIVE', 'kd.tickets': 'tickets', 'kd.fullscreen': 'Full screen', 'kd.screens': 'Screens', 'kd.refresh': 'Refresh', 'kd.all': 'All', 'kd.kitchen': 'Kitchen', 'kd.bar': 'Bar', 'kd.active': 'Active', 'kd.ready': 'Ready', 'kd.allTab': 'All', 'kd.clearAll': 'Clear all ready', 'kd.confirmClear': 'Clear all ready tickets?', 'kd.loading': 'Loading tickets…', 'kd.clearKitchen': 'Kitchen is clear!', 'kd.clearBar': 'Bar is clear!', 'kd.noReady': 'No ready orders', 'kd.newAuto': 'New orders will appear here automatically', 'kd.justNow': 'now', 'kd.pending': 'New', 'kd.preparing': 'Cooking', 'kd.start': 'Start cooking', 'kd.back': 'Back', 'kd.readyToServe': 'Ready to serve', 'kd.markServed': 'Mark as served', 'kd.doneClear': 'Done — clear', 'kd.takeaway': 'Takeaway', 'kd.room': 'Room', 'kd.done': 'done',
    'tb.title': 'Tables & QR', 'tb.sub': 'Floor plan', 'tb.add': 'Add table', 'tb.printAll': 'Print all QR', 'tb.reserve': 'Reserve', 'tb.all': 'All', 'tb.available': 'Available', 'tb.occupied': 'Occupied', 'tb.reserved': 'Reserved', 'tb.cleaning': 'Cleaning', 'tb.seats': 'seats', 'tb.tapStart': 'Tap to start order', 'tb.tapView': 'Tap to view order', 'tb.loading': 'Loading tables…', 'tb.empty': 'No tables yet. Tap “Add table” above.', 'tb.allSections': 'All sections', 'tb.qr': 'QR code', 'tb.edit': 'Edit', 'tb.move': 'Move / merge', 'tb.main': 'Main', 'tb.outdoor': 'Outdoor', 'tb.vip': 'VIP', 'tb.bar': 'Bar',
    'login.terms': 'Terms & Conditions', 'login.privacy': 'Privacy Policy', 'login.rights': 'All rights reserved.', 'login.build': 'Build', 'login.close': 'Close', 'legal.termsTitle': 'Terms & Conditions', 'legal.t1': 'SmartBiz is provided as a subscription service to registered restaurants and hotels. Access is granted to authorised staff only.', 'legal.t2': 'You are responsible for keeping your login details secret and for all activity under your account.', 'legal.t3': 'The subscription fee must be paid before the due date. Accounts may be locked after the grace period until payment is received.', 'legal.t4': 'Your business data belongs to you. We do not sell it. You can ask us to export or delete it.', 'legal.t5': 'We work to keep the service available, but cannot guarantee uninterrupted access. Keep your own backups of important records.', 'legal.privacyTitle': 'Privacy Policy', 'legal.p1': 'We store the information your business enters (menu, orders, bills, staff and customer details) to run the service for you.', 'legal.p2': 'Each restaurant\'s data is kept separate and is visible only to that restaurant\'s authorised staff.', 'legal.p3': 'We use your email address only for account access and service notices. We do not share your data with third parties for advertising.', 'legal.p4': 'For questions or data requests contact info.smartbizsoftwares@gmail.com.',
    'pos.search': 'Search menu…', 'pos.back': 'Tables', 'pos.newOrder': 'New order', 'pos.noItems': 'No items found', 'pos.noOrderItems': 'No items yet', 'pos.cart': 'Cart (not sent)', 'pos.sendKitchen': 'Send to Kitchen', 'pos.waiting': 'waiting for cashier', 'pos.subtotal': 'Subtotal', 'pos.service': 'Service', 'pos.vat': 'VAT', 'pos.incl': 'incl.', 'pos.discount': 'Discount', 'pos.byob': 'BYOB bottles', 'pos.each': 'each', 'pos.total': 'TOTAL', 'pos.tip': 'Tip', 'pos.customerPays': 'Customer pays', 'pos.payMethod': 'Payment method', 'pos.cash': 'Cash', 'pos.card': 'Card', 'pos.mobile': 'QR / Mobile', 'pos.bank': 'Bank', 'pos.cashGiven': 'Cash received', 'pos.change': 'Change', 'pos.exact': 'Exact', 'pos.ref': 'Reference / approval no.', 'pos.optional': 'optional', 'pos.scanPay': 'Scan to pay', 'pos.settle': 'Settle & Close', 'pos.split': 'Split bill', 'pos.splitEq': 'Split equally', 'pos.splitCustom': 'Custom split', 'pos.print': 'Print receipt', 'pos.viewOrder': 'View order', 'pos.items': 'items', 'pos.order': 'Order', 'pos.table': 'Table',
    'dash.morning': 'Good morning', 'dash.afternoon': 'Good afternoon', 'dash.evening': 'Good evening', 'dash.overview': 'Here\'s how things look today', 'dash.newOrder': 'New order', 'dash.refresh': 'Refresh', 'dash.revenue': 'Today\'s revenue', 'dash.orders': 'Orders today', 'dash.avg': 'Average order', 'dash.rooms': 'Rooms occupied', 'dash.customers': 'Customers', 'dash.vsYesterday': 'vs yesterday', 'dash.live': 'Live status', 'dash.active': 'Active', 'dash.cooking': 'Cooking', 'dash.ready': 'Ready', 'dash.waiting': 'Waiting', 'dash.billed': 'Billed', 'dash.top': 'Top selling today', 'dash.noSales': 'No sales yet today', 'dash.recent': 'Recent orders', 'dash.viewAll': 'View all', 'dash.noOrders': 'No orders today yet', 'dash.week': 'Last 7 days', 'dash.lowStock': 'running low', 'dash.items': 'items', 'dash.quick': 'Quick access', 'dash.loading': 'Loading…', 'dash.offlineNote': 'Offline — showing data saved on this device', 'dash.order': 'Order', 'dash.amount': 'Amount', 'dash.status': 'Status', 'dash.time': 'Time', 'dash.sold': 'sold',
  },
  si: {
    'login.title': 'ඇතුල් වන්න',
    'login.sub': 'ඔබගේ වැඩ පරිසරයට ඇතුල් වීමට ඊමේල් ලිපිනය සහ මුරපදය ඇතුළත් කරන්න.',
    'login.email': 'ඊමේල් ලිපිනය',
    'login.emailPh': 'ඊමේල් ලිපිනය',
    'login.password': 'මුරපදය',
    'login.passwordPh': 'මුරපදය',
    'login.btn': 'ඇතුල් වන්න',
    'login.loading': 'ඇතුල් වෙමින්...',
    'login.needBoth': 'කරුණාකර ඊමේල් සහ මුරපදය ඇතුළත් කරන්න',
    'login.welcome': 'SmartBiz වෙත සාදරයෙන් පිළිගනිමු!',
    'login.failed': 'ඇතුල් වීම අසාර්ථකයි',
    'login.invalid': 'ඊමේල් ලිපිනය හෝ මුරපදය වැරදියි',
    'login.offline': 'අන්තර්ජාල සම්බන්ධතාවය නැත. කරුණාකර පරීක්ෂා කරන්න.',
    'login.emailBad': 'නිවැරදි ඊමේල් ලිපිනයක් ඇතුළත් කරන්න',
    'login.contact': 'ගිණුමක් අවශ්‍යද? අමතන්න',
    'login.powered': 'SmartBiz මගින් බල ගන්වන ලදී · බහු-ගිණුම් ක්ලවුඩ් වේදිකාව',
    'brand.sub': 'අවන්හල',
    'show': 'මුරපදය පෙන්වන්න', 'hide': 'මුරපදය සඟවන්න',
    'nav.dashboard': 'උපකරණ පුවරුව', 'nav.tables': 'මේස', 'nav.orders': 'ඇණවුම්',
    'nav.kitchen': 'මුළුතැන්ගෙය', 'nav.pos': 'බිල්පත් (POS)', 'nav.menu': 'මෙනුව',
    'nav.modifiers': 'විකල්ප', 'nav.rooms': 'කාමර', 'nav.reservations': 'වෙන්කිරීම්',
    'nav.inventory': 'තොග', 'nav.staff': 'කාර්ය මණ්ඩලය', 'nav.customers': 'ගනුදෙනුකරුවන්',
    'nav.reports': 'වාර්තා', 'nav.settings': 'සැකසුම්', 'nav.voids': 'අවලංගු කළ',
    'nav.cashDrawer': 'මුදල් ලාච්චුව', 'nav.logout': 'පිටවන්න',
    'nav.printStation': 'මුද්‍රණ ස්ථානය', 'nav.admin': 'ප්‍රධාන පරිපාලක', 'nav.hotel': 'හෝටලය',
    'nav.sec.main': 'ප්‍රධාන', 'nav.sec.hotel': 'හෝටලය', 'nav.sec.management': 'කළමනාකරණය', 'nav.sec.finance': 'මූල්‍ය', 'nav.sec.system': 'පද්ධතිය',
    'shell.offline': 'නොබැඳි ආකාරය', 'shell.pending': 'පොරොත්තුවෙන්', 'shell.theme': 'තේමාව', 'shell.light': 'ආලෝක', 'shell.dark': 'අඳුරු',
    'shell.menu': 'මෙනුව', 'shell.locked': 'ඔබේ සැලැස්මට නොමැත', 'shell.lockedSub': 'මෙම විශේෂාංගය ඔබේ අවන්හලට ක්‍රියාත්මක කර නැත. සක්‍රීය කිරීමට SmartBiz අමතන්න.',
    'kd.title': 'මුළුතැන්ගෙය', 'kd.live': 'සජීවී', 'kd.tickets': 'ටිකට්', 'kd.fullscreen': 'පූර්ණ තිරය', 'kd.screens': 'තිර', 'kd.refresh': 'නැවුම් කරන්න', 'kd.all': 'සියල්ල', 'kd.kitchen': 'මුළුතැන්ගෙය', 'kd.bar': 'බාර්', 'kd.active': 'සක්‍රීය', 'kd.ready': 'සූදානම්', 'kd.allTab': 'සියල්ල', 'kd.clearAll': 'සූදානම් සියල්ල ඉවත් කරන්න', 'kd.confirmClear': 'සූදානම් ටිකට් සියල්ල ඉවත් කරන්නද?', 'kd.loading': 'ටිකට් පූරණය වෙමින්…', 'kd.clearKitchen': 'මුළුතැන්ගෙය හිස්!', 'kd.clearBar': 'බාර්එක හිස්!', 'kd.noReady': 'සූදානම් ඇණවුම් නැත', 'kd.newAuto': 'අලුත් ඇණවුම් මෙතැනට ඉබේම පැමිණේ', 'kd.justNow': 'දැන්', 'kd.pending': 'අලුත්', 'kd.preparing': 'පිසිමින්', 'kd.start': 'පිසීම අරඹන්න', 'kd.back': 'ආපසු', 'kd.readyToServe': 'පිරිනැමීමට සූදානම්', 'kd.markServed': 'පිරිනැමූ ලෙස සලකුණු කරන්න', 'kd.doneClear': 'ඉවරයි — ඉවත් කරන්න', 'kd.takeaway': 'රැගෙන යන', 'kd.room': 'කාමරය', 'kd.done': 'ඉවරයි',
    'tb.title': 'මේස සහ QR', 'tb.sub': 'මාලා සැලැස්ම', 'tb.add': 'මේසයක් එක් කරන්න', 'tb.printAll': 'සියලු QR මුද්‍රණය', 'tb.reserve': 'වෙන්කරන්න', 'tb.all': 'සියල්ල', 'tb.available': 'නිදහස්', 'tb.occupied': 'භාවිතයේ', 'tb.reserved': 'වෙන් කළ', 'tb.cleaning': 'පිරිසිදු කරමින්', 'tb.seats': 'ආසන', 'tb.tapStart': 'ඇණවුමක් අරඹන්න තට්ටු කරන්න', 'tb.tapView': 'ඇණවුම බලන්න තට්ටු කරන්න', 'tb.loading': 'මේස පූරණය වෙමින්…', 'tb.empty': 'තවම මේස නැත. ඉහළ “මේසයක් එක් කරන්න” ඔබන්න.', 'tb.allSections': 'සියලු කොටස්', 'tb.qr': 'QR කේතය', 'tb.edit': 'සංස්කරණය', 'tb.move': 'මාරු / ඒකාබද්ධ', 'tb.main': 'ප්‍රධාන', 'tb.outdoor': 'එළිමහන', 'tb.vip': 'VIP', 'tb.bar': 'බාර්',
    'login.terms': 'නියම සහ කොන්දේසි', 'login.privacy': 'රහස්‍යතා ප්‍රතිපත්තිය', 'login.rights': 'සියලුම හිමිකම් ඇවිරිණි.', 'login.build': 'නිකුතුව', 'login.close': 'වසන්න', 'legal.termsTitle': 'නියම සහ කොන්දේසි', 'legal.t1': 'SmartBiz යනු ලියාපදිංචි අවන්හල් සහ හෝටල් සඳහා දායකත්ව සේවාවකි. ප්‍රවේශය අවසර ලත් කාර්ය මණ්ඩලයට පමණි.', 'legal.t2': 'ඔබගේ පිවිසුම් තොරතුරු රහසිගතව තබා ගැනීම සහ ඔබගේ ගිණුම යටතේ සිදුවන සියලු ක්‍රියාකාරකම් සඳහා ඔබ වගකිව යුතුය.', 'legal.t3': 'දායකත්ව ගාස්තුව නියමිත දිනට පෙර ගෙවිය යුතුය. සහන කාලයෙන් පසු ගෙවීම ලැබෙන තෙක් ගිණුම අගුළු දැමිය හැකිය.', 'legal.t4': 'ඔබගේ ව්‍යාපාරික දත්ත ඔබටම අයිතිය. අපි ඒවා විකුණන්නේ නැත. ඒවා අපනයනය හෝ මකා දැමීමට ඔබට ඉල්ලිය හැකිය.', 'legal.t5': 'සේවාව නිරන්තරයෙන් ලබාදීමට අපි උත්සාහ කරන නමුත් බාධාවකින් තොරව බවට සහතික විය නොහැක. වැදගත් වාර්තා ඔබේම උපස්ථ ලෙස තබා ගන්න.', 'legal.privacyTitle': 'රහස්‍යතා ප්‍රතිපත්තිය', 'legal.p1': 'ඔබට සේවාව ලබාදීම සඳහා ඔබගේ ව්‍යාපාරය ඇතුළත් කරන තොරතුරු (මෙනුව, ඇණවුම්, බිල්පත්, කාර්ය මණ්ඩල සහ ගනුදෙනුකරු විස්තර) අපි ගබඩා කරමු.', 'legal.p2': 'සෑම අවන්හලකම දත්ත වෙන් වෙන්ව තබා ඇති අතර ඒ අවන්හලේ අවසර ලත් කාර්ය මණ්ඩලයට පමණක් පෙනේ.', 'legal.p3': 'ඔබගේ ඊමේල් ලිපිනය අපි භාවිතා කරන්නේ ගිණුම් ප්‍රවේශය සහ සේවා දැනුම්දීම් සඳහා පමණි. දැන්වීම් සඳහා ඔබගේ දත්ත තෙවන පාර්ශ්වයන් සමඟ බෙදා නොගනිමු.', 'legal.p4': 'ප්‍රශ්න හෝ දත්ත ඉල්ලීම් සඳහා info.smartbizsoftwares@gmail.com අමතන්න.',
    'pos.search': 'මෙනුව සොයන්න…', 'pos.back': 'මේස', 'pos.newOrder': 'නව ඇණවුම', 'pos.noItems': 'අයිතම හමු නොවීය', 'pos.noOrderItems': 'තවම අයිතම නැත', 'pos.cart': 'කූඩය (යවා නැත)', 'pos.sendKitchen': 'මුළුතැන්ගෙයට යවන්න', 'pos.waiting': 'මුදල්කරු බලා සිටී', 'pos.subtotal': 'උප එකතුව', 'pos.service': 'සේවා ගාස්තුව', 'pos.vat': 'වැට්', 'pos.incl': 'ඇතුළුව', 'pos.discount': 'වට්ටම', 'pos.byob': 'BYOB බෝතල්', 'pos.each': 'බැගින්', 'pos.total': 'මුළු මුදල', 'pos.tip': 'ටිප්', 'pos.customerPays': 'ගනුදෙනුකරු ගෙවන්නේ', 'pos.payMethod': 'ගෙවීම් ක්‍රමය', 'pos.cash': 'මුදල්', 'pos.card': 'කාඩ්පත', 'pos.mobile': 'QR / ජංගම', 'pos.bank': 'බැංකුව', 'pos.cashGiven': 'ලැබුණු මුදල', 'pos.change': 'ඉතිරි මුදල', 'pos.exact': 'නිවැරදි', 'pos.ref': 'යොමු / අනුමත අංකය', 'pos.optional': 'විකල්ප', 'pos.scanPay': 'ගෙවීමට scan කරන්න', 'pos.settle': 'ගෙවා නිම කරන්න', 'pos.split': 'බිල බෙදන්න', 'pos.splitEq': 'සමානව බෙදන්න', 'pos.splitCustom': 'අභිරුචි බෙදීම', 'pos.print': 'රිසිට්පත මුද්‍රණය', 'pos.viewOrder': 'ඇණවුම බලන්න', 'pos.items': 'අයිතම', 'pos.order': 'ඇණවුම', 'pos.table': 'මේසය',
    'dash.morning': 'සුභ උදෑසනක්', 'dash.afternoon': 'සුභ දහවලක්', 'dash.evening': 'සුභ සන්ධ්‍යාවක්', 'dash.overview': 'අද දවසේ තත්ත්වය මෙන්න', 'dash.newOrder': 'නව ඇණවුම', 'dash.refresh': 'නැවුම් කරන්න', 'dash.revenue': 'අද ආදායම', 'dash.orders': 'අද ඇණවුම්', 'dash.avg': 'සාමාන්‍ය ඇණවුම', 'dash.rooms': 'වාඩි වී ඇති කාමර', 'dash.customers': 'ගනුදෙනුකරුවන්', 'dash.vsYesterday': 'ඊයේ හා සසඳන විට', 'dash.live': 'සජීවී තත්ත්වය', 'dash.active': 'සක්‍රීය', 'dash.cooking': 'පිසිමින්', 'dash.ready': 'සූදානම්', 'dash.waiting': 'බලා සිටින', 'dash.billed': 'බිල් කළ', 'dash.top': 'අද වැඩියෙන්ම විකුණුණු', 'dash.noSales': 'අද තවම විකුණුම් නැත', 'dash.recent': 'මෑත ඇණවුම්', 'dash.viewAll': 'සියල්ල බලන්න', 'dash.noOrders': 'අද තවම ඇණවුම් නැත', 'dash.week': 'පසුගිය දින 7', 'dash.lowStock': 'අඩු වෙමින් පවතී', 'dash.items': 'අයිතම', 'dash.quick': 'ඉක්මන් ප්‍රවේශය', 'dash.loading': 'පූරණය වෙමින්…', 'dash.offlineNote': 'නොබැඳි — මෙම උපාංගයේ සුරැකි දත්ත පෙන්වයි', 'dash.order': 'ඇණවුම', 'dash.amount': 'මුදල', 'dash.status': 'තත්ත්වය', 'dash.time': 'වේලාව', 'dash.sold': 'විකුණා',
  },
  ta: {
    'login.title': 'உள்நுழை',
    'login.sub': 'உங்கள் பணியிடத்தில் உள்நுழைய மின்னஞ்சல் மற்றும் கடவுச்சொல்லை உள்ளிடவும்.',
    'login.email': 'மின்னஞ்சல் முகவரி',
    'login.emailPh': 'மின்னஞ்சல் முகவரி',
    'login.password': 'கடவுச்சொல்',
    'login.passwordPh': 'கடவுச்சொல்',
    'login.btn': 'உள்நுழை',
    'login.loading': 'உள்நுழைகிறது...',
    'login.needBoth': 'மின்னஞ்சல் மற்றும் கடவுச்சொல்லை உள்ளிடவும்',
    'login.welcome': 'SmartBiz-க்கு வரவேற்கிறோம்!',
    'login.failed': 'உள்நுழைவு தோல்வியடைந்தது',
    'login.invalid': 'மின்னஞ்சல் அல்லது கடவுச்சொல் தவறானது',
    'login.offline': 'இணைய இணைப்பு இல்லை. உங்கள் நெட்வொர்க்கைச் சரிபார்க்கவும்.',
    'login.emailBad': 'சரியான மின்னஞ்சல் முகவரியை உள்ளிடவும்',
    'login.contact': 'கணக்கு வேண்டுமா? தொடர்புகொள்ளவும்',
    'login.powered': 'SmartBiz வழங்கும் · பல-வாடிக்கையாளர் கிளவுட் தளம்',
    'brand.sub': 'உணவகம்',
    'show': 'கடவுச்சொல்லைக் காட்டு', 'hide': 'கடவுச்சொல்லை மறை',
    'nav.dashboard': 'டாஷ்போர்டு', 'nav.tables': 'மேசைகள்', 'nav.orders': 'ஆர்டர்கள்',
    'nav.kitchen': 'சமையலறை', 'nav.pos': 'பில்லிங் (POS)', 'nav.menu': 'மெனு',
    'nav.modifiers': 'விருப்பங்கள்', 'nav.rooms': 'அறைகள்', 'nav.reservations': 'முன்பதிவுகள்',
    'nav.inventory': 'இருப்பு', 'nav.staff': 'ஊழியர்கள்', 'nav.customers': 'வாடிக்கையாளர்கள்',
    'nav.reports': 'அறிக்கைகள்', 'nav.settings': 'அமைப்புகள்', 'nav.voids': 'ரத்து செய்தவை',
    'nav.cashDrawer': 'பண இழுப்பறை', 'nav.logout': 'வெளியேறு',
    'nav.printStation': 'அச்சு நிலையம்', 'nav.admin': 'சூப்பர் அட்மின்', 'nav.hotel': 'ஹோட்டல்',
    'nav.sec.main': 'முதன்மை', 'nav.sec.hotel': 'ஹோட்டல்', 'nav.sec.management': 'நிர்வாகம்', 'nav.sec.finance': 'நிதி', 'nav.sec.system': 'அமைப்பு',
    'shell.offline': 'ஆஃப்லைன் முறை', 'shell.pending': 'நிலுவையில்', 'shell.theme': 'தீம்', 'shell.light': 'ஒளி', 'shell.dark': 'இருள்',
    'shell.menu': 'மெனு', 'shell.locked': 'உங்கள் திட்டத்தில் இல்லை', 'shell.lockedSub': 'இந்த அம்சம் உங்கள் உணவகத்திற்கு முடக்கப்பட்டுள்ளது. இயக்க SmartBiz ஐத் தொடர்பு கொள்ளவும்.',
    'kd.title': 'சமையலறை திரை', 'kd.live': 'நேரலை', 'kd.tickets': 'டிக்கெட்டுகள்', 'kd.fullscreen': 'முழுத்திரை', 'kd.screens': 'திரைகள்', 'kd.refresh': 'புதுப்பி', 'kd.all': 'அனைத்தும்', 'kd.kitchen': 'சமையலறை', 'kd.bar': 'பார்', 'kd.active': 'செயலில்', 'kd.ready': 'தயார்', 'kd.allTab': 'அனைத்தும்', 'kd.clearAll': 'தயாரானவற்றை நீக்கு', 'kd.confirmClear': 'தயாரான அனைத்து டிக்கெட்டுகளையும் நீக்கவா?', 'kd.loading': 'டிக்கெட்டுகள் ஏற்றுகிறது…', 'kd.clearKitchen': 'சமையலறை காலி!', 'kd.clearBar': 'பார் காலி!', 'kd.noReady': 'தயாரான ஆர்டர்கள் இல்லை', 'kd.newAuto': 'புதிய ஆர்டர்கள் தானாக இங்கே தோன்றும்', 'kd.justNow': 'இப்போது', 'kd.pending': 'புதிய', 'kd.preparing': 'சமைக்கிறது', 'kd.start': 'சமைக்கத் தொடங்கு', 'kd.back': 'பின்', 'kd.readyToServe': 'பரிமாறத் தயார்', 'kd.markServed': 'பரிமாறியதாகக் குறி', 'kd.doneClear': 'முடிந்தது — நீக்கு', 'kd.takeaway': 'டேக்அவே', 'kd.room': 'அறை', 'kd.done': 'முடிந்தது',
    'tb.title': 'மேசைகள் & QR', 'tb.sub': 'தளவமைப்பு', 'tb.add': 'மேசை சேர்', 'tb.printAll': 'அனைத்து QR அச்சிடு', 'tb.reserve': 'முன்பதிவு', 'tb.all': 'அனைத்தும்', 'tb.available': 'காலி', 'tb.occupied': 'பயன்பாட்டில்', 'tb.reserved': 'முன்பதிவு', 'tb.cleaning': 'சுத்தம் செய்கிறது', 'tb.seats': 'இருக்கைகள்', 'tb.tapStart': 'ஆர்டர் தொடங்க தொடவும்', 'tb.tapView': 'ஆர்டரைப் பார்க்க தொடவும்', 'tb.loading': 'மேசைகள் ஏற்றுகிறது…', 'tb.empty': 'இன்னும் மேசைகள் இல்லை. மேலே “மேசை சேர்” அழுத்தவும்.', 'tb.allSections': 'அனைத்துப் பகுதிகள்', 'tb.qr': 'QR குறியீடு', 'tb.edit': 'திருத்து', 'tb.move': 'மாற்று / இணை', 'tb.main': 'முதன்மை', 'tb.outdoor': 'வெளிப்புறம்', 'tb.vip': 'VIP', 'tb.bar': 'பார்',
    'login.terms': 'விதிமுறைகள் & நிபந்தனைகள்', 'login.privacy': 'தனியுரிமைக் கொள்கை', 'login.rights': 'அனைத்து உரிமைகளும் பாதுகாக்கப்பட்டவை.', 'login.build': 'பதிப்பு', 'login.close': 'மூடு', 'legal.termsTitle': 'விதிமுறைகள் & நிபந்தனைகள்', 'legal.t1': 'SmartBiz என்பது பதிவு செய்த உணவகங்கள் மற்றும் ஹோட்டல்களுக்கான சந்தா சேவை. அங்கீகரிக்கப்பட்ட ஊழியர்களுக்கு மட்டுமே அணுகல் வழங்கப்படும்.', 'legal.t2': 'உங்கள் உள்நுழைவு விவரங்களை ரகசியமாக வைத்திருப்பதற்கும் உங்கள் கணக்கில் நடக்கும் அனைத்து செயல்பாடுகளுக்கும் நீங்களே பொறுப்பு.', 'legal.t3': 'சந்தாக் கட்டணம் உரிய தேதிக்குள் செலுத்தப்பட வேண்டும். சலுகைக் காலத்திற்குப் பிறகு கட்டணம் வரும் வரை கணக்கு பூட்டப்படலாம்.', 'legal.t4': 'உங்கள் வணிகத் தரவு உங்களுக்கே சொந்தம். அவற்றை நாங்கள் விற்பதில்லை. அவற்றை ஏற்றுமதி செய்ய அல்லது அழிக்க நீங்கள் கோரலாம்.', 'legal.t5': 'சேவை தடையின்றி கிடைக்க முயற்சிக்கிறோம், ஆனால் உத்தரவாதம் அளிக்க முடியாது. முக்கிய பதிவுகளுக்கு உங்கள் சொந்த காப்புப் பிரதிகளை வைத்திருங்கள்.', 'legal.privacyTitle': 'தனியுரிமைக் கொள்கை', 'legal.p1': 'உங்களுக்கு சேவை வழங்க உங்கள் வணிகம் உள்ளிடும் தகவல்களை (மெனு, ஆர்டர்கள், பில்கள், ஊழியர் மற்றும் வாடிக்கையாளர் விவரங்கள்) நாங்கள் சேமிக்கிறோம்.', 'legal.p2': 'ஒவ்வொரு உணவகத்தின் தரவும் தனித்தனியாக வைக்கப்பட்டு, அந்த உணவகத்தின் அங்கீகரிக்கப்பட்ட ஊழியர்களுக்கு மட்டுமே தெரியும்.', 'legal.p3': 'உங்கள் மின்னஞ்சலை கணக்கு அணுகல் மற்றும் சேவை அறிவிப்புகளுக்கு மட்டுமே பயன்படுத்துகிறோம். விளம்பரங்களுக்காக உங்கள் தரவை மூன்றாம் தரப்புடன் பகிர மாட்டோம்.', 'legal.p4': 'கேள்விகள் அல்லது தரவுக் கோரிக்கைகளுக்கு info.smartbizsoftwares@gmail.com ஐத் தொடர்பு கொள்ளவும்.',
    'pos.search': 'மெனுவைத் தேடுங்கள்…', 'pos.back': 'மேசைகள்', 'pos.newOrder': 'புதிய ஆர்டர்', 'pos.noItems': 'பொருட்கள் இல்லை', 'pos.noOrderItems': 'இன்னும் பொருட்கள் இல்லை', 'pos.cart': 'கூடை (அனுப்பவில்லை)', 'pos.sendKitchen': 'சமையலறைக்கு அனுப்பு', 'pos.waiting': 'காசாளருக்காக காத்திருக்கிறது', 'pos.subtotal': 'துணை மொத்தம்', 'pos.service': 'சேவைக் கட்டணம்', 'pos.vat': 'VAT', 'pos.incl': 'உட்பட', 'pos.discount': 'தள்ளுபடி', 'pos.byob': 'BYOB பாட்டில்கள்', 'pos.each': 'ஒவ்வொன்றும்', 'pos.total': 'மொத்தம்', 'pos.tip': 'டிப்', 'pos.customerPays': 'வாடிக்கையாளர் செலுத்துவது', 'pos.payMethod': 'கட்டண முறை', 'pos.cash': 'பணம்', 'pos.card': 'கார்டு', 'pos.mobile': 'QR / மொபைல்', 'pos.bank': 'வங்கி', 'pos.cashGiven': 'பெற்ற பணம்', 'pos.change': 'மீதம்', 'pos.exact': 'சரியாக', 'pos.ref': 'குறிப்பு / அனுமதி எண்', 'pos.optional': 'விருப்பம்', 'pos.scanPay': 'செலுத்த ஸ்கேன் செய்யுங்கள்', 'pos.settle': 'செலுத்தி முடி', 'pos.split': 'பில் பிரி', 'pos.splitEq': 'சமமாகப் பிரி', 'pos.splitCustom': 'தனிப்பயன் பிரிவு', 'pos.print': 'ரசீது அச்சிடு', 'pos.viewOrder': 'ஆர்டரைப் பார்', 'pos.items': 'பொருட்கள்', 'pos.order': 'ஆர்டர்', 'pos.table': 'மேசை',
    'dash.morning': 'காலை வணக்கம்', 'dash.afternoon': 'மதிய வணக்கம்', 'dash.evening': 'மாலை வணக்கம்', 'dash.overview': 'இன்றைய நிலவரம் இதோ', 'dash.newOrder': 'புதிய ஆர்டர்', 'dash.refresh': 'புதுப்பி', 'dash.revenue': 'இன்றைய வருமானம்', 'dash.orders': 'இன்றைய ஆர்டர்கள்', 'dash.avg': 'சராசரி ஆர்டர்', 'dash.rooms': 'நிரம்பிய அறைகள்', 'dash.customers': 'வாடிக்கையாளர்கள்', 'dash.vsYesterday': 'நேற்றுடன் ஒப்பிடுகையில்', 'dash.live': 'நேரலை நிலை', 'dash.active': 'செயலில்', 'dash.cooking': 'சமைக்கப்படுகிறது', 'dash.ready': 'தயார்', 'dash.waiting': 'காத்திருப்பு', 'dash.billed': 'பில் செய்தவை', 'dash.top': 'இன்று அதிகம் விற்றவை', 'dash.noSales': 'இன்று இன்னும் விற்பனை இல்லை', 'dash.recent': 'சமீபத்திய ஆர்டர்கள்', 'dash.viewAll': 'அனைத்தும்', 'dash.noOrders': 'இன்று இன்னும் ஆர்டர்கள் இல்லை', 'dash.week': 'கடந்த 7 நாட்கள்', 'dash.lowStock': 'குறைந்து வருகிறது', 'dash.items': 'பொருட்கள்', 'dash.quick': 'விரைவு அணுகல்', 'dash.loading': 'ஏற்றுகிறது…', 'dash.offlineNote': 'ஆஃப்லைன் — இந்த சாதனத்தில் சேமித்த தரவு', 'dash.order': 'ஆர்டர்', 'dash.amount': 'தொகை', 'dash.status': 'நிலை', 'dash.time': 'நேரம்', 'dash.sold': 'விற்பனை',
  },
}

const KEY = 'smartbiz-lang'
let current = 'en'
try { const s = localStorage.getItem(KEY); if (DICT[s]) current = s } catch {}
const listeners = new Set()
const apply = () => { try { document.documentElement.lang = current } catch {} }
apply()

export function setLang(code) {
  if (!DICT[code]) return
  current = code
  try { localStorage.setItem(KEY, code) } catch {}
  apply()
  listeners.forEach(fn => fn())
}
export const getLang = () => current

// Use inside any component:  const { t, lang, setLang } = useI18n()
export function useI18n() {
  const lang = useSyncExternalStore(
    cb => { listeners.add(cb); return () => listeners.delete(cb) },
    () => current
  )
  const t = (key) => DICT[lang]?.[key] ?? DICT.en[key] ?? key
  return { t, lang, setLang }
}
