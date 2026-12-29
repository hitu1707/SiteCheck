import { categories, type Report, type HistoryItem } from '../lib/types'
import { reportUrl } from '../lib/privacy'
import { accessibilityFixes } from '../lib/checks/accessibility-fixes'

const key = 'sitecheck.reports.v1'
export const generationKey = 'sitecheck.eraseGeneration'
type Entry = { id: string; gzip: string; summary?: HistoryItem }
let queue: Promise<unknown> = Promise.resolve()

/** Order history operations across panels. A failure reaches its caller while later jobs can still run. */
function serialized<T>(work: () => Promise<T>) {
  const job = queue.then(work)
  queue = job.catch(() => undefined)
  return job
}
async function unpack(entry: Entry): Promise<Report> {
  const bytes = Uint8Array.from(atob(entry.gzip), (c) => c.charCodeAt(0))
  const report = await new Response(
    new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')),
  ).json()
  return { ...report, tabId: -1 }
}
/** Omit live tab and element handles, and keep a small summary for listing history without decompression. */
async function pack(report: Report): Promise<Entry> {
  const { id, date, score, performance } = report
  const url = reportUrl(report.url)
  const stored = {
    id,
    url,
    title: '',
    date,
    score,
    performance,
    findings: report.findings.map((f) => ({
      category: f.category,
      severity: f.severity,
      impact: f.impact,
      status: f.status,
      title: f.title,
      description: f.description,
      fix: f.fix,
      targets: f.targets.map((t) => ({ label: t.label })),
    })),
  }
  const stream = new Blob([JSON.stringify(stored)])
    .stream()
    .pipeThrough(new CompressionStream('gzip'))
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer())
  let binary = ''
  for (let i = 0; i < bytes.length; i += 8192)
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return { id, gzip: btoa(binary), summary: { id, url, date, score } }
}
async function entries(): Promise<Entry[]> {
  const value = (await chrome.storage.local.get(key))[key]
  const all: Entry[] = Array.isArray(value) ? value : []
  if (all.every((e) => e.summary)) return all
  // Old free-text fields cannot be reliably scrubbed. Reconstruct from safe structural values.
  const migrated = await Promise.all(
    all.map(async (entry) => {
      if (entry.summary) return entry
      const old = await unpack(entry)
      const findings = old.findings
        .filter(
          (f) =>
            categories.includes(f.category) &&
            ['critical', 'warning', 'passed', 'info'].includes(f.severity),
        )
        .map((f) => ({
          category: f.category,
          severity: f.severity,
          title: f.category + ' check',
          description: 'Earlier audit. Run a new audit for detailed findings.',
          targets: [],
          fix: '',
        }))
      return pack({
        ...old,
        url: reportUrl(old.url),
        title: '',
        findings,
        performance: {
          ...old.performance,
          largest: old.performance.largest.map((r) => ({ bytes: r.bytes, url: reportUrl(r.url) })),
          blocking: old.performance.blocking.map(reportUrl),
        },
      })
    }),
  )
  await chrome.storage.local.set({ [key]: migrated })
  return migrated
}
export const history = () => serialized(async () => (await entries()).map((e) => e.summary!))
export const readReport = (id: string) =>
  serialized(async () => {
    const entry = (await entries()).find((e) => e.id === id)
    if (!entry) throw new Error('Report unavailable.')
    const report = await unpack(entry)
    for (const finding of report.findings) {
      if (finding.severity !== 'critical' && finding.severity !== 'warning') continue
      // Version 1.0.1 stored the axe rule ID inside its generic remediation text.
      const previousRule = finding.category === 'Accessibility'
        ? finding.fix?.match(/\(([\w-]+)\)\. Review the affected element against this rule\.$/)?.[1]
        : undefined
      if (previousRule && accessibilityFixes[previousRule]) finding.fix = accessibilityFixes[previousRule]
      if (!finding.fix) finding.fix = 'Run a new audit on this page to obtain a specific fix. This older report retains only the check category and severity.'
    }
    return report
  })
export async function generation(): Promise<string> {
  return String((await chrome.storage.local.get(generationKey))[generationKey] || '')
}
export function erase() {
  return serialized(async () => {
    await chrome.storage.local.set({
      [key]: [],
      'sitecheck.auto': false,
      [generationKey]: crypto.randomUUID(),
    })
    return true
  })
}
/** Compare the scan's starting generation inside the write queue so a late save cannot undo an erase. */
export function saveReport(report: Report, started: string): Promise<string> {
  return serialized(async () => {
    if (started !== (await generation())) throw new Error('Audit predates erasure.')
    const previous = await entries()
    const next = [await pack(report), ...previous.filter((r) => r.id !== report.id)].slice(0, 10)
    let removed = false
    while (next.length) {
      try {
        await chrome.storage.local.set({ [key]: next })
        return removed ? 'Older reports were removed to fit local storage.' : ''
      } catch (error) {
        if (!/quota/i.test(String(error))) throw error
        next.pop()
        removed = true
      }
    }
    throw new Error('Report exceeds storage capacity.')
  })
}
