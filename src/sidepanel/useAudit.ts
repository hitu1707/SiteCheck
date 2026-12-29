import { useCallback, useEffect, useRef, useState } from 'react'
import { request, errorText } from '../lib/messages'
import { linkFinding } from '../lib/checks/links'
import { score, type Report, type HistoryItem } from '../lib/types'

export interface Page {
  id: number
  url: string
  ready: boolean
}
const setting = 'sitecheck.auto'
export function useAudit() {
  const [page, setPage] = useState<Page>()
  const [report, setReport] = useState<Report>()
  const [history, setHistory] = useState<HistoryItem[]>([])
  const [external, setExternal] = useState(false)
  const [auto, setAuto] = useState(false)
  const [progress, setProgress] = useState('')
  const [notice, setNotice] = useState('')
  const epoch = useRef(0)
  const scanning = useRef(false)
  const current = useRef<Page | undefined>(undefined)
  const autoEpoch = useRef(-1)
  const available = !!globalThis.chrome?.runtime?.id
  const historyTicket = useRef(0)
  const refreshHistory = useCallback(async () => {
    const ticket = ++historyTicket.current
    const rows = await request({ type: 'history' })
    if (ticket === historyTicket.current) setHistory(rows)
  }, [])
  useEffect(() => {
    if (!available) {
      setNotice(
        'Load SiteCheck as an unpacked extension and open it from the browser toolbar to audit a page.',
      )
      return
    }
    let alive = true
    let serial = 0
    let windowId: number | undefined
    async function refresh() {
      const ticket = ++serial
      const [tab] = await chrome.tabs.query({ active: true, windowId })
      if (!alive || ticket !== serial) return
      const next =
        tab?.id !== undefined
          ? {
              id: tab.id,
              url: tab.url || '',
              ready: tab.status === 'complete',
            }
          : undefined
      const old = current.current
      if (old?.id !== next?.id || old?.url !== next?.url || (old?.ready && !next?.ready)) {
        epoch.current++
        scanning.current = false
        setExternal(false)
        setReport(undefined)
        setProgress('')
        setNotice('')
      }
      current.current = next
      setPage(next)
    }
    const update = (id: number, change: { status?: string; url?: string; title?: string }) => {
      if (id === current.current?.id && (change.status || change.url || change.title))
        void refresh().catch((e) => setNotice(errorText(e)))
    }
    const activate = (info: { windowId: number }) => {
      if (info.windowId === windowId) void refresh().catch((e) => setNotice(errorText(e)))
    }
    const storage = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area !== 'local') return
      if (changes['sitecheck.eraseGeneration']) {
        historyTicket.current++
        epoch.current++
        autoEpoch.current = epoch.current
        scanning.current = false
        setProgress('')
        setReport(undefined)
        setHistory([])
        setExternal(false)
        setNotice('SiteCheck data erased from this profile.')
      }
      if (changes[setting]) setAuto(!!changes[setting].newValue)
      if (changes['sitecheck.reports.v1'])
        void refreshHistory().catch((e) => setNotice(errorText(e)))
    }
    async function init() {
      windowId = (await chrome.windows.getCurrent()).id
      if (!alive) return
      chrome.tabs.onUpdated.addListener(update)
      chrome.tabs.onActivated.addListener(activate)
      chrome.storage.onChanged.addListener(storage)
      await refresh()
      await Promise.all([
        refreshHistory(),
        chrome.storage.local.get(setting).then((values) => setAuto(!!values[setting])),
      ])
    }
    void init().catch((e) => setNotice(errorText(e)))
    return () => {
      alive = false
      epoch.current++
      chrome.tabs.onUpdated.removeListener(update)
      chrome.tabs.onActivated.removeListener(activate)
      chrome.storage.onChanged.removeListener(storage)
    }
  }, [available, refreshHistory])
  // The epoch belongs to this panel. Navigation or erasure advances it so late replies cannot replace the current result.
  const run = useCallback(async (includeExternal = false) => {
    const target = current.current
    if (!target || scanning.current || !/^(https?|file):/.test(target.url)) return
    const token = ++epoch.current
    autoEpoch.current = token
    scanning.current = true
    setNotice('')
    setProgress('Checking the page…')
    try {
      const { links, generation, ...scan } = await request({
        type: 'scan',
        tabId: target.id,
        url: target.url,
      })
      const findings = [...scan.findings]
      // Short requests give MV3 a fresh worker event for each bounded link batch.
      for (let i = 0; i < Math.min(links.length, 120); i += 6) {
        if (token !== epoch.current) return
        setProgress('Checking links · ' + i + ' / ' + links.length)
        const group = links.slice(i, i + 6)
        const results = await request({
          type: 'links',
          tabId: target.id,
          id: scan.id,
          start: i,
          external: includeExternal,
        })
        group.forEach((g, idx) => findings.push(linkFinding(g, results[idx])))
      }
      if (token !== epoch.current) return
      for (const group of links.slice(120))
        findings.push(
          linkFinding(group, { status: 'Blocked', detail: 'Per-audit link budget reached.', fix: 'Check this destination individually. SiteCheck checks up to 120 distinct destinations per audit.' }),
        )
      const completed: Report = { ...scan, findings, tabId: target.id, score: score(findings) }
      setReport(completed)
      const message = await request({ type: 'save', report: completed, generation })
      if (message && token === epoch.current) setNotice(message)
    } catch (e) {
      if (token === epoch.current) setNotice(errorText(e))
    } finally {
      if (token === epoch.current) {
        scanning.current = false
        setProgress('')
      }
    }
  }, [])
  useEffect(() => {
    if (
      !auto ||
      !page?.ready ||
      !/^(https?|file):/.test(page.url) ||
      autoEpoch.current === epoch.current
    )
      return
    const timer = setTimeout(() => void run(), 450)
    return () => clearTimeout(timer)
  }, [page, auto, run])
  async function toggleAuto() {
    try {
      await chrome.storage.local.set({ [setting]: !auto })
    } catch (e) {
      setNotice(errorText(e))
    }
  }
  async function loadReport(id: string) {
    const currentEpoch = epoch.current
    try {
      const saved = await request({ type: 'report', id })
      if (currentEpoch === epoch.current) {
        setReport(saved)
        setNotice('')
      }
    } catch (error) {
      setNotice(errorText(error))
    }
  }
  async function eraseData() {
    try {
      await request({ type: 'erase' })
    } catch (error) {
      setNotice(errorText(error))
    }
  }
  return {
    page,
    report,
    history,
    auto,
    progress,
    notice,
    setNotice,
    run,
    toggleAuto,
    loadReport,
    external,
    setExternal,
    eraseData,
    available,
  }
}
