import type { Finding, Severity } from '../types'
import type { Capture } from '../../content-script/targets'

export function checkSeo(capture: Capture): Finding[] {
  const output: Finding[] = []
  function rule(
    bad: boolean,
    severity: Severity,
    issue: string,
    pass: string,
    description: string,
    fix: string,
    nodes: Element[],
    fallback: string,
  ) {
    output.push({
      category: 'SEO',
      severity: bad ? severity : 'passed',
      title: bad ? issue : pass,
      description,
      fix: bad ? fix : '',
      targets: nodes.length ? nodes.map((n) => capture(n)) : [{ label: fallback }],
    })
  }
  function metadata(selector: string, label: string, read: (node: Element) => string) {
    const nodes = Array.from(document.head.querySelectorAll(selector))
    const hasContent = nodes.some((n) => read(n).trim())
    rule(
      !hasContent,
      'critical',
      'Missing ' + label,
      'Page has a ' + label,
      hasContent
        ? 'The document head contains a non-empty ' + label + '.'
        : 'The document head has no non-empty ' + label + '.',
      selector === 'title'
        ? 'Add one <title> inside <head> that names this page, for example <title>Contact | Your business</title>.'
        : 'Add <meta name="description" content="…"> inside <head>. Replace the placeholder with a short summary specific to this page.',
      hasContent ? nodes : nodes.filter((n) => !read(n).trim()),
      selector,
    )
    if (nodes.length > 1)
      rule(
        true,
        'warning',
        'Duplicate ' + label,
        '',
        nodes.length + ' matching elements appear in the head.',
        'Keep one canonical ' + label + ' and remove the duplicates.',
        nodes,
        selector,
      )
  }
  metadata('title', 'title', (n) => n.textContent || '')
  metadata('meta[name="description" i]', 'meta description', (n) => n.getAttribute('content') || '')
  const viewport = document.querySelector('head meta[name="viewport" i]')
  const hasViewport = !!viewport?.getAttribute('content')?.trim()
  rule(
    !hasViewport,
    'warning',
    'Missing viewport metadata',
    'Viewport is configured',
    hasViewport ? 'The viewport is configured.' : 'Mobile viewport settings are missing.',
    'Add a viewport meta tag with width=device-width, initial-scale=1.',
    [],
    'meta[name="viewport"]',
  )
  const headings = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')]
  const primary = headings.filter((h) => h.localName === 'h1')
  rule(
    primary.length !== 1,
    'warning',
    primary.length ? 'Multiple primary headings' : 'Missing primary heading',
    'One primary heading',
    primary.length + ' H1 headings found.',
    'Use one H1 to introduce the page topic.',
    primary,
    'h1',
  )
  const skipped = headings.filter(
    (h, i) => i > 0 && Number(h.localName[1]) > Number(headings[i - 1].localName[1]) + 1,
  )
  rule(
    !!skipped.length,
    'warning',
    'Skipped heading levels',
    'Heading levels are sequential',
    skipped.length + ' headings skip a level.',
    'If an H3 introduces a section directly under an H1, change it to H2. Use CSS to preserve its visual size.',
    skipped,
    'h1–h6',
  )
  const images = [...document.querySelectorAll('img:not([alt])')]
  rule(
    !!images.length,
    'critical',
    'Images missing alt text',
    'Images have alt attributes',
    images.length + ' images lack an alt attribute.',
    'Describe meaningful images. Give decorative images an empty alt attribute.',
    images,
    'img',
  )
  for (const property of ['og:title', 'og:description', 'og:type', 'og:url', 'og:image']) {
    const present = [...document.head.querySelectorAll('meta[property="' + property + '"]')].some(
      (n) => n.getAttribute('content')?.trim(),
    )
    rule(
      !present,
      'warning',
      'Missing ' + property,
      property + ' is present',
      'Open Graph metadata controls how shared links appear.',
      'Add a meta element with property="' + property + '" and a relevant content value.',
      [],
      'meta[property="' + property + '"]',
    )
  }
  rule(
    !document.documentElement.lang.trim(),
    'warning',
    'Missing page language',
    'Page language is declared',
    document.documentElement.lang.trim()
      ? 'A document language is declared.'
      : 'The root HTML element has no language.',
    'Set the lang attribute on the HTML element, for example lang="en".',
    [document.documentElement],
    'html',
  )
  return output
}
