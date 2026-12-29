import { ArrowUpRight, Clock3, History as HistoryIcon } from 'lucide-react'
import { useState } from 'react'
import type { HistoryItem } from '../lib/types'

export function History({
  reports,
  select,
  erase,
}: {
  reports: HistoryItem[]
  select: (r: HistoryItem) => void
  erase: () => void
}) {
  const [confirm, setConfirm] = useState(false)
  return (
    <section className="history">
      <div className="section-heading">
        <h1>Scan history</h1>
        <span className="mono">{reports.length} / 10</span>
      </div>
      {reports.length ? (
        <ol>
          {reports.map((r) => (
            <li key={r.id}>
              <button onClick={() => select(r)}>
                <span className="history-score">
                  {r.score}
                  <small>/100</small>
                </span>
                <span className="min-w-0 flex-1">
                  <strong>{new URL(r.url).hostname || 'Local file'}</strong>
                  <span className="history-url">{r.url}</span>
                  <small>
                    <Clock3 size={12} />
                    {new Date(r.date).toLocaleString()}
                  </small>
                </span>
                <ArrowUpRight size={16} />
              </button>
            </li>
          ))}
        </ol>
      ) : (
        <div className="empty-history">
          <HistoryIcon size={27} />
          <h2>No scans yet</h2>
          <p>Your last ten completed audits appear here.</p>
        </div>
      )}
      <div className="mt-4">
        {confirm ? (
          <>
            <p className="text-xs">
              Erase all saved audits and reset auto-scan? Downloaded files stay in your downloads
              folder.
            </p>
            <button
              className="history-btn mt-2"
              onClick={() => {
                setConfirm(false)
                erase()
              }}
            >
              Confirm erase
            </button>
            <button className="history-btn ml-2" onClick={() => setConfirm(false)}>
              Cancel
            </button>
          </>
        ) : (
          <button className="history-btn" onClick={() => setConfirm(true)}>
            Erase SiteCheck data
          </button>
        )}
      </div>
    </section>
  )
}
