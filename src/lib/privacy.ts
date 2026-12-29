// Persist only the origin. Paths, fragments, credentials and queries can identify people.
export function reportUrl(raw: string): string {
  try {
    const url = new URL(raw)
    if (url.protocol === 'http:' || url.protocol === 'https:') return url.origin + '/'
  } catch {
    /* Unsupported or malformed resource. */
  }
  return 'file:///'
}

const publicTags = new Set(
  (
    'a area article aside audio body button canvas caption code dd details dialog div dl dt ' +
    'fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header html iframe img input label legend li link main ' +
    'meta nav ol option p section select span summary svg table tbody td textarea th thead title tr ul video'
  ).split(' '),
)

export function elementLabel(node: Element) {
  // Page-defined custom element names can contain arbitrary data.
  return publicTags.has(node.localName) ? node.localName : 'element'
}

export function privateDestination(url: URL) {
  return Boolean(
    url.username ||
    url.password ||
    url.search ||
    /(?:reset|invite|token|magic-link|unsubscribe|logout|verify)(?:[/.=_-]|$)/i.test(url.pathname),
  )
}
