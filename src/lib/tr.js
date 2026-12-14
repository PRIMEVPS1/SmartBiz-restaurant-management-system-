// src/lib/tr.js — tiny inline translator for pages: const { L } = useTr();  L('English', 'සිංහල', 'தமிழ்')
import { useI18n } from './i18n'
export function useTr() {
  const { lang } = useI18n()
  const L = (en, si, ta) => (lang === 'si' ? (si || en) : lang === 'ta' ? (ta || en) : en)
  return { L, lang }
}
