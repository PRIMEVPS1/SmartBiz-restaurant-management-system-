// src/lib/reportExport.js — CSV / Excel (.xlsx) / PDF export of a built report.  meta = { tenant, title, period, generated }
import { toTable } from './reportEngine'

const safe = s => String(s || '').replace(/[^a-z0-9]+/gi, '_').replace(/^_+|_+$/g, '')
export const fileBase = (meta, id) => `${safe(meta.tenant) || 'smartbiz'}_${id}_${safe(meta.period)}`

function download(blob, name) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

export function exportCSV(report, meta, id) {
  const t = toTable(report, true)
  const esc = v => { const s = String(v ?? ''); return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }
  const lines = [[meta.tenant], [meta.title], [meta.period], [], t.head, ...t.body, ...(t.foot ? [t.foot] : [])].map(r => r.map(esc).join(','))
  download(new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }), fileBase(meta, id) + '.csv')
}

export async function exportXLSX(report, meta, id) {
  const XLSX = await import('xlsx')
  const t = toTable(report, true)
  const aoa = [[meta.tenant], [meta.title], [meta.period], [], t.head, ...t.body, ...(t.foot ? [t.foot] : [])]
  const ws = XLSX.utils.aoa_to_sheet(aoa)
  ws['!cols'] = t.head.map((h, i) => ({ wch: Math.min(44, Math.max(String(h).length, ...t.body.map(r => String(r[i] ?? '').length)) + 2) }))
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, String(meta.title).replace(/[:\\/?*[\]]/g, ' ').slice(0, 31) || 'Report')
  XLSX.writeFile(wb, fileBase(meta, id) + '.xlsx')
}

// the built-in PDF fonts cannot draw Sinhala / Tamil — such characters become "?" (use Print → Save as PDF for those names)
const latin = s => String(s ?? '').replace(/[\u2013\u2014]/g, '-').replace(/[^\u0020-\u00FF]/g, '?')

export async function exportPDF(report, meta, id) {
  const { jsPDF } = await import('jspdf')
  const autoTable = (await import('jspdf-autotable')).default
  const t = toTable(report)
  const landscape = t.head.length > 7
  const doc = new jsPDF({ orientation: landscape ? 'landscape' : 'portrait', unit: 'pt', format: 'a4' })
  const W = doc.internal.pageSize.getWidth()
  doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.text(latin(meta.tenant), 40, 42)
  doc.setFontSize(12); doc.text(latin(meta.title), 40, 62)
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(90)
  doc.text(latin(`Period: ${meta.period}`), 40, 78); doc.text(latin(`Generated: ${meta.generated}`), W - 40, 78, { align: 'right' })
  doc.setTextColor(0)
  let y = 92
  if (report.summary && report.summary.length) {
    doc.setFontSize(9)
    doc.text(latin(report.summary.map(s => `${s.label}: ${s.type === 'money' ? 'Rs. ' : ''}${typeof s.value === 'number' ? s.value.toLocaleString('en-US', { maximumFractionDigits: 2 }) : s.value}`).join('    |    ')), 40, y)
    y += 12
  }
  const colStyles = {}; t.align.forEach((a, i) => { if (a === 'right') colStyles[i] = { halign: 'right' } })
  autoTable(doc, {
    head: [t.head.map(latin)], body: t.body.map(r => r.map(latin)), foot: t.foot ? [t.foot.map(latin)] : undefined,
    startY: y + 6, margin: { left: 40, right: 40 }, styles: { fontSize: landscape ? 7.5 : 8.5, cellPadding: 3.5, overflow: 'linebreak' },
    headStyles: { fillColor: [15, 23, 42], textColor: 255 }, footStyles: { fillColor: [226, 232, 240], textColor: 20, fontStyle: 'bold' },
    columnStyles: colStyles, showFoot: 'lastPage',
    didDrawPage: d => {
      doc.setFontSize(8); doc.setTextColor(120)
      doc.text('Powered by SmartBiz', 40, doc.internal.pageSize.getHeight() - 20)
      doc.text(`Page ${d.pageNumber}`, W - 40, doc.internal.pageSize.getHeight() - 20, { align: 'right' })
      doc.setTextColor(0)
    },
  })
  doc.save(fileBase(meta, id) + '.pdf')
}
