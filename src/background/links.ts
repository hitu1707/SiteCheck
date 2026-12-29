import { privateDestination } from '../lib/privacy'
import type { LinkResult } from '../lib/types'

const running = new Set<AbortController>()
export function cancelLinkChecks() {
  for (const controller of running) controller.abort()
}
let recent: number[] = []

// Only the audited origin gets automatic checks. Explicit cross-site checks use public HTTPS names.
function publicName(url: URL) {
  const h = url.hostname.toLowerCase().replace(/\.$/, '')
  return (
    url.protocol === 'https:' &&
    h.includes('.') &&
    !/^[\d.]+$/.test(h) &&
    !h.includes(':') &&
    !/\.(?:localhost|local|internal|test|lan|home|invalid|arpa)$/.test(h)
  )
}
/** Probe an eligible destination without cookies or a referrer. An inconclusive HEAD response is reported as blocked. */
export async function checkLink(
  raw: string,
  origin: string,
  external: boolean,
): Promise<LinkResult> {
  const result = (status: LinkResult['status'], detail: string, fix?: string) => ({ status, detail, fix })
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return result('Broken', 'Invalid URL')
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password)
    return result('Blocked', 'Unsupported or credential-bearing URL')
  if (privateDestination(url)) return result('Blocked', 'Private or action URL skipped.')
  if (url.origin !== origin && (!external || !publicName(url)))
    return result('Blocked', 'Cross-site destination skipped by privacy settings.', 'Verify the destination manually. For eligible public HTTPS links, enable external link checks and run a manual audit.')
  const now = Date.now()
  recent = recent.filter((time) => time > now - 60000)
  if (running.size >= 6 || recent.length >= 120)
    return result('Blocked', 'Link request budget reached.', 'Wait a minute before running another audit, or check this destination individually.')
  recent.push(now)
  const controller = new AbortController()
  running.add(controller)
  const timeout = setTimeout(() => controller.abort(), 8000)
  try {
    const response = await fetch(url, {
      method: 'HEAD',
      credentials: 'omit',
      redirect: 'manual',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
      signal: controller.signal,
    })
    const code = response.status
    // Fetch deliberately hides the status and Location of a manual redirect.
    if (response.type === 'opaqueredirect' || [301, 302, 303, 307, 308].includes(code))
      return result('Redirect', code ? 'HTTP ' + code : 'HTTP redirect (status hidden by browser)')
    if (response.ok) return result('Valid', 'HTTP ' + code)
    if ([401, 403, 407].includes(code))
      return result('Blocked', 'HEAD unavailable · HTTP ' + code, 'Verify access using the intended user account. If this page should be public, check the destination’s access settings.')
    if (code === 429)
      return result('Blocked', 'HEAD unavailable · HTTP 429', 'Wait for the destination’s rate limit to reset before checking again.')
    if ([405, 408, 501].includes(code) || !code)
      return result('Blocked', 'HEAD unavailable · HTTP ' + code)
    if (code === 404 || code === 410)
      return result('Broken', 'HTTP ' + code, 'Find the replacement page and update the anchor’s href. If the destination was retired without a replacement, remove the link.')
    if (code >= 500)
      return result('Broken', 'HTTP ' + code, 'Retry the destination. If the error persists, ask its owner to restore the page or link to a working alternative.')
    if (code >= 400) return result('Broken', 'HTTP ' + code)
    return result('Blocked', 'Unexpected HEAD response · HTTP ' + code)
  } catch {
    return result(
      'Blocked',
      controller.signal.aborted ? 'Timed out after 8 seconds' : 'Network or browser access error',
    )
  } finally {
    running.delete(controller)
    clearTimeout(timeout)
  }
}
