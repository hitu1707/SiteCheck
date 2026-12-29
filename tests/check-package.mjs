import { readdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import assert from 'node:assert/strict'

const dir = path.resolve('dist')
const manifest = JSON.parse(await readFile(path.join(dir, 'manifest.json'), 'utf8'))
const assets = await readdir(path.join(dir, 'assets'))
const root = await readdir(dir)
const allowed = new Set([
  'assets',
  'icons',
  'manifest.json',
  'sidepanel.html',
  manifest.background.service_worker,
])
assert(
  root.every((name) => allowed.has(name)),
  'Unexpected file in packaged extension',
)
assert(
  assets.every((name) => /^[\w.-]+\.(js|css)$/.test(name) && !name.startsWith('.')),
  'Unexpected asset',
)
const icons = await readdir(path.join(dir, 'icons'))
assert(
  icons.every((name) => Object.values(manifest.icons).includes('icons/' + name)),
  'Unexpected icon',
)

// CRXJS emits this wrapper after transpilation. Prevent loader failures from printing URLs.
for (const script of manifest.content_scripts.flatMap((entry) => entry.js)) {
  assert(assets.includes(path.basename(script)) && script === 'assets/' + path.basename(script))
  const file = path.join(dir, script)
  const original = await readFile(file, 'utf8')
  const loader = original.replace('.catch(console.error)', '.catch(() => undefined)')
  assert(!loader.includes('console.'), 'Unexpected diagnostic in the content loader')
  if (loader !== original) await writeFile(file, loader)
}
assert(!manifest.externally_connectable && !manifest.key)
assert(manifest.content_security_policy.extension_pages.includes("frame-ancestors 'none'"))
assert(
  manifest.web_accessible_resources.every((entry) =>
    entry.resources.every((name) => name.startsWith('assets/') && assets.includes(name.slice(7))),
  ),
  'Unexpected web-accessible file',
)
for (const name of assets.filter((name) => name.endsWith('.js'))) {
  const code = await readFile(path.join(dir, 'assets', name), 'utf8')
  assert(
    !code.includes('/@vite/client') && !code.includes('react-refresh/runtime'),
    'Development runtime in release',
  )
}
console.info(
  'PASS: extension package contents, entry points, production assets, and loader diagnostics.',
)
