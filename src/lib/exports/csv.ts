import type { Report } from '../types'

export function filename(report: Report) {
  const host = (new URL(report.url).hostname || 'local-page').replace(/[^a-z0-9.-]/gi, '-')
  return 'sitecheck-' + host + '-' + new Date(report.date).toISOString().replace(/[:.]/g, '-')
}
export function downloadCsv(report: Report) {
  const rows = [
    [
      'Page',
      'Scan date',
      'Score',
      'Category',
      'Severity',
      'Impact',
      'Link status',
      'Title',
      'Description',
      'Affected element',
      'How to fix',
    ],
  ]
  for (const f of report.findings) {
    for (const target of f.targets.length ? f.targets : [{ label: '' }]) {
      rows.push([
        report.url,
        new Date(report.date).toISOString(),
        String(report.score),
        f.category,
        f.severity,
        f.impact || '',
        f.status || '',
        f.title,
        f.description,
        target.label,
        f.fix,
      ])
    }
  }
  // Quote CSV fields and neutralize spreadsheet formulas in untrusted page content.
  function escape(value: string) {
    const safe = /^[\s\uFEFF]*[=+@-]|^[\t\r\n]/.test(value) ? "'" + value : value
    return '"' + safe.replaceAll('"', '""') + '"'
  }
  const blob = new Blob(['\uFEFF', rows.map((row) => row.map(escape).join(',')).join('\r\n')], {
    type: 'text/csv;charset=utf-8',
  })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename(report) + '.csv'
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
