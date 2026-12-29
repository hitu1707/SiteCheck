import { respond, type PanelRequest, type ContentRequest, type Reply } from '../lib/messages'
import { history, readReport, saveReport, erase, generation } from './history'
import type { PageScan } from '../lib/types'
import { checkLink, cancelLinkChecks } from './links'

void chrome.sidePanel?.setPanelBehavior({ openPanelOnActionClick: true })
const trustedStorage = chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' })
// Migrate older profiles even when their panel is closed.
void trustedStorage.then(history).catch(() => undefined)

async function content<T>(tabId: number, message: ContentRequest) {
  const reply: Reply<T> = await chrome.tabs.sendMessage(tabId, message, { frameId: 0 })
  if (!reply?.ok)
    throw new Error(reply?.error || 'The scanner did not respond. Reload the page and retry.')
  return reply.value
}
/** Tabs opened before installation may lack a listener. Probe first, then inject the packaged scanner if needed. */
async function ensureScanner(tabId: number) {
  try {
    await content(tabId, { type: 'sitecheck:ping' })
    return
  } catch {
    /* Tab may predate installation. */
  }
  const files = chrome.runtime.getManifest().content_scripts?.[0].js
  if (!files?.length) throw new Error('The scanner entry is missing from the extension package.')
  try {
    await chrome.scripting.executeScript({ target: { tabId, frameIds: [0] }, files })
  } catch {
    throw new Error(
      'This page restricts extensions. Open a regular webpage, or enable file URL access for a local file.',
    )
  }
  // CRXJS injects a loader that imports the actual content module asynchronously.
  for (let i = 0; i < 20; i++) {
    try {
      await content(tabId, { type: 'sitecheck:ping' })
      return
    } catch {
      await new Promise((r) => setTimeout(r, 100))
    }
  }
  throw new Error('The page did not accept the scanner. Reload it and try again.')
}
async function route(message: PanelRequest) {
  await trustedStorage
  switch (message.type) {
    case 'scan': {
      const started = await generation()
      await ensureScanner(message.tabId)
      const scan = await content<PageScan>(message.tabId, {
        type: 'sitecheck:scan',
        url: message.url,
      })
      return { ...scan, generation: started }
    }
    case 'links': {
      if (
        !Number.isInteger(message.start) ||
        message.start < 0 ||
        message.start >= 120 ||
        message.start % 6 !== 0
      )
        throw new Error('Invalid link batch.')
      const batch = await content<{ origin: string; urls: string[] }>(message.tabId, {
        type: 'sitecheck:links',
        id: message.id,
        start: message.start,
      })
      return Promise.all(
        batch.urls
          .slice(0, 6)
          .map((url) => checkLink(url, batch.origin, message.external === true)),
      )
    }
    case 'highlight':
      return content(message.tabId, { ...message, type: 'sitecheck:highlight' })
    case 'clear':
      return content(message.tabId, { type: 'sitecheck:clear' })
    case 'save':
      return saveReport(message.report, message.generation)
    case 'history':
      return history()
    case 'report':
      return readReport(message.id)
    case 'erase':
      cancelLinkChecks()
      await erase()
      await Promise.all(
        (await chrome.tabs.query({})).map((tab) =>
          tab.id === undefined
            ? undefined
            : content(tab.id, { type: 'sitecheck:forget' }).catch(() => undefined),
        ),
      )
      return true
    default:
      throw new Error('Unrecognized SiteCheck request.')
  }
}
chrome.runtime.onMessage.addListener((msg: PanelRequest, sender, send) => {
  if (
    sender.id !== chrome.runtime.id ||
    (sender.frameId ?? 0) !== 0 ||
    sender.url !== chrome.runtime.getURL('sidepanel.html')
  )
    return
  return respond(route(msg), send)
})
