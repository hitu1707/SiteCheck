import axe from 'axe-core'
import { accessibilityFixes } from './accessibility-fixes'
import type { Finding } from '../types'
import type { Capture } from '../../content-script/targets'

/** Use rule-level guidance for recommendations so reports can describe a fix without copying page text from axe. */
export async function checkAccessibility(capture: Capture): Promise<Finding[]> {
  // Request DOM references in this isolated world so shadow DOM targets can be highlighted.
  const { violations, passes, incomplete } = await axe.run(document, {
    iframes: false,
    preload: false,
    elementRef: true,
    resultTypes: ['violations', 'passes', 'incomplete'],
  })
  const issues: Finding[] = violations.map((rule) => ({
    category: 'Accessibility',
    severity: ['critical', 'serious'].includes(rule.impact || '') ? 'critical' : 'warning',
    impact: rule.impact || 'minor',
    title: rule.help,
    description: rule.description,
    fix: accessibilityFixes[rule.id] ?? (rule.help + '. Follow the implementation example for this rule at ' + rule.helpUrl),
    targets: rule.nodes.map((n) => (n.element ? capture(n.element) : { label: 'element' })),
  }))
  if (incomplete.length)
    issues.push({
      category: 'Accessibility',
      severity: 'info',
      title: 'Manual review needed',
      description: incomplete.map((r) => r.help).join(' • '),
      fix: 'Review these checks with a keyboard and assistive technology.',
      targets: [],
    })
  return issues.concat(
    passes.map((rule) => ({
      category: 'Accessibility',
      severity: 'passed',
      title: rule.help,
      description: rule.description,
      fix: '',
      targets: [],
    })),
  )
}
