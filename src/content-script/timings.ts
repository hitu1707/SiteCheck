import { reportUrl } from '../lib/privacy'
import type { Snapshot } from '../lib/types'

type Timing = PerformanceResourceTiming & { renderBlockingStatus?: string }
type Resources = Pick<Snapshot, 'requests' | 'bytes' | 'opaque' | 'largest' | 'blocking'>
const empty = (): Resources => ({ requests: 0, bytes: 0, opaque: 0, largest: [], blocking: [] })
const observed = empty()
let observer: PerformanceObserver | undefined

function collect(summary: Resources, entries: PerformanceEntry[]) {
  for (const entry of entries) {
    const resource = entry as Timing
    if (/^(?:chrome|moz)-extension:/.test(resource.name)) continue
    summary.requests++
    summary.bytes += resource.transferSize
    if (resource.transferSize === 0) summary.opaque++
    if (resource.renderBlockingStatus === 'blocking')
      summary.blocking.push(reportUrl(resource.name))
    const isAsset =
      ['img', 'image', 'script'].includes(resource.initiatorType) ||
      /\.(?:m?js|avif|webp|jpe?g|png|svg|gif)(?:[?#]|$)/i.test(resource.name)
    if (isAsset) {
      summary.largest.push({ url: reportUrl(resource.name), bytes: resource.transferSize })
      summary.largest.sort((a, b) => b.bytes - a.bytes)
      if (summary.largest.length > 5) summary.largest.pop()
    }
  }
}

// Observe early so a long-lived page can outgrow the browser's resource timing buffer.
// Retain counts and the five largest entries instead of keeping every resource object.
export function observeTimings() {
  if (!globalThis.PerformanceObserver?.supportedEntryTypes.includes('resource')) return
  observer = new PerformanceObserver((list) => collect(observed, list.getEntries()))
  observer.observe({ type: 'resource', buffered: true })
}
export function resourceSnapshot(): Resources {
  if (observer) {
    collect(observed, observer.takeRecords())
    return { ...observed, largest: [...observed.largest], blocking: [...observed.blocking] }
  }
  const summary = empty()
  collect(summary, performance.getEntriesByType('resource'))
  return summary
}

export function resetObservedTimings() {
  observer?.takeRecords()
  Object.assign(observed, empty())
}
