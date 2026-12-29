import { jsPDF } from 'jspdf'
import { categories, size, summarize, type Report } from '../types'
import { filename } from './csv'

export function downloadPdf(report: Report) {
  const pdf = new jsPDF({ compress: true })
  pdf.setProperties({ title: 'SiteCheck audit · ' + report.url, creator: 'SiteCheck' })
  let y = 0
  function header() {
    pdf.setFillColor(23, 53, 46)
    pdf.rect(0, 0, 210, 24, 'F')
    pdf.setTextColor(255)
    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(16)
    pdf.text('SiteCheck', 16, 15)
    pdf.setFontSize(9)
    pdf.text('WEBSITE AUDIT REPORT', 194, 15, { align: 'right' })
    y = 34
  }
  function room(space: number) {
    if (y + space > 278) {
      pdf.addPage()
      header()
    }
  }
  function line(content: string, fontSize = 10, bold = false) {
    const style = () => {
      pdf.setFont('helvetica', bold ? 'bold' : 'normal')
      pdf.setFontSize(fontSize)
      pdf.setTextColor(32, 48, 43)
    }
    style()
    const lines: string[] = pdf.splitTextToSize(
      content.replace(/[\u0000-\u0008\u000b-\u001f]/g, ' '),
      178,
    )
    for (const text of lines) {
      const height = fontSize * 0.48
      room(height)
      style()
      pdf.text(text, 16, y)
      y += height
    }
    y += 1.4
  }
  header()
  line(report.title || 'Website audit', 19, true)
  line(report.url)
  line(new Date(report.date).toLocaleString())
  const counts = summarize(report.findings)
  line(
    'Score ' +
      report.score +
      '/100   |   Critical ' +
      counts.critical +
      '   |   Warning ' +
      counts.warning +
      '   |   Passed ' +
      counts.passed,
    12,
    true,
  )
  for (const category of categories) {
    room(25)
    y += 5
    line(category, 15, true)
    if (category === 'Performance') {
      const p = report.performance
      line('Recorded requests: ' + p.requests + '   |   Observed transfer: ' + size(p.bytes))
      line('Largest recorded images and scripts', 10, true)
      p.largest.forEach((r) => line(size(r.bytes) + '   ' + r.url))
      line(
        p.opaque +
          ' resources reported zero transfer bytes. Cached or restricted timings can affect totals.',
      )
    }
    const group = report.findings.filter((f) => f.category === category)
    if (!group.length) line('No applicable checks.')
    for (const f of group) {
      room(16)
      line('[' + (f.impact || f.severity).toUpperCase() + ']  ' + f.title, 11, true)
      line(f.description)
      if (f.fix) line('Recommended fix: ' + f.fix)
      for (const target of f.targets) line('Element: ' + target.label, 9)
      y += 2
    }
  }
  const pages = pdf.getNumberOfPages()
  for (let i = 1; i <= pages; i++) {
    pdf.setPage(i)
    pdf.setFontSize(9)
    pdf.setTextColor(90)
    pdf.text(i + ' / ' + pages, 194, 288, { align: 'right' })
  }
  pdf.save(filename(report) + '.pdf')
}
