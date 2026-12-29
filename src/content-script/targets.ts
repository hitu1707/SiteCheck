import { elementLabel } from '../lib/privacy'
import type { Target } from '../lib/types'

// References stay in the isolated content world. Page changes cannot redirect an old CSS selector.
export class Targets {
  private nodes = new Map<number, Element>()
  private keys = new WeakMap<Element, number>()
  capture = (node: Element): Target => {
    let key = this.keys.get(node)
    if (key === undefined) {
      key = this.nodes.size
      this.keys.set(node, key)
      this.nodes.set(key, node)
    }
    return { key, label: elementLabel(node) }
  }
  get(key: number) {
    return this.nodes.get(key)
  }
}
export type Capture = Targets['capture']
