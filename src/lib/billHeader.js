// src/lib/billHeader.js — the business details printed at the top of every bill
export const contactLines = t => [t?.address, t?.phone && `Tel: ${t.phone}`, t?.email, t?.website].filter(Boolean)
export const thankYou = t => t?.receipt_footer || 'Thank you! Come again.'
