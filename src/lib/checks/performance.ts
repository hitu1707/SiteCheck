import type { Finding, Snapshot } from '../types'
import { size } from '../types'
import { resourceSnapshot } from '../../content-script/timings'

export function snapshot(): { performance: Snapshot; findings: Finding[] } {
  const nav = performance.getEntriesByType('navigation')[0] as
    PerformanceNavigationTiming | undefined
  const resources = resourceSnapshot()
  const { blocking } = resources
  const bytes = resources.bytes + (nav?.transferSize || 0)
  const data: Snapshot = {
    ...resources,
    dcl: nav?.domContentLoadedEventEnd ? Math.round(nav.domContentLoadedEventEnd) : null,
    bytes,
    requests: resources.requests + (nav ? 1 : 0),
    blockingSupported: 'renderBlockingStatus' in PerformanceResourceTiming.prototype,
  }
  const findings: Finding[] = []
  function add(
    severity: Finding['severity'],
    title: string,
    description: string,
    fix = '',
    targets: string[] = [],
  ) {
    findings.push({
      category: 'Performance',
      severity,
      title,
      description,
      fix,
      targets: targets.map((label) => ({ label })),
    })
  }
  add(
    data.dcl === null ? 'info' : data.dcl > 2500 ? 'warning' : 'passed',
    'DOMContentLoaded',
    data.dcl === null
      ? 'The event had not finished at scan time.'
      : data.dcl + ' ms from navigation start.',
    data.dcl !== null && data.dcl > 2500
      ? 'Record a reload in the browser Performance panel. Check which scripts run before DOMContentLoaded, then defer nonessential classic scripts or move expensive initialization until after the page is usable.'
      : '',
  )
  add(
    bytes > 2097152 ? 'warning' : 'info',
    'Observed page transfer',
    size(bytes) + ' across ' + data.requests + ' recorded requests.',
    bytes > 2097152 ? 'Sort the Network panel by transferred size on a fresh load. Serve large images at their displayed dimensions and load optional JavaScript only when needed. Reload and compare the transfer total.' : '',
  )
  add(
    blocking.length ? 'warning' : data.blockingSupported ? 'passed' : 'info',
    'Render-blocking resources',
    data.blockingSupported
      ? blocking.length + ' recorded resources blocked rendering.'
      : 'This browser does not expose render-blocking status.',
    blocking.length ? 'Inspect the blocking scripts and stylesheets in the Network waterfall. Defer nonessential classic scripts and move styles for later views into separate files. Keep styles needed for the initial view available.' : '',
    blocking,
  )
  return { performance: data, findings }
}
