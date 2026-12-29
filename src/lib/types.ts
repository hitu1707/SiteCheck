export const categories = ['SEO', 'Accessibility', 'Links', 'Performance'] as const
export type Category = (typeof categories)[number]
export type Severity = 'critical' | 'warning' | 'passed' | 'info'
export type Impact = 'critical' | 'serious' | 'moderate' | 'minor'
export interface Target {
  label: string
  key?: number
}
export interface Finding {
  category: Category
  title: string
  description: string
  fix: string
  severity: Severity
  targets: Target[]
  impact?: Impact
  status?: string
}
export interface LinkGroup {
  url: string
  targets: Target[]
}
export interface Snapshot {
  dcl: number | null
  bytes: number
  requests: number
  opaque: number
  largest: { url: string; bytes: number }[]
  blocking: string[]
  blockingSupported: boolean
}
export interface PageScan {
  id: string
  url: string
  title: string
  date: number
  findings: Finding[]
  links: LinkGroup[]
  performance: Snapshot
}
export interface Report extends Omit<PageScan, 'links'> {
  tabId: number
  score: number
}
export type HistoryItem = Pick<Report, 'id' | 'url' | 'score' | 'date'>
export type LinkResult = {
  status: 'Valid' | 'Redirect' | 'Broken' | 'Blocked'
  detail: string
  fix?: string
}
export function summarize(findings: Finding[]) {
  const totals = { critical: 0, warning: 0, passed: 0, info: 0 }
  findings.forEach((finding) => totals[finding.severity]++)
  return totals
}
/** Score each finding once regardless of its element count. Warnings earn half credit and informational rows are excluded. */
export function score(findings: Finding[]) {
  const { critical, warning, passed } = summarize(findings)
  const total = critical + warning + passed
  return total ? Math.round((100 * (passed + warning * 0.5)) / total) : 0
}
export function size(bytes: number) {
  if (bytes < 1024) return bytes + ' B'
  return bytes < 1048576 ? (bytes / 1024).toFixed(1) + ' KB' : (bytes / 1048576).toFixed(2) + ' MB'
}
