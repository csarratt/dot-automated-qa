# Isolated WebdriverIO 9 responsive viewport compatibility test

**Purpose:** Verify that an authorized Sauce Labs Chrome session can establish an exact `390x844` CSS viewport using WebdriverIO 9's `setViewport` and WebDriver BiDi. It is NOT a replacement for DOT Automated QA, not a browser/device certification, and not a publish approval.

The established project root stays on WebdriverIO 8. No root `package.json`, `package-lock.json`, `wdio.conf.js`, or `dot-qa/run.js` is altered by this prototype. Packages install ONLY under `compat/wdio9`.

## Installation

Copy the entire `compat/wdio9/` directory to the same location relative to the existing work project root. The prototype intentionally imports the local established `../../wdio.conf.js`, `../../dot-qa/url.js` and `../../dot-qa/sauce-credentials.js`; it will not run in a detached folder.

Only when company policy permits installation of these packages:

```bash
cd "compat/wdio9"
npm install
npm run test:unit
```

**Do not install packages from the root or use npm upgrade in the existing WDIO 8 application.**

## Test

From `compat/wdio9`:

```bash
npm run pilot -- --url 'YOUR_APPROVED_RWWW_PREVIEW_URL'
```

The pilot launches **two** Chrome Sauce sessions, baseline then variation. It reuses the established Sauce credential resolver and staging tunnel selection. It navigates to the approved experiment URL and calls:

```js
await browser.setViewport({width:390,height:844})
```

Both `window.innerWidth` and `window.innerHeight` must match exactly; a missing BiDi connection or unsupported viewport cannot PASS. It does not execute the full existing QA suite.

If the 390-pixel test succeeds, first verify the video shows the intended responsive layout. We can then try Edge and Firefox in their own isolated sessions and plan a controlled migration. If it fails, do not repeatedly rerun; save the *redacted* error text and investigate the BiDi setup. Do not share private preview URLs, tokens, credentials or captured screenshots outside authorized channels.

This config depends on the established locally working capabilities and Sauce account. WebdriverIO v9 support does not itself guarantee every Sauce browser/version/OS combination accepts BiDi viewport emulation.

## Version boundary

The prototype pins **WebdriverIO 9.33.1** across its five dependencies. WebdriverIO 10 is current as of December 2026 but is not used here to avoid unrelated breaking changes. The separate `npm install` will create a lockfile under the compatibility directory on the work machine; keep it in the approved workspace.
