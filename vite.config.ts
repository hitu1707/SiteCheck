import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { crx, type ManifestV3Export } from '@crxjs/vite-plugin'
import manifest from './manifest.json'

export default defineConfig({
  resolve: { alias: [{ find: /^jspdf$/, replacement: 'jspdf/dist/jspdf.es.js' }] },
  plugins: [
    {
      name: 'sitecheck-private-diagnostics',
      enforce: 'pre',
      transform(code, id) {
        // jsPDF has its own console wrapper, including a raw exception and alert fallback.
        // Its no-console branch throws back to our panel's generic error boundary.
        if (id.endsWith('/jspdf/dist/jspdf.es.js'))
          return code.replaceAll('globalObject.console', 'undefined')
        if (/\/axe-core\/axe(?:\.min)?\.js$/.test(id)) return 'var console = undefined;\n' + code
      },
    },
    react(),
    crx({ manifest: manifest as ManifestV3Export }),
  ],
  esbuild: { drop: ['console', 'debugger'] },
  build: {
    target: 'chrome116',
    // Content-script dynamic imports resolve from the extension. HTML preload hints
    // would resolve against the audited page and pollute its network timings.
    modulePreload: false,
    rollupOptions: { input: { panel: 'sidepanel.html' } },
  },
})
