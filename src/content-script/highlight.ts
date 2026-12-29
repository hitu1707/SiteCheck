let clearActive: (() => void) | undefined
export function clearHighlight() {
  clearActive?.()
}
export function highlight(element: Element | undefined, warning: boolean) {
  clearHighlight()
  if (!element?.isConnected)
    throw new Error('This element has changed. Run a new audit to locate it.')
  if (!element.getClientRects().length)
    throw new Error('This element has no visible box. Its selector is shown in the finding.')
  element.scrollIntoView({ behavior: 'instant', block: 'center', inline: 'nearest' })
  const host = document.createElement('div')
  host.style.cssText =
    'all:initial!important;position:fixed!important;inset:0!important;z-index:2147483647!important;pointer-events:none!important;'
  const root = host.attachShadow({ mode: 'closed' })
  const box = document.createElement('div')
  const badge = document.createElement('span')
  const color = warning ? '#f6be27' : '#df3447'
  box.style.cssText =
    'position:absolute;box-sizing:border-box;border:3px solid ' + color + ';border-radius:3px;'
  badge.style.cssText =
    'position:absolute;padding:3px 7px;border-radius:3px;background:' +
    color +
    ';color:' +
    (warning ? '#231c06' : 'white') +
    ';font:600 12px/18px system-ui;white-space:nowrap;'
  badge.textContent = 'SiteCheck · ' + (warning ? 'Warning' : 'Error')
  root.append(box, badge)
  document.documentElement.append(host)
  let frame = 0
  function paint() {
    if (!element!.isConnected) {
      clearHighlight()
      return
    }
    const rect = element!.getBoundingClientRect()
    Object.assign(box.style, {
      left: rect.left + 'px',
      top: rect.top + 'px',
      width: rect.width + 'px',
      height: rect.height + 'px',
    })
    badge.style.top = Math.max(0, rect.top - 23) + 'px'
    badge.style.left = Math.max(0, Math.min(innerWidth - 120, rect.left)) + 'px'
    frame = requestAnimationFrame(paint)
  }
  function escape(event: KeyboardEvent) {
    if (event.key === 'Escape') clearHighlight()
  }
  clearActive = () => {
    cancelAnimationFrame(frame)
    host.remove()
    document.removeEventListener('keydown', escape, true)
    clearActive = undefined
  }
  document.addEventListener('keydown', escape, true)
  paint()
  return true
}
