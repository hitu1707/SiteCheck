import { reportUrl } from '../lib/privacy'
import { checkSeo } from '../lib/checks/seo'
import { checkAccessibility } from '../lib/checks/accessibility'
import { collectLinks } from '../lib/checks/links'
import { snapshot } from '../lib/checks/performance'
import type { PageScan } from '../lib/types'
import { Targets } from './targets'
import { clearHighlight, highlight } from './highlight'

let last: { id: string; url: string; targets: Targets; links: string[] } | undefined
let revision = 0
/** Invalidate in-flight reads so erasing history also prevents them from restoring DOM references. */
export function forget() {
  revision++
  last = undefined
  clearHighlight()
}
let pending: Promise<PageScan> | undefined
/** Share one in-flight DOM audit across overlapping requests, including the asynchronous axe run. */
export function scan(url: string) {
  if (url !== location.href) throw new Error('The page changed. Run the audit on the current page.')
  if (!pending)
    pending = readPage(url).finally(() => {
      pending = undefined
    })
  return pending
}
/** Keep DOM targets and full link destinations in this document. The panel receives target keys and origins. */
async function readPage(url: string): Promise<PageScan> {
  const startRevision = revision
  if (document.readyState === 'loading')
    await new Promise<void>((resolve) =>
      document.addEventListener('DOMContentLoaded', () => resolve(), { once: true }),
    )
  clearHighlight()
  const targets = new Targets()
  const id =
    crypto.randomUUID?.() || Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-')
  const perf = snapshot()
  const links = collectLinks(targets.capture)
  const seo = checkSeo(targets.capture)
  const accessibility = await checkAccessibility(targets.capture)
  if (startRevision !== revision || url !== location.href)
    throw new Error('The page navigated during the audit. Run a new audit.')
  last = { id, url, targets, links: links.links.map((g) => g.url) }
  return {
    id,
    url: reportUrl(url),
    title: '',
    date: Date.now(),
    performance: perf.performance,
    links: links.links.map((g) => ({ url: reportUrl(g.url), targets: g.targets })),
    findings: [...seo, ...accessibility, ...links.findings, ...perf.findings],
  }
}
export function showTarget(id: string, key: number, warning: boolean) {
  if (!last || last.id !== id || last.url !== location.href)
    throw new Error(
      'This report belongs to an earlier page state. Run a new audit to highlight elements.',
    )
  return highlight(last.targets.get(key), warning)
}

// Only destinations extracted by this scan may reach the privileged HEAD transport.
export function linkBatch(id: string, start: number) {
  if (
    !last ||
    last.id !== id ||
    last.url !== location.href ||
    !Number.isInteger(start) ||
    start < 0 ||
    start >= 120
  )
    throw new Error('Invalid or expired link batch.')
  return { origin: location.origin, urls: last.links.slice(start, start + 6) }
}
