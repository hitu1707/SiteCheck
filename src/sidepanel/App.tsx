import { useState } from 'react'
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  ChevronRight,
  CircleDot,
  Download,
  FileSpreadsheet,
  FileText,
  Globe2,
  History as HistoryIcon,
  LoaderCircle,
  LockKeyhole,
  Radar,
  ScanLine,
  X,
} from 'lucide-react'
import { Scorecard } from '../components/Scorecard'
import { Findings } from '../components/Findings'
import { History } from '../components/History'
import { downloadCsv } from '../lib/exports/csv'
import { errorText } from '../lib/messages'
import { useAudit } from './useAudit'

export function App() {
  const audit = useAudit()
  const [historyView, setHistoryView] = useState(false)
  const [exporting, setExporting] = useState(false)
  const { page, report, progress } = audit
  const supported = !!page && /^(https?|file):/.test(page.url)
  const host = supported ? new URL(page.url).hostname || 'Local file' : ''
  const historical = report && report.tabId !== page?.id
  async function pdf() {
    if (!report) return
    setExporting(true)
    try {
      ;(await import('../lib/exports/pdf')).downloadPdf(report)
    } catch (e) {
      audit.setNotice(errorText(e))
    } finally {
      setExporting(false)
    }
  }
  return (
    <div className="shell">
      <header className="mast">
        <div className="wordmark">
          <span className="logo">
            <ScanLine size={23} strokeWidth={2.6} />
          </span>
          SiteCheck
        </div>
        <button
          className={'history-btn ' + (historyView ? 'active' : '')}
          aria-pressed={historyView}
          onClick={() => setHistoryView(!historyView)}
        >
          {historyView ? <ArrowLeft size={15} /> : <HistoryIcon size={15} />}{' '}
          {historyView ? 'Audit' : 'History'}
        </button>
      </header>
      <main>
        {audit.notice && (
          <div className="notice" role="status">
            <span>{audit.notice}</span>
            <button aria-label="Dismiss message" onClick={() => audit.setNotice('')}>
              <X size={15} />
            </button>
          </div>
        )}
        {historyView ? (
          <History
            reports={audit.history}
            erase={() => void audit.eraseData()}
            select={(r) => {
              void audit.loadReport(r.id)
              setHistoryView(false)
            }}
          />
        ) : (
          <>
            <div className="section-heading top-heading">
              <h1>Page audit</h1>
              <span className="local">
                <i /> Local scanner
              </span>
            </div>
            <section className="page-card" aria-label="Current page">
              <div className={'radar-art ' + (progress ? 'sweeping' : '')} aria-hidden="true">
                <div className="radar-grid" />
                <div className="radar-sweep" />
                <i />
                <i />
                <i />
                <b />
                <b />
              </div>
              <div className="page-card-content">
                <div className="eyebrow">
                  <Globe2 size={13} />
                  CURRENT PAGE
                </div>
                <h2 title={host}>{host || (page ? 'Restricted page' : 'Select a webpage')}</h2>
                <p>
                  {supported ? 'Ready to inspect this page.' : 'Open a webpage to start an audit.'}
                </p>
                <button
                  className="run"
                  disabled={!supported || !!progress || !page?.ready}
                  onClick={() => void audit.run(audit.external)}
                >
                  {progress ? <LoaderCircle className="spin" size={16} /> : <Radar size={17} />}{' '}
                  {progress ? 'Scanning…' : report ? 'Run again' : 'Run audit'}{' '}
                  {!progress && <ArrowUpRight size={14} />}
                </button>
              </div>
            </section>
            <label className="auto">
              <span>Check external HTTPS links on manual audits</span>
              <input
                type="checkbox"
                checked={audit.external}
                onChange={(e) => audit.setExternal(e.target.checked)}
              />
            </label>
            <div className="auto">
              <span>
                <CircleDot size={15} /> Auto-scan on navigation
              </span>
              <button
                className={'switch ' + (audit.auto ? 'on' : '')}
                aria-label="Auto-scan on navigation"
                role="switch"
                aria-checked={audit.auto}
                disabled={!audit.available}
                onClick={() => void audit.toggleAuto()}
              >
                <i />
              </button>
            </div>
            <div aria-live="polite" className={progress ? 'progress' : 'sr-only'}>
              {progress || (report ? 'Audit complete' : '')}
            </div>
            {report && (
              <div className="report-caption">
                <span>
                  <Check size={14} />
                  {historical ? 'Saved report' : 'Report'} ·{' '}
                  {new Date(report.date).toLocaleString()}
                </span>
                <strong>{report.score}/100</strong>
                <small>{report.url}</small>
              </div>
            )}
            <Scorecard report={report} />
            <Findings
              key={report?.id || 'idle'}
              report={report}
              tabId={page?.id}
              notify={audit.setNotice}
            />
            <section className="exports">
              <div className="section-heading">
                <h2>Export report</h2>
                <Download size={16} />
              </div>
              <div className="export-buttons">
                <button disabled={!report || exporting} onClick={() => void pdf()}>
                  <FileText size={16} />
                  {exporting ? 'Preparing…' : 'Download PDF'}
                  <ChevronRight size={13} />
                </button>
                <button disabled={!report} onClick={() => report && downloadCsv(report)}>
                  <FileSpreadsheet size={16} />
                  Download CSV
                  <ChevronRight size={13} />
                </button>
              </div>
            </section>
          </>
        )}
      </main>
      <footer>
        <span>
          <LockKeyhole size={12} /> Stored on this device
        </span>
        <span className="mono">
          v{globalThis.chrome?.runtime?.getManifest?.().version || '1.0.2'}
        </span>
      </footer>
    </div>
  )
}
