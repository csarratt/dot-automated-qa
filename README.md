# DOT Automated QA: experiment comparison POC

This private repository contains **generic, public-and-Runway-page** WebdriverIO source code for comparing an Optimizely-disabled baseline to a variation preview across browsers and viewport sizes.

**Do not add** USAA-specific preview URLs, internal page details, Runway IDs, secrets, cookies, Sauce Labs access keys, screenshots, reports, or member data to GitHub. Confirm company policy permits external code hosting. Keep the repository private.

## Contents

- `dot-qa/url.js` validates approved USAA public and Runway URLs and derives an `optimizely_disable=true` baseline.
- `dot-qa/wdio-environment.conf.mjs` uses the existing local four-browser configuration, automatically selecting the shared staging tunnel for rwww and no tunnel for www.\n- `dot-qa/run.js` runs all browsers configured in your existing WebdriverIO project, once for each baseline/variation and target viewport. It generates a **local** HTML report.
- `test/specs/dot-experiment.test.js` gathers page, viewport, images, scrolling, link inventory, and screenshot evidence.
- `.gitignore` blocks common secrets, dependencies and local QA outputs.

## Install into your existing project

Do **not** replace your established `wdio.conf.js`, other tests, or your SharePoint/Box/dispatcher scripts.

From your existing `DOT Automated Testing` project root, copy the four source files from this repository into the matching paths and create any missing folders. If your approved work environment can access GitHub and permits cloning this private repo, you may also clone it to a separate folder and copy those four files into your current project. **Do not clone over the working project.**

The current project must have its working Node.js/WebdriverIO dependencies, Sauce Labs credentials in the current terminal and the verified four-browser `capabilities` matrix. Windows Chrome/Edge must use the display setting previously validated on that machine; Safari should retain its working macOS configuration.

## First run

Use a **non-sensitive, authorized public experiment** and start with one proven viewport:

```bash
node dot-qa/run.js --url 'YOUR_OPTIMIZELY_PREVIEW_URL' --viewports 1366x768
```

Then expand:

```bash
node dot-qa/run.js --url 'YOUR_OPTIMIZELY_PREVIEW_URL' --viewports 1366x768,1024x768
```

With four configured browsers and two viewports, the runner requests **16 sessions** in total (four browsers × two viewports × baseline and variation), scheduling browser capabilities in parallel within each run subject to available concurrency.

Open the local `qa-results/runs/<run-id>/report.html` path printed in the terminal. Keep reports local and restricted. Preview URL tokens may appear in WebDriver or vendor logs; do not share those outputs publicly.

## Current coverage

- Exact CSS viewport calibration with a WebDriver browser-window adjustment.
- Page ready state and visible content.
- Broken image count.
- Horizontal overflow.
- Basic top-to-bottom and return scrolling.
- Passive link inventory, suspicious-link findings and baseline-versus-variation additions/removals. No links are clicked.
- Top/bottom screenshots and a local HTML report.

**Runway connectivity:** Chrome was separately verified to reach and render a Runway page through the shared staging tunnel. This package has not yet verified the full four-browser Runway matrix or authenticated member flows.\n\n**Not implemented:** Optimizely metric/event verification, initial JavaScript/network error capture, automated variation identity checks, automated visual diff, safe CTA interactions, mobile device sessions, Runway login, and SharePoint status synchronization. These checks must not be represented as passing.

The baseline generated with `optimizely_disable=true` is not equivalent to a true Optimizely control preview. A baseline comparison can reflect unrelated dynamic content. Query parameter **values** are deliberately omitted from link inventories, meaning changes restricted to query values won't be detected.

A QA pass does not certify an experiment for publication. Keep existing DOT peer-review and publish controls in effect.

## Next build milestones

1. Run this package against an approved preview URL and review the HTML report.
2. Verify targeted intended changes and false positives with real experiments.
3. Add deliberate positive/negative tests for safe links, interactions and Optimizely on-page events.
4. Add supported JavaScript/network monitoring and structured issue classification.
5. Add authorized Runway authentication in the work environment, not this repository.
6. Integrate the verified QA engine into the existing SharePoint request workflow after data-handling review.

## Environment-aware execution

For `https://www.usaa.com` the runner strips any old tunnel settings; for `https://rwww.usaa.com` it supplies the existing shared tunnel `usaa-stage-tunnel` and owner `usaa_admin` to each browser capability. This modifies only the in-memory WebdriverIO configuration, not your local `wdio.conf.js`. It does not bypass authentication or guarantee tunnel permission for other browsers. Use an approved Runway preview and review the actual screenshots. Do not print or share preview tokens.

## Review-evidence update (November 2026)

After the page-ready wait succeeds, the test now stores an **untouched top screenshot** as evidence. If the cookie consent banner or Optimizely QA welcome panel is confidently recognized, it also creates a **prepared screenshot** that hides the identified overlay *for that image only*, without clicking or accepting consent. Actual validations and the authoritative screenshot remain unmodified. The prepared view may not be available if the element cannot be safely identified.

The report includes expandable per-browser checks and separates URL query-*presence* changes from link additions/removals. It still deliberately redacts all query values, including Optimizely preview tokens.

To install this change, update these files in the existing local project:

- `dot-qa/run.js`
- `test/specs/dot-experiment.test.js`
- **New:** `dot-qa/overlay-evidence.js`

Do not alter `wdio.conf.js`. Begin with a previously validated public or Runway preview, `1366x768`, then inspect the original/prepared screenshot links and check details. The updated code has not been exercised inside the USAA environment by the assistant. Consent controls, variation identity and metric/event firing are **not** validated by the screenshot preparation logic.

## Reporting clarification

Review screenshots remain the source of truth. The optional `Mask attempt` screenshot is a visual aid only; it is not verified to have concealed all cookie or Optimizely QA overlays. The HTML report starts collapsed, with individual checks and link differences expanded on demand. No automatic visual-diff or variation-applied assertion is made by this change.

## Optimizely state diagnostics (November 2026)

The new read-only `dot-qa/optimizely-state.js` helper inspects the documented Optimizely Web Experimentation state API after the page finishes rendering. It captures active experiment/campaign IDs and variation IDs (not names). The report includes counts and details, and attempts to compare active IDs with the URL's `optimizely_preview_layer_ids`. A match indicates a candidate active experiment/campaign and **does not prove visual variation changes were applied**. A non-match is inconclusive, especially when preview layers differ from experiment IDs or redirects stripped preview query parameters. The disabled baseline may have no Optimizely SDK.

It **does not validate Optimizely metrics**: triggering events, event registration, pageview events and network transport have not been verified. Do not interpret an active variation mapping as conversion tracking.

To install, copy:
- updated `test/specs/dot-experiment.test.js`
- updated `dot-qa/run.js`
- new `dot-qa/optimizely-state.js`

Run one known preview at 1366x768 and inspect individual checks and active IDs. Do not publish snapshots or screenshots to a personal repository.

## Cookie consent behavior (current)

The active QA test clicks the actual **Accept Cookies** / **Accept All Cookies** action, when present, in each isolated baseline and variation browser session. This deliberately models the opted-in experience. It then waits for page stability before collecting link inventory and screenshots. No CSS overlay masking is used in the active test; `overlay-evidence.js` is a legacy experiment and is not needed for this build. The run retains a **Before consent** screenshot and a post-consent **Original** screenshot. If the consent control is not shown, the report says so; review the screenshot if a banner remains or a consent UI uses unexpected wording. The cookie choice may affect analytics/event behavior and must be consistent for both experiences.

Install/update: `dot-qa/cookie-consent.js`, `test/specs/dot-experiment.test.js`, and `dot-qa/run.js`. Do not alter `wdio.conf.js`.

## Automatic Sauce Labs credential loading (current)

The DOT runner now resolves Sauce credentials inside `dot-qa/run.js`, before launching WebdriverIO:
- First, use both `SAUCE_USERNAME` and `SAUCE_ACCESS_KEY` if supplied by an approved environment/CI secret store.
- Otherwise, on macOS, read generic-password entries from the user's default Keychain using `/usr/bin/security`. No credentials are written to source, the GitHub repository, or QA reports.
- Keychain entries use account `$USER` and two distinct services: `DOT-QA-Sauce-Username` and `DOT-QA-Sauce-Access-Key`.

### One-time setup (on approved work Mac)

In a terminal, enter these commands **one at a time**. Each asks interactively for the value and does not put the value in terminal history or the shell process arguments:

```bash
security add-generic-password -a "$USER" -s 'DOT-QA-Sauce-Username' -U -w
security add-generic-password -a "$USER" -s 'DOT-QA-Sauce-Access-Key' -U -w
```

When the first command prompts for the password, enter your **Sauce Labs username** (it is stored as a generic-password value); for the second, enter your **Sauce Labs access key**. Confirm prompts if requested. Never share either in chat.

After installing both updated `dot-qa/run.js` and new `dot-qa/sauce-credentials.js`, verify without launching a browser:

```bash
node dot-qa/run.js --check-credentials
```

Expected: `Sauce Labs credentials available (macOS Keychain). Values not displayed.` If a macOS Keychain access dialog appears, review and approve only as permitted by company policy. Unattended scheduling requires an unlocked permitted Keychain and validated noninteractive access; if the machine locks or company policy restricts access, an approved runner/CI secret store will be needed. Do not use broad Keychain permissions such as `-A` or embed secrets in shell startup scripts.

Continue normal test execution:

```bash
node dot-qa/run.js --url 'YOUR_OPTIMIZELY_PREVIEW_URL' --viewports 1366x768
```

Only the DOT runner's child processes receive the credentials. Direct manual `npx wdio` commands do not automatically use this fallback. Legacy documentation mentioning temporary terminal credentials is superseded by this section.

## Variation assignment verification (November 2026)

The runner now inspects Optimizely's read-only active state and records `variationIdentity` for the variation session. It distinguishes (1) active variation assignment with no expected IDs supplied, (2) explicit expected experiment/variation ID match, (3) mismatch, and (4) holdback/no active assignment. An unexpected assignment fails the variation session so it is not accidentally treated as a pass. This is **assignment verification, not proof that the intended DOM changes executed**. Existing link comparisons remain evidence for review and are not conclusive visual checks.

By default, keep the current single-URL command. To assert a known experiment and variation ID:

```bash
node dot-qa/run.js --url 'YOUR_OPTIMIZELY_PREVIEW_URL' --viewports 1366x768 --expect-experiment 123456789 --expect-variation 987654321
```

The numeric IDs above are examples, not real test IDs. If you supply an expected experiment but omit the variation, only the experiment assignment is checked. The runner cannot infer which change was intended from a preview URL alone. A future test-definition/Optimizely API integration can supply expected IDs and DOM assertions automatically without requiring OAs to type them.

Update these three files locally: `dot-qa/variation-validation.js` (new), `test/specs/dot-experiment.test.js`, and `dot-qa/run.js`. Leave the current credential loader, consent helper, and WDIO configuration unchanged.

## Phase 2: QA decision framework and portable reporting (current)

**Authoritative output is now `qa-results/runs/<run-id>/package/index.html`**, not the older `report.html`. The legacy report continues to be generated for backwards compatibility. Phase 2 applies a central registry, typed check statuses and conservative aggregation. It does not add new browser-based validations. Because required future-phase tests are NOT_TESTED, the overall result should currently be REVIEW_REQUIRED for an otherwise healthy test run, not PASS. A confirmed failed required test becomes FAIL; missing remote execution becomes BLOCKED. Execution failures override incomplete checks. This is intentional and does not mean your previously working browser tests suddenly broke.

Update these files in the existing work project:

- New: `dot-qa/check-registry.js`
- New: `dot-qa/result-engine.js`
- New: `dot-qa/report-package.js`
- Updated: `dot-qa/run.js`
- New: `test/phase2.test.js` (unit test, no browser session)

Run unit tests before using Sauce Labs:

```bash
node --test test/phase2.test.js
```

Then run a normal experiment:

```bash
node dot-qa/run.js --url 'YOUR_PREVIEW_URL' --viewports 1366x768
```

For cases where it is relevant, explicitly enable additional mandatory scope checks with `--spa`, `--authenticated`, and/or `--accessibility`. Not specifying these flags does **not** certify the tested page has no SPA, authenticated, or accessibility requirements; the request/intake workflow must provide appropriate applicability metadata.

### Package contract

Each execution retains its unique run directory. Its `package/` subfolder contains:

- `index.html` — portable review report with finding list, per-browser check matrices, and relative screenshot links
- `results.json` — full structured check-level status, severity, coverage, evidence links
- `sharepoint-result.json` — future SharePoint field payload, including `qaPassed`, authoritative status and counts
- `manifest.json` — file list, byte size and SHA-256 hashes for upload verification
- `screenshots/` — copies of relevant local evidence, referenced with relative links

The package is **local only**. `sharepoint-result.json` explicitly sets `published:false`, `boxReportUrl:null` and `sharepointWriteStatus:NOT_ATTEMPTED`. No Box or SharePoint API actions are performed. Before integrating Box, validate whether its supported HTML viewer resolves sibling files; a Box link to `index.html` cannot be assumed to function as a static website. All images and outputs must undergo the organization's data-handling review before upload. A Zip download or approved static hosting mechanism may be needed.

### Status definitions

- `PASS`: every applicable required check is implemented, executed and passed
- `FAIL`: at least one required test or remote execution failed
- `BLOCKED`: required validation could not run or necessary remote result was not produced
- `REVIEW_REQUIRED`: no conclusive required failure, but unverified, ambiguous or unimplemented mandatory assertions remain
- Check-level `NOT_TESTED` and `NOT_APPLICABLE` are not treated as passing tests

A SharePoint Yes/No flag is `true` **only** for overall PASS. For blocked/review/fail it is false with a separate status code. No authorization to publish an experiment is granted by these results. Existing DOT review/publish separation of duties still applies.

## Complete page review evidence (November 2026)

The prior top/bottom pair was insufficient to inspect long experiment pages. The current runner now records **overlapping screenshot sections from header through footer**, after actual cookie acceptance, for each browser / viewport / experience. The package includes every section screenshot, an explicit `fullPageCoverage` status, and an organized, expandable **baseline vs variation** gallery at the start of `package/index.html`.

This is deliberately **not** called a single stitched full-page PNG: the remote browsers capture viewport-sized images while scrolling. There is slight overlap between sections, and sticky elements may repeat. A follow-up phase can create stitched PNGs using a verified image-compositing library. The section-based approach covers all four remote browsers without assuming browser-specific native full-page screenshot support. No automatic pixel-diff is performed; `visualRegression` remains NOT_TESTED.

The capture walks through up to 40 sections per experience at approximately 85% of the viewport height and waits briefly to help lazy-loaded content appear. If it cannot confirm it reached the footer, `fullPageCoverage` is marked NEEDS REVIEW and the package labels the capture incomplete. Very long or continually expanding pages may require targeted adjustments. Capturing complete pages increases execution time and Box package size; we will measure this when piloting several viewports.

Install only these updated/new files:

- **New:** `dot-qa/page-sections.js`
- **Updated:** `test/specs/dot-experiment.test.js`
- **Updated:** `dot-qa/check-registry.js`
- **Updated:** `dot-qa/report-package.js`
- **Updated:** `test/phase2.test.js`

No change required to `dot-qa/run.js` for this update. Run `node --test test/phase2.test.js` first, then execute one 1366x768 preview with the existing `node dot-qa/run.js --url ...` command. Open `package/index.html`, expand **Full page review**, and verify both experiences reach the footer. Results remain local; no Box/SharePoint upload is performed.

## Sauce Labs video walkthroughs (current, replaces page sections)

Rather than creating dozens of screenshots, each baseline/variation job now records a slow controlled scroll from top through the footer after cookie acceptance. The Sauce desktop job's video capture is explicitly enabled in `dot-qa/wdio-environment.conf.mjs`. The browser test stores only a Sauce session/job ID, then the portable report creates protected links to Sauce Labs Test Details, where authorized users can watch/download the recording. Availability of the actual Sauce video asset is **not yet verified** by the runner. The recorded video includes the surrounding test session, not only the scroll.

The suite retains just the before-consent, post-consent top and bottom evidence images for diagnostics, but does not create section PNGs. The former `dot-qa/page-sections.js` file can remain on disk but is no longer imported. The report shows baseline and variation recording links in an expandable list grouped by browser/viewport. `fullPageCoverage` now means the automated scroll reached the end; it does not prove recording exists, the screen rendered correctly, or the expected visual changes are correct. Visual regression stays NOT_TESTED.

The `package/` folder contains remote job references but **does not yet contain downloaded video files**. Sauce Labs test assets are typically retained for 30 days and access depends on team/account visibility. For enduring Box archives, a later authorized integration must securely download and validate MP4 assets through the Sauce Jobs API, scan/redact sensitive imagery where required, update the package manifest and upload them to approved storage. We will not set Sauce jobs public to make their links work.

Install these files into the existing work project:
- New: `dot-qa/video-walkthrough.js`
- Updated: `dot-qa/wdio-environment.conf.mjs`
- Updated: `test/specs/dot-experiment.test.js`
- Updated: `dot-qa/report-package.js`
- Updated: `dot-qa/check-registry.js`
- Updated: `test/phase2.test.js`

Run `node --test test/phase2.test.js` and then one standard run with `node dot-qa/run.js --url 'YOUR_PREVIEW_URL' --viewports 1366x768`. Open `package/index.html` and verify the links open the proper Sauce Labs job with the video tab and the expected scrolling behavior. Do not transfer sensitive job recordings to personal repositories.

## Sauce video walk-through stability correction

A Sauce video can reach the footer even if the remote session terminates before the WebDriver test returns. Such an interruption must not be classified as a website or variation defect. The active test now marks recognized terminated/missing remote sessions `Blocked` and the Phase 2 result engine maps those cases to `BLOCKED` for the SharePoint-ready status (unless a separate confirmed mandatory assertion failed). Original test notes and remote job ID are retained for diagnosis.

The walk-through now uses a shorter pause and larger overlapping scroll increments to reduce remote-command overhead. This is a stability optimization, **not proof the session lifetime root cause has been identified**. Sauce Labs job videos remain available for manual review and are not downloaded into Box yet.

Update these four files: `dot-qa/video-walkthrough.js`, `test/specs/dot-experiment.test.js`, `dot-qa/result-engine.js`, and `test/phase2.test.js`. First run `node --test test/phase2.test.js`. Then run one normal experiment if you want to verify the changes across all four browsers.

## Phase 3: DOM and responsive comparison (November 2026)

This update adds a privacy-conscious, bounded browser DOM inventory (visible headings, controls, links, images), static responsive geometry checks, and a comparison of the *same* browser and viewport's baseline versus variation. A new section of `package/index.html` groups actual actionable findings separately from unimplemented coverage; the latter no longer floods the initial report with repeated rows.

**New files**
- `dot-qa/dom-inventory.js`
- `dot-qa/dom-comparison.js`
- `dot-qa/responsive-layout.js`
- `test/phase3.test.js`

**Updated files**
- `test/specs/dot-experiment.test.js`
- `dot-qa/run.js`
- `dot-qa/check-registry.js`
- `dot-qa/report-package.js`

Run both local suites before launching a browser:
```bash
node --test test/phase2.test.js test/phase3.test.js
```
Then validate one viewport in the normal runner:
```bash
node dot-qa/run.js --url 'YOUR_RWWW_PREVIEW_URL' --viewports 1366x768
```

### What is verified

- Collecting a bounded *visible DOM inventory* in each baseline and variation browser session.
- Comparing text and semantic type for headings, controls, links and images.
- Detecting changed image/link resource **path fingerprints** without recording raw URLs or query strings.
- Detecting substantial movement/size changes of unique matching DOM elements.
- Reviewing interactive elements extending horizontally offscreen, mostly clipped by an ancestor, or significantly overlapping another independent control. These geometry heuristics are conservative: all such findings require review, they are **not confirmed website failures**.
- Recording comparisons by browser, viewport and experience in `results.json` and showing them in the HTML report. No additional screenshot sets; the Sauce Labs video walk-through remains the primary review evidence.

### What is NOT yet proved

An automated DOM difference is not proof that intended Optimizely variation changes worked, and a DOM match is not proof that the experiment is correct. Image pixels, canvas, shadow-DOM internals, CSS pseudo-elements and visual regressions are not inspected. The DOM collection stops after 500 visible elements, the responsive scan after 600 interactive elements, and truncated scans are marked for review. Large dynamic sites may need tailored exclusions and event-based checks. Current viewport checks use resized desktop browsers, **not real mobile hardware**.

The existing `expectedDomChanges`, `visualRegression`, and other unimplemented mandatory checks stay `NOT_TESTED`; the overall QA status remains `REVIEW_REQUIRED` for a healthy run, unless a confirmed failure or blocked session takes precedence. An advisor or experiment metadata source will ultimately need to specify expected changes to distinguish intentional differences from defects.

Current evidence includes some page text and opaque resource fingerprints. Keep reports within approved USAA environments and **do not use this public-page DOM inventory for authenticated member pages until redaction and data classification are reviewed**. The Box/SharePoint integration is still future work.

## Phase 4: runtime, resource, and safe functional observations (December 2026)

Phase 4 introduces partial, **passive** diagnostics without changing the existing browser matrix, consent, Sauce video capture, DOM comparison, Keychain loading or SharePoint-ready package.

**New:**
- `dot-qa/runtime-monitor.js` observes `window.error` and `unhandledrejection` after navigation/readiness. **It does not cover JS errors during the initial page load**. A quiet monitor is REVIEW_REQUIRED, never a full JS error PASS.
- `dot-qa/network-health.js` inspects Resource Timing's `responseStatus` where exposed, records status totals/type only, and does not preserve URLs, tokens or response bodies. CORS/timing and browser support may conceal statuses. This is NOT a replacement for full network interception, and reports REVIEW_REQUIRED rather than PASS.
- `dot-qa/interaction-readiness.js` checks visible links/buttons for labels, disabled state, pointer-events and placeholder hrefs, without clicking, navigating, submitting, or triggering a tracked event. This is **structural readiness**, not end-to-end CTA verification.
- `test/phase4.test.js` validates the above coverage rules and report packaging without starting any browser sessions.

**Updated:**
- `test/specs/dot-experiment.test.js` collects observations in each browser session.
- `dot-qa/check-registry.js` tracks partial runtime/network checks and the new structural interaction check.
- `dot-qa/report-package.js` adds the redacted diagnostics to `results.json` and a compact runtime/network/control table to `index.html`.

First run unit tests:
```bash
node --test test/phase2.test.js test/phase3.test.js test/phase4.test.js
```
Then run **one** known, approved preview at the existing viewport:
```bash
node dot-qa/run.js --url 'YOUR_RWWW_PREVIEW_URL' --viewports 1366x768
```

**Important decision semantics:** Partial JavaScript or network observations do not close the mandatory coverage gaps; they remain REVIEW_REQUIRED. The `ctaInteractions` check remains NOT_TESTED, since we will never automatically click financial-service application or account-changing controls without explicit test definitions, approved non-destructive targets, and validation that interactions are safe. Future work includes browser-supported pre-navigation instrumentation/remote network capture with approved filtering, harmless scripted CTA actions, SPA lifecycle tests, and metric verification.

This is not a full implementation of all Phase 4 checks. No Box or SharePoint upload occurs. Sensitive environments and authenticated member data require a separately approved evidence/redaction strategy.

## December 2026: image regression diagnosis and Safari readiness evidence

During the Phase 4 pilot, Chrome, Edge and Firefox reported six broken-image elements in *both* baseline and variation, while Safari baseline reported seven and Safari variation was interrupted before image inspection. Matching **counts** are not enough to establish matching **resources** or rule out a variation regression. The first scan was previously marked FAIL whenever any `img` element had `complete === true && naturalWidth === 0`. That conflated pre-existing page issues with newly introduced variation defects.

The current runner now:
- Stores up to 60 broken-image **opaque resource-path fingerprints**, dimensions and visibility for each experience. It does not store source URLs, query tokens or alt text. Missing/empty sources remain unidentified and do not produce an automatic PASS.
- Compares the fingerprints per browser and viewport as shared, baseline-only, or variation-only. Shared resources are **REVIEW_REQUIRED**, not a variation regression; a demonstrably new broken image in variation is **FAIL**; missing or truncated comparisons are inconclusive.
- Adds a **Broken-image comparison** section to `package/index.html` and structured evidence to `package/results.json`.
- Records `executionStage` in browser snapshots to help distinguish Safari navigation, ready-state wait and later failures. Safari's 30-second ready-state timeout remains a BLOCKED/incomplete execution pending deeper diagnosis; we have not assumed it is an application defect.

**Transfer**: New `dot-qa/image-evidence.js` and `test/image-evidence.test.js`. Updated `test/specs/dot-experiment.test.js`, `dot-qa/run.js`, and `dot-qa/report-package.js`.

**Validate before Sauce:**
```bash
node --test test/phase2.test.js test/phase3.test.js test/phase4.test.js test/image-evidence.test.js
```

Then run one representative experiment at 1366x768 and inspect `package/index.html` for the image comparison. Do not publish to SharePoint or attribute baseline issues to the experiment without reviewing the evidence. The change preserves all original images as diagnostic findings; it does not automatically ignore or repair broken assets. Note that `document.images` is not a comprehensive check for CSS background images and only reflects what had loaded at inspection time.

## Operational QA release: viewport presets and concise results (December 2026)

The goal is **fast, proactive cross-browser testing**, not a forensic analysis of every harmless image placeholder. The original checks, diagnostic evidence, Sauce video walkthroughs and conservative release-review rules remain intact.

**New file:** `dot-qa/viewport-presets.js`
**Updated:** `dot-qa/run.js`, `dot-qa/report-package.js`
**New tests:** `test/operational-qa.test.js`

### Pick one operating mode

- `--preset quick` (default): `1366x768`; 4 browsers × baseline/variation = 8 Sauce sessions.
- `--preset standard`: `1366x768,1024x768`; 16 Sauce sessions.
- `--preset expanded`: `1366x768,1024x768,768x900`; 24 Sauce sessions.
- `--viewports 1366x768,1024x768`: explicit custom override. Requires 1–8 unique viewport sizes within current runner bounds.

All viewport sizes are **CSS viewport sizes on desktop Sauce browser capabilities**, NOT actual tablet/mobile OS/device testing. Narrow desktop viewports can be rejected by browser minimum-window-size constraints; only 1366x768 has been confirmed in the current environment. Any new viewport must be verified before adopting it as routine coverage.

Example:
```bash
node dot-qa/run.js --url 'YOUR_APPROVED_PREVIEW_URL' --preset standard
```
Preflight unit tests:
```bash
node --test test/phase2.test.js test/phase3.test.js test/phase4.test.js test/image-evidence.test.js test/operational-qa.test.js
```

### Report changes

`package/index.html` now starts with **Run at a glance**:
- Completed versus expected browser experiences (execution health)
- Count of confirmed new failed image-resource fingerprints in variation (one detector, not a comprehensive regression count)
- Mandatory QA coverage
- Collapsible browser/viewport operational matrix

`package/results.json` includes an `operational` object; `package/sharepoint-result.json` adds `executionComplete`, `experiencesCompleted`, `experiencesExpected`, `browserViewportPairs`, and `newBrokenImageRegressions`. Existing fields are preserved; **no SharePoint posting or Box upload is implemented by this release**.

A browser execution marked COMPLETED means its automation procedure finished; this is not the same as QA PASS. `overallStatus` remains `REVIEW_REQUIRED` while mandatory checks are pending, and existing peer-review/publishing controls remain in force.

**Next priority after testing the standard preset:** approved Box upload and SharePoint link/status writeback, with a production-safe destination and service identity. Do not automatically upload locally captured confidential screenshots or videos before authorization.

## Responsive-first viewport presets (December 2026, supersedes earlier presets)

USAA's primary QA objective is cross-browser validation of **responsive layouts**. Device-lab testing is not required for this rollout. Viewport profiles now cover familiar desktop, tablet-width and phone-width breakpoints using the existing four desktop browsers.

- `quick`: 1440x900, 768x1024, 390x844 (24 Sauce sessions, baseline+variation).
- `standard`: 1440x900, 1280x720, 1024x768, 768x1024, 430x932, 390x844 (48 sessions).
- `expanded`: 1920x1080, 1440x900, 1280x720, 1024x768, 768x1024, 430x932, 390x844, 360x800 (64 sessions).

**Do not start with a preset.** Verify narrow CSS viewport calibration first using the existing runner with `--viewports 390x844` (8 remote sessions). Then check `768x1024`. Desktop remote browsers can enforce minimum window sizes, which may prevent true CSS widths under ~500 px. The runner currently marks viewport mismatches as failures, and this is **not a website defect**. An authorized browser-emulation approach might be necessary for narrow widths; validate capabilities and browser behavior before treating those sessions as responsive coverage. Real mobile touch/browser-engine behavior is out of scope.

After confirming exact CSS dimensions on all required browsers, run `--preset quick` for routine smoke testing. Use `standard` for prelaunch or complex releases. The current runner launches a separate baseline+variation pair for every viewport, so these presets cost 24/48/64 Sauce sessions respectively. We should optimize to reuse sessions or reduce browser combinations later if this is too slow.

Install: replace `dot-qa/viewport-presets.js` and `test/operational-qa.test.js`. The `run.js` from the previous operational QA release already understands these profiles; transfer it and `dot-qa/report-package.js` as well if not already installed. Run `node --test test/operational-qa.test.js` before Sauce Labs.

## Narrow-viewport Chromium CDP pilot (December 2026)

Our desktop window resize calibration reaches 768x1024 in four browsers but cannot reach 390x844 in Chrome, Edge or Firefox on Sauce virtual desktops. Safari has completed 390x844. Do not run the Quick preset yet.

For a cost-controlled, isolated **Chrome-only capability test**, transfer these updated files:
- `dot-qa/run.js` (adds `--browsers` and `--viewport-method`)
- `dot-qa/wdio-environment.conf.mjs` (filters browser capabilities, enables Sauce `devTools` only when CDP explicitly selected)
- `test/specs/dot-experiment.test.js` (opt-in Chromium CDP override, exact `innerWidth`/`innerHeight` verification)

From the approved Mac:
```bash
node dot-qa/run.js --url 'YOUR_APPROVED_PREVIEW_URL' --viewports 390x844 --browsers chrome --viewport-method cdp
```
This uses **two Sauce sessions** (Chrome baseline and variation), not eight. The command may report `VIEWPORT_UNSUPPORTED`: WebdriverIO 8's `browser.cdp` command is not guaranteed to exist in a remote cloud WebDriver session even when Sauce exposes CDP. This is a capability **pilot**, not a claim that remote CDP bridging works. If unavailable, stop and inspect the session capabilities and supported CDP/BiDi transport; do not rerun the same test. This code does not connect directly to Sauce via a new WebSocket or install dependencies.

`--viewport-method auto` continues the original window-resizing approach unchanged for desktop/tablet and Safari. `--viewport-method cdp` is only for Chrome or Microsoft Edge. Do not use it with Firefox or Safari. The browser/viewport report remains conservative: a missing CDP bridge is BLOCKED and never a responsive PASS.

## Approved report handoff (December 2026)

The existing DOT QA run already writes a checksum manifest and self-contained HTML report under `qa-results/runs/<run-id>/package/`. A new independent local handoff script verifies package integrity and offers **explicit, optional** local copies for use with an approved Box Drive synchronized folder. It does not upload through the Box API, confirm cloud synchronization, or write SharePoint list items.

New files:
- `dot-qa/report-handoff.js`
- `test/report-handoff.test.js`

To test without external services:
```bash
node --test test/report-handoff.test.js
```

To inspect the latest package (paste the full path printed by your prior run; keep it local):
```bash
node dot-qa/report-handoff.js --package '/full/path/to/qa-results/runs/RUN-ID/package'
```

The default is **DRY_RUN**. It checks each file's length and SHA-256 against `manifest.json`, validates the SharePoint payload is unpublished, and displays a concise, non-sensitive package summary.

**Only after** the destination and report data handling have been approved, a user can copy a package into an existing approved Box Drive folder:
```bash
node dot-qa/report-handoff.js --package '/full/path/to/qa-results/runs/RUN-ID/package' --copy-to '/full/path/to/APPROVED-BOX-DRIVE-FOLDER' --confirm-approved-destination
```

The destination folder must already exist. A new `dot-qa-RUN-ID` child folder is created without overwriting previous data. Copies are verified against the manifest, and partially copied folders are cleaned up on error. The command prints `COPIED_LOCAL_ONLY`: this is **not** evidence of Box cloud sync or successful SharePoint writeback. Do not use the copy option before confirming Box destination permissions, screenshot handling and access controls. Never move live member data to an unauthorized location.

The package includes an existing `sharepoint-result.json` with conservative `qaPassed`, `status`, execution totals, and `sharepointWriteStatus:NOT_ATTEMPTED`. The current build **does not post it**. The next integration milestone requires confirming the existing SharePoint list's column names, its approved Power Automate trigger/permissions, Box report link format, and how the runner's run ID maps to the experiment request record. Preserve existing review/publish segregation.

## Mobile-width coverage using Sauce Labs virtual browsers (December 2026)

The desktop resize method cannot reach a 390px CSS viewport on all Sauce desktop browsers. USAA's Sauce Labs account has iOS/Android browser testing available. Before any more viewport emulation or WebdriverIO upgrade, run a **separate virtual-mobile pilot** using the already installed WDIO 8 dependencies.

New:
- `dot-qa/mobile-pilot-capabilities.js`
- `dot-qa/wdio-mobile-pilot.conf.mjs`
- `dot-qa/run-mobile-pilot.js`
- `test/specs/dot-mobile-viewport-pilot.test.js`
- `test/mobile-pilot.test.js`

This pilot keeps the production desktop runner, desktop Sauce capability matrix, report format and peer-review rules unchanged. It does **not** use `setWindowSize`, `browser.cdp`, or WebdriverIO 9. It uses Sauce Labs virtual-device Appium mobile-web capabilities (iOS Safari or Android Chrome) and measures `window.innerWidth`, `window.innerHeight` and horizontal overflow. It does not require **exactly 390px**: actual mobile CSS width depends on the selected simulator/emulator, browser and page viewport settings.

1. Obtain **exact** iOS/Android virtual device names and OS versions from the Sauce Labs Platform Configurator, with Appium, Web Testing and Virtual Device selected. Do not guess supported names or copy a real-device capability into a virtual-device run.
2. Run the local unit test:
```bash
node --test test/mobile-pilot.test.js
```
3. Run the iOS pilot from the project root, replacing placeholders with approved Configurator values:
```bash
node dot-qa/run-mobile-pilot.js --platform ios --device-name 'EXACT_IOS_SIMULATOR_NAME' --os-version 'IOS_VERSION' --url 'YOUR_APPROVED_RWWW_PREVIEW_URL'
```
4. After iOS works, try Android with its own exact Configurator name/version:
```bash
node dot-qa/run-mobile-pilot.js --platform android --device-name 'EXACT_ANDROID_EMULATOR_NAME' --os-version 'ANDROID_VERSION' --url 'YOUR_APPROVED_RWWW_PREVIEW_URL'
```

Each platform pilot requests **two Sauce sessions** (baseline then variation). The selected virtual device's native CSS viewport is logged without storing or printing the preview URL from test code. Sauce/WebDriver logs can still contain private parameters, so keep logs and recordings internal. The staging tunnel name/owner used by the existing desktop runner is selected for rwww, but virtual device connectivity to that tunnel is **not yet verified**.

A completed pilot proves only that Sauce opened the mobile browser, the page displayed main content and the viewport evidence was captured. **It does not prove the correct Optimizely variation was applied, the full QA suite passed, or the Box/SharePoint handoff completed.** Next implementation after both pilots succeed is integrating mobile-specific snapshots and baselines with the existing report, without assuming desktop window sizing.

## Current-device configuration and responsive run policy (December 2026)

The verified virtual-device pilots succeeded on:
- iOS Safari: `iPhone 16 Simulator`, iOS `18.6`, Appium `2.11.3`
- Android Chrome: `Google Pixel 8 Emulator`, Android `15.0`, Appium `3.8.0`

Their settings are now centrally stored in `dot-qa/mobile-devices.json`. The `verified` profile retains these known-good fallbacks. The `current` profile is intentionally `null` for both platforms until an exact recent simulator/emulator name, OS version and compatible Appium version are copied from the **USAA Sauce Labs Platform Configurator** and validated. Do not assume the newest OS version is the largest share of member sessions; prioritize available stable devices and refine with member analytics.

Files:
- New `dot-qa/mobile-devices.json`, `dot-qa/mobile-device-profiles.js`
- Updated `dot-qa/mobile-pilot-capabilities.js`, `dot-qa/wdio-mobile-pilot.conf.js`, `dot-qa/run-mobile-pilot.js`, `test/mobile-pilot.test.js`
- Updated `dot-qa/viewport-presets.js`, `test/operational-qa.test.js`

From the original project root:
```bash
node --test test/mobile-pilot.test.js test/operational-qa.test.js
node dot-qa/run-mobile-pilot.js --platform ios --profile verified --url 'YOUR_APPROVED_PREVIEW_URL'
node dot-qa/run-mobile-pilot.js --platform android --profile verified --url 'YOUR_APPROVED_PREVIEW_URL'
```
Each mobile pilot runs baseline and variation. It is still a *connectivity and viewport/content pilot*, NOT the complete Optimizely regression suite. A `current` profile without verified selections fails immediately without creating any Sauce session.

To activate newer devices, manually edit the two `current` entries in your local approved copy of `mobile-devices.json`, e.g.:
```json
"current": {
  "ios": {"deviceName":"EXACT_SAUCE_IPHONE_SIMULATOR","platformVersion":"SELECTED_IOS_VERSION","appiumVersion":"CONFIGURATOR_APPIUM_VERSION","armRequired":true},
  "android": {"deviceName":"EXACT_SAUCE_ANDROID_EMULATOR","platformVersion":"SELECTED_ANDROID_VERSION","appiumVersion":"CONFIGURATOR_APPIUM_VERSION"}
}
```
The placeholder values in this **example** are not runnable. Use only exact values currently displayed in the authorized Configurator. Then run a single platform at a time with `--profile current`. Keep the previous verified profile until both new pilots pass.

The desktop `quick` preset is now `1366x768,768x1024` (16 Sauce browser sessions). Desktop `standard` is `1366x768,1024x768,768x1024`; `expanded` adds further desktop/tablet widths requiring separate verification. Desktop presets intentionally **do not** include 390px/430px windows because Chrome, Firefox and Edge cannot attain those using the currently available desktop window-resizing method. Mobile is tested through the native virtual browsers instead.

**Not yet completed:** automated single-command combined desktop/mobile execution, shared full QA assertions on virtual devices, mobile screenshot collection and a unified report. The mobile pilots must be promoted into the main validation/reporting pipeline only after current devices are verified; do not treat separate pilot success as a complete mobile experiment QA PASS.
