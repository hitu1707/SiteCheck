import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import http from 'node:http'
import path from 'node:path'
import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { inflateSync } from 'node:zlib'
const requests = []
let headHadCredentials = false
const server = http.createServer((req, res) => {
  if (
    req.method === 'HEAD' &&
    (req.headers.cookie || req.headers.authorization || req.headers.referer)
  )
    headHadCredentials = true
  requests.push(req.method + ' ' + req.url)
  if (req.url === '/moved') {
    res.writeHead(302, { Location: '/ok' })
    res.end()
    return
  }
  if (req.url === '/missing') {
    res.writeHead(404)
    res.end()
    return
  }
  if (req.url === '/denied') {
    res.writeHead(403)
    res.end()
    return
  }
  if (req.url === '/pic.svg') {
    res.writeHead(200, { 'Content-Type': 'image/svg+xml' })
    res.end(
      '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="80" height="80" fill="pink"/></svg>',
    )
    return
  }
  res.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'",
  })
  res.end(
    '<!doctype html><html><head><title>private-fixture-marker</title><meta name="viewport" content="width=device-width"></head><body><main><h1>Audit fixture</h1><h3>Skipped level</h3><img src="/pic.svg"><button></button><a href="/ok" aria-label="private-fixture-marker">private-fixture-marker</a><a href="/private-fixture-marker?test=private-fixture-marker">Query</a><input type="password"><a href="/ok#again">Another</a><a href="/moved">Redirect</a><a href="/missing">Broken</a><a href="/denied">Blocked</a><a href="mailto:user@example.test">Contact</a></main></body></html>',
  )
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const url = 'http://127.0.0.1:' + server.address().port + '/'
const dist = path.resolve('dist')
const edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const executablePath =
  process.env.SITECHECK_BROWSER || (existsSync(edge) ? edge : chromium.executablePath())
let context
try {
  context = await chromium.launchPersistentContext('', {
    executablePath,
    headless: true,
    ignoreDefaultArgs: ['--disable-extensions'],
    args: [
      '--enable-unsafe-extension-debugging',
      '--disable-extensions-except=' + dist,
      '--load-extension=' + dist,
    ],
    viewport: { width: 400, height: 850 },
    timeout: 20000,
  })
  const fixture = context.pages()[0] || (await context.newPage())
  await fixture.goto(
    url + 'private-fixture-marker?example=private-fixture-marker#private-fixture-marker',
  )
  await fixture.evaluate(() => {
    document.querySelector('input[type=password]').value = 'private-fixture-marker'
    const link = document.createElement('a')
    link.href = location.origin.replace('127.0.0.1', 'localhost') + '/external-fixture'
    link.textContent = 'Cross-site fixture'
    document.body.append(link)
  })
  await context.addCookies([{ name: 'fixture', value: 'sentinel', url }])
  const cdp = await context.newCDPSession(fixture)
  let id = context.serviceWorkers()[0]?.url().split('/')[2]
  if (!id) {
    const installed = await cdp.send('Extensions.loadUnpacked', { path: dist })
    id = installed.id
  }
  const panel = await context.newPage()
  let panelError = false
  panel.on('pageerror', () => {
    panelError = true
  })
  await panel.goto('chrome-extension://' + id + '/sidepanel.html')
  const tabId = await panel.evaluate(async (url) => {
    const [t] = await chrome.tabs.query({ url: url + '*' })
    await chrome.tabs.update(t.id, { active: true })
    return t.id
  }, url)
  await panel.getByRole('button', { name: 'Run audit', exact: true }).click()
  await panel.getByText('Run again', { exact: true }).waitFor({ timeout: 45000 })

  async function history() {
    return panel.evaluate(async () => (await chrome.runtime.sendMessage({ type: 'history' })).value)
  }
  await panel.waitForFunction(
    async () => (await chrome.runtime.sendMessage({ type: 'history' })).value?.length > 0,
  )
  const [summary] = await history()
  assert.deepEqual(Object.keys(summary).sort(), ['date', 'id', 'score', 'url'])
  const report = await panel.evaluate(
    async (id) => (await chrome.runtime.sendMessage({ type: 'report', id })).value,
    summary.id,
  )
  assert.equal(report.tabId, -1)
  assert(
    !JSON.stringify(report).includes('private-fixture-marker'),
    'Report must exclude fixture personal data',
  )
  assert(!requests.some((r) => r.startsWith('HEAD /private-fixture-marker')))
  assert(!requests.includes('HEAD /external-fixture'))
  assert.equal(headHadCredentials, false)
  assert.equal(report.url, url)
  assert(report.findings.filter(f => ['critical', 'warning'].includes(f.severity)).every(f => f.fix.trim()))
  const missingPage = report.findings.find(f => f.status === 'Broken' && f.description.includes('404'))
  assert(missingPage?.fix.includes('replacement page'))
  const buttonFix = report.findings.find(f => f.category === 'Accessibility' && f.fix.includes('Close dialog'))?.fix
  assert(buttonFix, 'Icon-only buttons should receive a concrete naming example')
  await panel.getByText(/If an H3 introduces a section/).waitFor()
  for (const name of [
    'Missing meta description',
    'Images missing alt text',
    'Skipped heading levels',
    'Missing page language',
  ])
    assert(
      report.findings.some((f) => f.title === name && f.severity !== 'passed'),
      name,
    )
  for (const status of ['Valid', 'Broken', 'Redirect', 'Blocked'])
    assert(
      report.findings.some((f) => f.status === status),
      status,
    )
  assert.equal(requests.filter((r) => r === 'HEAD /ok').length, 1)
  assert(
    !requests.some((r) => r.startsWith('GET /assets/')),
    'Scanner assets must load from the extension origin',
  )
  assert(report.findings.some((f) => f.category === 'Accessibility' && f.impact))
  assert(report.performance.requests >= 2)
  assert(
    report.performance.largest.some((r) => r.url === url),
    'Resource origins must be retained without paths',
  )
  await panel.getByRole('button', { name: /Images missing alt text/ }).click()
  const overlay = fixture.locator('html > div[style*="2147483647"]')
  await overlay.waitFor({ state: 'attached' })
  await panel.getByRole('button', { name: /Skipped heading levels/ }).click()
  assert.equal(await overlay.count(), 1)
  await panel.getByRole('button', { name: /Missing meta description/ }).click()
  await overlay.waitFor({ state: 'detached' })
  await panel.getByRole('button', { name: 'h3', exact: true }).click()
  await overlay.waitFor({ state: 'attached' })
  await fixture.keyboard.press('Escape')
  await overlay.waitFor({ state: 'detached' })
  await panel.getByRole('button', { name: 'Accessibility', exact: true }).click()
  await panel.getByText(buttonFix, {exact:true}).waitFor()
  assert((await panel.locator('.impact-heading').count()) > 0)
  await panel.getByRole('button', { name: 'Performance', exact: true }).click()
  await panel.getByText('Largest images & scripts', { exact: true }).waitFor()
  for (const ext of ['csv', 'pdf']) {
    const downloadEvent = panel.waitForEvent('download')
    await panel.getByRole('button', { name: 'Download ' + ext.toUpperCase() }).click()
    const file = await downloadEvent
    const buf = await readFile(await file.path())
    if (ext === 'csv') assert(buf.toString().includes('For an icon-only button'))
    if (ext === 'pdf') {
      // jsPDF writes the text-only report as a sequence of compressed page streams.
      const pages = [...buf.toString('latin1').matchAll(/\bstream\r?\n([\s\S]*?)\r?\nendstream/g)]
        .map(match => inflateSync(Buffer.from(match[1], 'latin1')).toString('latin1'))
      assert(pages.some(page => page.includes('Recommended fix') && page.includes('icon-only')))
    }
    assert(!buf.includes('private-fixture-marker'))
    assert(file.suggestedFilename().endsWith('.' + ext))
    assert(
      ext === 'csv'
        ? buf.toString().includes('Skipped heading levels')
        : buf.toString('ascii', 0, 5) === '%PDF-',
    )
  }
  await panel.getByRole('button', { name: 'History', exact: true }).click()
  await panel.locator('.history li button').first().click()
  assert(await panel.locator('.report-caption').isVisible())
  await panel.getByRole('switch').click()
  await fixture.goto(url + 'second')
  await panel.waitForFunction(
    async () => (await chrome.runtime.sendMessage({ type: 'history' })).value?.length >= 2,
    {},
    { timeout: 45000 },
  )
  await panel.getByRole('switch').click()
  const stale = await panel.evaluate(
    async ({ id, tabId }) =>
      chrome.runtime.sendMessage({ type: 'highlight', id, tabId, key: 0, warning: true }),
    { id: report.id, tabId },
  )
  assert.equal(stale.ok, false)
  const saved = await panel.evaluate(async (report) => {
    await Promise.all(
      Array.from({ length: 12 }, (_, i) =>
        chrome.runtime.sendMessage({
          type: 'save',
          generation: '',
          report: { ...report, id: 'test-' + i },
        }),
      ),
    )
    return (await chrome.runtime.sendMessage({ type: 'history' })).value
  }, report)
  assert.equal(saved.length, 10)
  assert.equal(new Set(saved.map((r) => r.id)).size, 10)
  assert.equal(
    await panel.evaluate(
      async () => (await chrome.sidePanel.getPanelBehavior()).openPanelOnActionClick,
    ),
    true,
  )
  // Verify migration using a synthetic report encoded by the original storage format.
  const migrated = await panel.evaluate(async (original) => {
    const old = {
      ...original,
      title: 'private-fixture-marker',
      url: original.url + 'private-fixture-marker',
      findings: original.findings.map((f) => ({ ...f, description: 'private-fixture-marker' })),
    }
    const stream = new Blob([JSON.stringify(old)])
      .stream()
      .pipeThrough(new CompressionStream('gzip'))
    const bytes = new Uint8Array(await new Response(stream).arrayBuffer())
    await chrome.storage.local.set({
      'sitecheck.reports.v1': [{ id: old.id, gzip: btoa(String.fromCharCode(...bytes)) }],
    })
    return (await chrome.runtime.sendMessage({ type: 'report', id: old.id })).value
  }, report)
  assert(migrated && !JSON.stringify(migrated).includes('private-fixture-marker'))
  assert.equal(migrated.score, report.score)
  assert(migrated.findings.filter(f => ['critical','warning'].includes(f.severity)).every(f => f.fix.includes('new audit')))
  await panel.getByRole('button', { name: 'History', exact: true }).click()
  await panel.getByRole('button', { name: 'Erase SiteCheck data' }).click()
  await panel.getByRole('button', { name: 'Confirm erase' }).click()
  await panel.getByText('No scans yet').waitFor()
  const lateSave = await panel.evaluate(
    async (report) => chrome.runtime.sendMessage({ type: 'save', generation: '', report }),
    report,
  )
  assert.equal(lateSave.ok, false)
  assert.match(
    lateSave.error,
    /^SiteCheck could not complete this action\. Reference [a-f0-9-]{36}\.$/,
  )
  assert.equal((await history()).length, 0)
  assert(!panelError)
  console.log(
    'PASS: production MV3 scan, SEO, axe impact groups, all link statuses, HEAD deduplication, performance, highlights, CSV/PDF downloads, history restoration and rotation, auto-scan, privacy filtering, migration, erase and stale-save rejection.',
  )
} finally {
  await context?.close()
  server.closeAllConnections()
  server.close()
}
