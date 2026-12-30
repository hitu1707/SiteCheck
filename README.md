# SiteCheck

SiteCheck audits the active webpage from a browser side panel. SEO rules, axe-core, performance measurements, PDF generation, and CSV generation run directly in the browser. Reports and the auto-scan preference stay in the current browser profile. The link checker contacts the destinations listed on the page using HTTP HEAD.

## Install and build

Install Git, Node.js 22.12 or later, and npm. In a terminal, run

```sh
git clone https://github.com/hitu1707/SiteCheck.git
cd SiteCheck
npm ci
npm run build
```

## Run the client

1. Open `chrome://extensions`, `edge://extensions`, or `brave://extensions` in a desktop browser.
2. Enable **Developer mode**, choose **Load unpacked**, and select the generated **dist** directory.
3. Open an ordinary webpage. Click **SiteCheck** in the extensions menu or pin its toolbar icon.
4. Click **Run audit**. Keep the panel open while the DOM checks and link batches finish.
5. Select a results tab. Every critical issue and warning shows a **Recommended fix** beneath its title. Expand the finding for the description and affected elements. Click an affected element to move the highlight. Press **Escape** on the page to dismiss it. PDF and CSV exports include the same recommendation.
6. Choose **Download PDF** or **Download CSV** to save the displayed report. **History** reopens saved reports for inspection and export.

After rebuilding, click **Reload** on the extension card and refresh the audited tab.

## Database setup

No database setup, migrations, or credentials are required. On the first completed audit, SiteCheck creates its history in `chrome.storage.local` for the current browser profile. **History → Erase SiteCheck data** clears the saved reports.

## Run the development server

Production runs entirely in the browser. The browser starts the Manifest V3 background service worker automatically. For local development, start Vite from the project root after installing dependencies.

```sh
npm run dev
```

Keep that terminal open and load the generated `dist` directory using the client instructions above. Open the extension from the toolbar to exercise the browser APIs. Press **Ctrl+C** to stop Vite. Run `npm run build` again before distributing the extension.

## Project structure

```text
manifest.json                    MV3 permissions, worker, content script, and side panel
package.json / package-lock.json Dependencies, reproducible versions, and commands
vite.config.ts                   Vite, React, CRXJS, and the panel HTML entry
tsconfig.json                    Strict TypeScript settings
postcss.config.js                Tailwind and Autoprefixer pipeline
tailwind.config.js               UI source discovery
sidepanel.html                   Packaged panel document
public/icons/                    Toolbar and extension-management icons
src/
  background/
    index.ts                     Toolbar behavior, trusted panel messages, and tab routing
    links.ts                     Timed, credential-free HTTP HEAD checks
    history.ts                   Serialized writes and compressed local reports
  content-script/
    index.ts                     Lightweight startup listener and lazy scanner loading
    scan.ts                      Document identity, scan lifecycle, and result assembly
    targets.ts                   In-memory references to the actual audited DOM elements
    highlight.ts                 Isolated overlay, scrolling, and badge cleanup
    timings.ts                   Buffered performance observer and resource aggregation
  lib/
    types.ts                     Report schema, categories, counts, and scoring
    messages.ts                  Typed requests, responses, and error handling
    checks/
      seo.ts                     Metadata, headings, images, language, and Open Graph
      accessibility.ts           axe-core rules, impacts, manual review, and target mapping
      links.ts                   Anchor collection, deduplication, and link findings
      performance.ts             Navigation and resource timing interpretation
    exports/
      csv.ts                     Spreadsheet-safe UTF-8 CSV, one row per affected element
      pdf.ts                     Paginated jsPDF report with findings and performance data
  components/
    Scorecard.tsx                Critical, warning, and passed counts
    Findings.tsx                 Category tabs, impact groups, details, and highlighting
    History.tsx                  Saved reports with URL, date, and score
  sidepanel/
    main.tsx                     React entry point
    App.tsx                      Active page, scan controls, history, and exports
    useAudit.ts                  Tab tracking, auto-scan, link batches, and persistence
    styles.css                   Tailwind entry point and responsive panel styles
tests/smoke.mjs                  Real-browser checks against a local fixture
dist/                            Load this generated folder into the browser
```

## How an audit works

The panel sends a typed request with `chrome.runtime.sendMessage`. The worker routes DOM requests to the top frame with `chrome.tabs.sendMessage`. For tabs opened before installation, it can inject the packaged listener with `chrome.scripting.executeScript`. The content script loads axe-core on demand and reads the live document. The panel requests batches by scan ID and offset. The worker obtains up to six actual destinations from the corresponding document. The panel merges their results, and asks the worker to save the completed report.

| Area | What SiteCheck checks | How it checks |
| --- | --- | --- |
| SEO | Page titles, meta descriptions, headings, image alt attributes, language, viewport, and Open Graph tags | Reads the page’s HTML to find missing metadata, duplicate titles or descriptions, and skipped heading levels. |
| Accessibility | Accessible names for buttons and links, form labels, text contrast, and ARIA attributes | Runs axe-core on the current page, groups violations by impact, and flags checks that need manual review. |
| Links | Broken links, redirects, and destinations that need verification | Sends one HTTP `HEAD` request per eligible destination. A 404 is reported as broken. A timeout is reported as blocked. |
| Performance | DOMContentLoaded time, observed transfer size, request count, large assets, and render-blocking resources | Reads browser timing data and lists the five largest recorded images or scripts. |

> **Example finding — Skipped heading level.** SiteCheck finds an H3 directly after an H1. If that heading starts a subsection of the H1, it recommends changing it to H2 and using CSS to preserve its appearance. Expand the finding to highlight the heading, then rerun the audit after editing the page.

### Link status

| Status | Meaning |
| --- | --- |
| Valid | HEAD returned a successful 2xx response. |
| Redirect | The server redirected the request. Manual Fetch redirects can hide the exact 3xx status. |
| Broken | The URL is malformed or the server returned an error such as 404, 410, or 500. |
| Blocked | Network restrictions, an eight-second timeout, authentication, rate limits, or a server declining HEAD prevented a conclusive check. |

By default, HEAD requests go to the audited origin. Enable **Check external HTTPS links on manual audits** to include eligible external hostnames on that page. Auto-scan always uses same-origin checks. URLs with query strings, credentials, or recognized action paths are skipped. The checker allows six concurrent requests and up to 120 destinations per scan. Other entries receive a Blocked finding. The checker omits cookies and referrers. A destination may behave differently in a signed-in tab. Fragment availability inside a destination document is outside the HTTP status check.

### Reading the score

Each SEO rule, axe rule, distinct HTTP destination, or performance finding contributes a row. Several affected elements can belong to one row. Critical and serious axe violations appear in the **Critical** scorecard. Moderate and minor violations appear in **Warning**. Informational rows, including manual-review notices, are displayed separately.

```text
score = round(100 × (passed + 0.5 × warning) / (critical + warning + passed))
```

The score summarizes this scan's checks. Performance warnings use a 2,500 ms DOMContentLoaded threshold and a 2 MiB observed transfer threshold. The Performance API can report zero transfer bytes for cached assets and resources without cross-origin timing permission. The observer starts at content-script startup. For a tab opened before installation, only entries still buffered by the browser and subsequent requests are available.

### History and auto-scan

The worker saves the latest ten completed reports with gzip compression in `chrome.storage.local`. Concurrent panel writes are serialized. If a report would exceed the browser storage quota, the worker tries evicting older reports and reports the outcome. An oversized report remains available in the panel for export.

Auto-scan defaults to off. When enabled, it audits the active page after loading, on tab switches, and on URL changes while the panel is open. Navigating away discards an in-flight result for the previous page. Highlights refer to the exact scanned document and DOM node. Metadata and missing elements can have a selector without a visible page box.

## Browser support

The manifest targets Chromium browsers with the Side Panel API and sets a minimum Chrome version of 116. Chrome, Edge, and Brave use the same unpacked build. Browser-internal pages and protected extension-store pages can restrict scanning. For `file://` pages, enable **Allow access to file URLs** in the extension details.

The scanner covers the top-level document. axe can inspect supported open shadow trees. Embedded frame documents are outside this scan. Firefox would require a sidebar manifest entry and a browser-specific background entry point. The check modules and report formats can be reused. [Chrome Side Panel API](https://developer.chrome.com/docs/extensions/reference/api/sidePanel)

## Run the tests

From the project root, run the type check, build the production package, and exercise it in an isolated browser profile.

```sh
npm run typecheck
npm run build
npm run test:smoke
```

The smoke test uses installed Edge on Windows when available. Elsewhere, install a Playwright Chromium build with `npx playwright-core install chromium`, or set `SITECHECK_BROWSER` to a compatible Chromium test executable. The browser must support automated loading of unpacked extensions. The test uses a temporary profile and a loopback fixture with known responses. It verifies the packaged panel, request routing, each audit category, highlighting, real PDF and CSV downloads, auto-scan, and local history. The fixture server exists only during this test.

## Privacy, credentials, and deletion

SiteCheck requires zero production variables. The optional test browser executable is documented in [.env.example](.env.example). Production builds must contain only public extension code and assets. **Rotate any previously hardcoded secret immediately**, including values removed from the current source. Review Git history, forks, old packages, build logs, and deployed copies for exposure.

Reports retain site and resource origins, dates, scores, tag names, rule results, and numeric performance measurements. SiteCheck removes URL paths, query strings, fragments, page titles, raw selector attributes, and link text from reports and downloads. On upgrade, earlier reports retain counts, origins, timing data, and scores. Their free-text details are replaced with generic findings. Re-audit a page for current details. Private browsing is disabled for this build.

Select **History → Erase SiteCheck data → Confirm erase** to clear saved reports across this extension profile, discard active report state, and reset auto-scan. Delete exported PDF and CSV files separately through your downloads folder. The [release security review](SECURITY-AUDIT.md) contains the data-flow map, scope, findings, and verification details.
