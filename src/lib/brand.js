// src/lib/brand.js — SmartBiz's own links
// Paste the Google review link of "SmartBiz Software Solutions" here (Google Maps → your business → "Get more reviews" → copy link).
// While it is empty, the owner's "review our software" card stays hidden.
export const SMARTBIZ_REVIEW_URL = 'https://g.page/r/CVTpt5c2Dwb0EBM/review'

// The "Rate SmartBiz on Google" link inside the customer's feedback block only shows when SMARTBIZ_REVIEW_URL is set AND this is true.
// Keep it false while you test so QA never creates live Google reviews; the in-app feedback works either way.
export const SMARTBIZ_GOOGLE_LIVE = true
