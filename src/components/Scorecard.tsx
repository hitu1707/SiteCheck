import { CircleCheck, CircleAlert, TriangleAlert } from 'lucide-react'
import { summarize, type Report } from '../lib/types'

export function Scorecard({ report }: { report?: Report }) {
  const totals = report && summarize(report.findings)
  return (
    <div className="scores" aria-label="Audit summary">
      {(
        [
          { key: 'critical', label: 'Critical', Icon: CircleAlert },
          { key: 'warning', label: 'Warning', Icon: TriangleAlert },
          { key: 'passed', label: 'Passed', Icon: CircleCheck },
        ] as const
      ).map(({ key, label, Icon }) => (
        <div className={'metric ' + key} key={key}>
          <div className="metric-top">
            <Icon size={15} />
            <span>{label}</span>
          </div>
          <strong>{totals ? totals[key] : '—'}</strong>
        </div>
      ))}
    </div>
  )
}
