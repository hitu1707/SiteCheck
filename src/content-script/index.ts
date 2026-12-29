import { respond, type ContentRequest } from '../lib/messages'
import { observeTimings, resetObservedTimings } from './timings'

// Keep the startup listener small. axe and the scanner load only after a scan request.
const scope = globalThis as typeof globalThis & { __siteCheckListener?: boolean }
if (!scope.__siteCheckListener) {
  scope.__siteCheckListener = true
  observeTimings()
  let scanner: Promise<typeof import('./scan')> | undefined
  const load = () => (scanner ??= import('./scan'))
  chrome.runtime.onMessage.addListener((msg: ContentRequest, sender, send) => {
    if (sender.id !== chrome.runtime.id) return
    if (msg.type === 'sitecheck:forget') {
      resetObservedTimings()
      return respond(
        scanner
          ? scanner.then((m) => {
              m.forget()
              return true
            })
          : Promise.resolve(true),
        send,
      )
    }
    if (msg.type === 'sitecheck:ping') {
      send({ ok: true, value: true })
      return
    }
    if (msg.type === 'sitecheck:clear')
      return respond(
        import('./highlight').then((module) => {
          module.clearHighlight()
          return true
        }),
        send,
      )
    if (msg.type === 'sitecheck:links')
      return respond(
        load().then((m) => m.linkBatch(msg.id, msg.start)),
        send,
      )
    if (msg.type === 'sitecheck:scan')
      return respond(
        load().then((module) => module.scan(msg.url)),
        send,
      )
    if (msg.type === 'sitecheck:highlight')
      return respond(
        load().then((module) => module.showTarget(msg.id, msg.key, msg.warning)),
        send,
      )
  })
}
