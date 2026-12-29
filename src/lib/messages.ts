import type { HistoryItem, LinkResult, PageScan, Report } from './types'

export type PanelRequest =
  | { type: 'scan'; tabId: number; url: string }
  | { type: 'links'; tabId: number; id: string; start: number; external: boolean }
  | { type: 'highlight'; tabId: number; id: string; key: number; warning: boolean }
  | { type: 'clear'; tabId: number }
  | { type: 'save'; report: Report; generation: string }
  | { type: 'history' }
  | { type: 'report'; id: string }
  | { type: 'erase' }
export type ContentRequest =
  | { type: 'sitecheck:ping' }
  | { type: 'sitecheck:forget' }
  | { type: 'sitecheck:links'; id: string; start: number }
  | { type: 'sitecheck:scan'; url: string }
  | { type: 'sitecheck:clear' }
  | { type: 'sitecheck:highlight'; id: string; key: number; warning: boolean }
export type Reply<T> = { ok: true; value: T } | { ok: false; error: string }
type Output<R extends PanelRequest> = R['type'] extends 'scan'
  ? PageScan & { generation: string }
  : R['type'] extends 'links'
    ? LinkResult[]
    : R['type'] extends 'history'
      ? HistoryItem[]
      : R['type'] extends 'report'
        ? Report
        : R['type'] extends 'save'
          ? string
          : boolean

export function errorText(e: unknown) {
  if (
    e instanceof Error &&
    /^SiteCheck could not complete this action\. Reference [a-f0-9-]{36}\.$/.test(e.message)
  )
    return e.message
  // getRandomValues is available on HTTP pages as well as extension pages.
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  const reference = [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join('-')
  return 'SiteCheck could not complete this action. Reference ' + reference + '.'
}
/** Return true from the Chrome message listener to keep its reply channel open until the work settles. */
export function respond<T>(work: Promise<T>, send: (response: Reply<T>) => void) {
  work.then(
    (value) => send({ ok: true, value }),
    (err) => send({ ok: false, error: errorText(err) }),
  )
  return true
}
export async function request<R extends PanelRequest>(message: R): Promise<Output<R>> {
  const reply: Reply<Output<R>> = await chrome.runtime.sendMessage(message)
  if (!reply?.ok) throw new Error(reply?.error || 'SiteCheck could not reach the service worker.')
  return reply.value
}
