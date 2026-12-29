import { privateDestination, reportUrl } from '../privacy'
import type { Capture } from '../../content-script/targets'
import type { Finding, LinkGroup, LinkResult } from '../types'

/** Group anchors that share an HTTP destination so one request can supply the result for every matching element. */
export function collectLinks(capture: Capture) {
  const groups = new Map<string, LinkGroup>()
  const others: Finding[] = []
  for (const anchor of document.querySelectorAll<HTMLAnchorElement>('a[href]')) {
    const raw = anchor.getAttribute('href') || ''
    let url: URL
    try {
      url = new URL(raw, document.baseURI)
    } catch {
      others.push({
        category: 'Links',
        title: 'Malformed link',
        description: 'The href could not be parsed.',
        severity: 'critical',
        fix: 'Replace this href with a valid URL.',
        targets: [capture(anchor)],
      })
      continue
    }
    if (!['http:', 'https:'].includes(url.protocol)) {
      others.push({
        category: 'Links',
        title: 'Non-HTTP link',
        description: 'This scheme does not support HTTP HEAD.',
        severity: 'info',
        fix: '',
        targets: [capture(anchor)],
      })
      continue
    }
    if (privateDestination(url)) {
      others.push(
        linkFinding(
          { url: reportUrl(url.href), targets: [capture(anchor)] },
          { status: 'Blocked', detail: 'Private or action URL skipped.', fix: 'Review the destination in the page editor. For an action link, verify the intended flow with a test account before changing its href.' },
        ),
      )
      continue
    }
    url.hash = ''
    let group = groups.get(url.href)
    if (!group) {
      group = { url: url.href, targets: [] }
      groups.set(url.href, group)
    }
    group.targets.push(capture(anchor))
  }
  return { links: [...groups.values()], findings: others }
}
export function linkFinding(group: LinkGroup, result: LinkResult): Finding {
  const fixes = {
    Valid: '',
    Redirect: 'Check where the redirect ends. If the move is permanent, update the anchor’s href to the final URL and run the audit again.',
    Broken: 'Correct or remove the broken destination.',
    Blocked: 'Open the link manually to verify availability and HEAD support.',
  }
  return {
    category: 'Links',
    status: result.status,
    title: result.status + ' link',
    description: group.url + '\n' + result.detail,
    severity:
      result.status === 'Valid' ? 'passed' : result.status === 'Broken' ? 'critical' : 'warning',
    fix: result.fix ?? fixes[result.status],
    targets: group.targets,
  }
}
