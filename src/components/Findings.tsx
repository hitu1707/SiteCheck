import { useState } from 'react'
import {
  Activity,
  Accessibility,
  ArrowDownToLine,
  Check,
  ChevronDown,
  Circle,
  Code2,
  Crosshair,
  Link2,
  ListChecks,
  Search,
} from 'lucide-react'
import { categories, size, type Category, type Finding, type Report } from '../lib/types'
import { request, errorText } from '../lib/messages'

const icons = [Search, Accessibility, Link2, Activity]
const scope: Record<Category, string[]> = {
  SEO: [
    'Page title & description',
    'Viewport & page language',
    'Heading structure',
    'Image alt attributes',
    'Open Graph metadata',
  ],
  Accessibility: [
    'Critical and serious violations',
    'Moderate and minor violations',
    'Passed rules and manual review',
  ],
  Links: ['Destination status codes', 'Redirects and broken URLs', 'Connection and timeout errors'],
  Performance: [
    'DOMContentLoaded timing',
    'Transfer size & request count',
    'Five largest images and scripts',
    'Render-blocking resources',
  ],
}
const severityLabels = { critical: 'Critical', warning: 'Warning', passed: 'Passed', info: 'Info' }
const rank = { critical: 0, warning: 1, info: 2, passed: 3 }
function FindingRow({ f, locate }: { f: Finding; locate: (f: Finding, key?: number) => void }) {
  const [open, setOpen] = useState(false)
  const [more, setMore] = useState(false)
  const first = f.targets.find((t) => t.key !== undefined)
  const issue = f.severity === 'critical' || f.severity === 'warning'
  return (
    <article className={'finding ' + f.severity}>
      <button
        className="finding-head"
        aria-expanded={open}
        onClick={() => {
          setOpen(!open)
          locate(f, !open && issue ? first?.key : undefined)
        }}
      >
        <span className="finding-dot" />
        <span className="finding-title">{f.title}</span>
        <span className={'pill ' + f.severity}>{f.impact || severityLabels[f.severity]}</span>
        <ChevronDown size={14} className={open ? 'rotate-180' : ''} />
      </button>
      {f.fix && (issue || open) && (
        <div className="finding-recommendation">
          <strong>Recommended fix</strong>
          <p>{f.fix}</p>
        </div>
      )}
      {open && (
        <div className="finding-detail">
          <p>{f.description}</p>
          {f.targets.length > 0 && (
            <>
              <h4>
                Affected elements <span>{f.targets.length}</span>
              </h4>
              <div className="targets">
                {f.targets.slice(0, more ? undefined : 8).map((target, i) =>
                  target.key !== undefined && issue ? (
                    <button
                      key={i}
                      title="Highlight element"
                      onClick={() => locate(f, target.key!)}
                    >
                      <Crosshair size={13} />
                      {target.label}
                    </button>
                  ) : (
                    <code key={i}>{target.label}</code>
                  ),
                )}
              </div>
              {f.targets.length > 8 && (
                <button className="text-btn" onClick={() => setMore(!more)}>
                  {more ? 'Show fewer' : 'Show all ' + f.targets.length}
                </button>
              )}
            </>
          )}
        </div>
      )}
    </article>
  )
}
function PerformanceSummary({ report }: { report: Report }) {
  const p = report.performance
  return (
    <div className="perf">
      <div className="perf-numbers">
        {[
          ['DOMContentLoaded', p.dcl === null ? 'Pending' : p.dcl + ' ms'],
          ['Transfer', size(p.bytes)],
          ['Requests', p.requests],
        ].map(([label, value]) => (
          <div key={label}>
            <small>{label}</small>
            <strong>{value}</strong>
          </div>
        ))}
      </div>
      <h4>
        <ArrowDownToLine size={13} /> Largest images & scripts
      </h4>
      {p.largest.length ? (
        p.largest.map((item, i) => (
          <div className="resource" key={i}>
            <span title={item.url}>{item.url}</span>
            <b>{size(item.bytes)}</b>
          </div>
        ))
      ) : (
        <p>No image or script timings recorded.</p>
      )}
      <p>
        Recorded transfer sizes include cached responses and cross-origin limitations. {p.opaque}{' '}
        resources reported zero bytes.
      </p>
    </div>
  )
}
export function Findings({
  report,
  tabId,
  notify,
}: {
  report?: Report
  tabId?: number
  notify: (s: string) => void
}) {
  const [category, setCategory] = useState<Category>('SEO')
  const [limit, setLimit] = useState(30)
  const [showPassed, setShowPassed] = useState(false)
  const rows = (report?.findings || [])
    .filter((f) => f.category === category)
    .sort((a, b) => rank[a.severity] - rank[b.severity])
  const filtered = rows.filter((f) => showPassed || f.severity !== 'passed')
  async function locate(f: Finding, key?: number) {
    if (key === undefined) {
      if (tabId !== undefined && report?.tabId === tabId)
        await request({ type: 'clear', tabId }).catch(() => undefined)
      return
    }
    if (!report || tabId !== report.tabId) {
      notify('Open the audited tab and run a new audit to highlight this element.')
      return
    }
    try {
      await request({
        type: 'highlight',
        tabId,
        id: report.id,
        key,
        warning: f.severity === 'warning',
      })
    } catch (e) {
      notify(errorText(e))
    }
  }
  const visible = filtered.slice(0, limit)
  const groups =
    category === 'Accessibility'
      ? ['critical', 'serious', 'moderate', 'minor', 'Other checks']
          .map((name) => ({
            name,
            items: visible.filter((f) => (f.impact || 'Other checks') === name),
          }))
          .filter((g) => g.items.length)
      : [{ name: '', items: visible }]
  return (
    <section className="results">
      <div className="section-heading">
        <h2>Audit results</h2>
        <ListChecks size={17} />
      </div>
      <div className="tabs" role="group" aria-label="Audit category">
        {categories.map((cat, i) => {
          const Icon = icons[i]
          return (
            <button
              key={cat}
              aria-pressed={category === cat}
              onClick={() => {
                setCategory(cat)
                setLimit(30)
                setShowPassed(false)
              }}
            >
              <Icon size={16} />
              <span>{cat}</span>
            </button>
          )
        })}
      </div>
      {!report ? (
        <div className="coverage">
          <div className="coverage-heading">
            <Code2 size={15} />
            <h3>{category} checks</h3>
          </div>
          {scope[category].map((label) => (
            <div className="coverage-row" key={label}>
              <span>{label}</span>
              <Circle size={10} strokeDasharray="3 3" />
            </div>
          ))}
          <div className="waiting">
            <span /> Awaiting first audit
          </div>
        </div>
      ) : (
        <>
          <div className="result-filter">
            <span>{rows.length} checks</span>
            <label>
              <input
                type="checkbox"
                checked={showPassed}
                onChange={(e) => setShowPassed(e.target.checked)}
              />{' '}
              Include passed
            </label>
          </div>
          {category === 'Performance' && <PerformanceSummary report={report} />}
          {!filtered.length && (
            <p className="clean">
              <Check size={16} />
              {rows.length ? 'All applicable checks passed.' : 'No applicable checks on this page.'}
            </p>
          )}
          {groups.map((g) => (
            <div key={g.name}>
              {g.name && <h3 className="impact-heading">{g.name}</h3>}
              {g.items.map((f, i) => (
                <FindingRow f={f} locate={locate} key={category + f.title + i} />
              ))}
            </div>
          ))}
          {limit < filtered.length && (
            <button className="more" onClick={() => setLimit(limit + 30)}>
              Show more checks ({filtered.length - limit} remaining)
            </button>
          )}
        </>
      )}
    </section>
  )
}
