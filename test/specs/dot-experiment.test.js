'use strict';
const fs = require('fs');
const path = require('path');
const { requirePublicUsaaUrl, createBaselineUrl } = require('../../dot-qa/url');
const { validatePage } = require('../../dot-qa/shared-page-validation');

const mode = process.env.DOT_QA_MODE;
const width = Number(process.env.DOT_QA_WIDTH);
const height = Number(process.env.DOT_QA_HEIGHT);
const output = process.env.DOT_QA_OUTPUT;

function redactedDestination(raw) {
  try {
    const url = new URL(raw, 'https://www.usaa.com/');
    if (!['http:', 'https:'].includes(url.protocol)) return url.protocol + '[value redacted]';
    return url.origin + url.pathname + (url.search ? '?[query redacted]' : '');
  } catch {
    return '[invalid destination]';
  }
}

async function calibrateChromiumCdp() {
  const name=String(browser.capabilities.browserName||'').toLowerCase();
  if(!['chrome','microsoftedge'].includes(name))
    throw new Error('VIEWPORT_UNSUPPORTED: CDP pilot applies only to Chrome and Edge');
  // WDIO 8 does not universally expose this method for cloud WebDriver sessions.
  // Do not pretend resizing succeeded if the CDP bridge is unavailable.
  if(typeof browser.cdp!=='function')
    throw new Error('VIEWPORT_UNSUPPORTED: remote CDP command bridge unavailable in this WebdriverIO session');
  try {
    await browser.cdp('Emulation','setDeviceMetricsOverride',{
      width,height,deviceScaleFactor:1,mobile:false
    });
  } catch (error) {
    throw new Error('VIEWPORT_UNSUPPORTED: remote CDP viewport override was rejected ('+
      String(error.name||'command error').slice(0,60)+')');
  }
  const actual=await browser.execute(()=>({
    width:window.innerWidth,height:window.innerHeight
  }));
  if(actual.width!==width||actual.height!==height)
    throw new Error('VIEWPORT_UNSUPPORTED: CDP requested '+width+'x'+height+
      ', observed '+actual.width+'x'+actual.height);
  return actual;
}

async function calibrate() {
  const method=process.env.DOT_QA_VIEWPORT_METHOD||'auto';
  if(method==='cdp') return calibrateChromiumCdp();
  let outerWidth = width, outerHeight = height;
  let last = null;
  let stagnant = 0;
  for (let attempt = 0; attempt < 6; attempt++) {
    // When a desktop browser enforces a minimum window width, repeatedly
    // subtracting the mismatch can produce a negative WebDriver dimension.
    // Treat this as unavailable viewport coverage, not a website regression.
    if (!Number.isInteger(outerWidth) || !Number.isInteger(outerHeight) ||
        outerWidth < 1 || outerHeight < 1) {
      throw new Error('VIEWPORT_UNSUPPORTED: requested '+width+'x'+height+
        ', observed '+(last ? last.width+'x'+last.height : 'unknown')+
        '; browser window minimum prevented calibration');
    }
    await browser.setWindowSize(outerWidth, outerHeight);
    const viewport = await browser.execute(() => ({
      width: window.innerWidth, height: window.innerHeight
    }));
    if (viewport.width === width && viewport.height === height) return viewport;
    stagnant = last && last.width === viewport.width &&
      last.height === viewport.height ? stagnant + 1 : 0;
    last = viewport;
    if (stagnant >= 2) break;
    outerWidth += width - viewport.width;
    outerHeight += height - viewport.height;
  }
  throw new Error('VIEWPORT_UNSUPPORTED: requested '+width+'x'+height+
    ', observed '+(last ? last.width+'x'+last.height : 'unknown')+
    '; cannot reach exact CSS viewport using desktop window resizing');
}

describe('DOT public-page experiment QA', () => {
  it('captures experiment evidence at the requested CSS viewport', async () => {
    if (!['baseline','variation'].includes(mode) || !Number.isInteger(width) ||
        !Number.isInteger(height) || !output || !path.isAbsolute(output)) {
      throw new Error('Missing DOT QA execution settings');
    }
    const preview = requirePublicUsaaUrl(process.env.DOT_QA_URL).toString();
    const target = mode === 'baseline' ? createBaselineUrl(preview) : preview;
    const browserName = String(browser.capabilities.browserName || 'unknown')
      .toLowerCase().replace(/[^a-z0-9-]/g, '-');
    const prefix = `${browserName}-${mode}-${width}x${height}`;
    const shots = path.join(output, 'screenshots');
    const snapshots = path.join(output, 'snapshots');
    fs.mkdirSync(shots, { recursive: true, mode: 0o700 });
    fs.mkdirSync(snapshots, { recursive: true, mode: 0o700 });
    const report = { browser: browserName, mode, viewportTarget: `${width}x${height}`,
      status: 'Blocked', checks: {}, screenshots: {}, notes: [] };
    try {
      // Persist only Sauce job ID, not preview URLs or credentials.
      report.sauceJobId = typeof browser.sessionId === 'string' &&
        /^[a-f0-9-]{12,128}$/i.test(browser.sessionId)
        ? browser.sessionId : null;
      report.executionStage = 'navigation';
      await browser.url(target);
      report.executionStage = 'document-readiness';
      // Some Safari sessions remain "interactive" when a third-party
      // resource never finishes. Allow DOM availability here; the separate
      // visible-content/loading/stability gate still determines readiness.
      report.documentReadiness = await browser.waitUntil(
        () => browser.execute(() => ({
          state:document.readyState,
          hasBody:!!document.body
        })).then(result => !!result.hasBody &&
          ['interactive','complete'].includes(result.state)),
        { timeout: 30000, timeoutMsg:'Document body not available within 30 seconds' }
      );
      report.executionStage = 'viewport-calibration';
      report.viewportMethod=process.env.DOT_QA_VIEWPORT_METHOD||'auto';
      report.viewportActual=await calibrate();
      await validatePage({browser,report,mode,prefix,shots,
        viewportMatches: viewport=>viewport.width===width&&viewport.height===height,
        expectedExperiment:process.env.DOT_QA_EXPECT_EXPERIMENT||null,
        expectedVariation:process.env.DOT_QA_EXPECT_VARIATION||null});
    } catch (error) {
      // Remote-session termination is an infrastructure interruption, not
      // evidence that the website or experiment failed a QA assertion.
      const message = String(error.message || 'Unknown failure');
      const viewportUnsupported = /^VIEWPORT_UNSUPPORTED:/.test(message);
      const sessionUnavailable =
        /session.*(?:already finished|no such session|invalid session id|terminated|does not exist|deleted|closed)/i.test(message) ||
        /(?:session.*(?:can't|cannot) receive further commands)/i.test(message);
      // Preserve confirmed site/variation assertion failures. Unexpected
      // command exceptions, session loss and timeouts are inconclusive QA
      // executions, not confirmed website failures.
      const confirmedFailure = report.status === 'Failed' &&
        (['renderReady','viewport','page','overflow','scrolling'].some(k =>
          report.checks[k] === 'Failed') ||
          (mode === 'variation' && report.variationIdentityMatched === false));
      report.status = confirmedFailure ? 'Failed' : 'Blocked';
      if (!confirmedFailure) {
        report.executionErrorKind = viewportUnsupported ? 'VIEWPORT_UNSUPPORTED'
          : sessionUnavailable ? 'REMOTE_SESSION_UNAVAILABLE' : 'INCOMPLETE_EXECUTION';
        if (!report.checks.fullPageCoverage)
          report.checks.fullPageCoverage = 'Blocked';
      }
      report.notes.push('Interrupted during: '+(report.executionStage||'unknown'));
      report.notes.push(String(error.message || 'Unknown failure')
        .replace(/https?:\/\/[^\s"'<>]+/g, '[URL redacted]').slice(0, 300));
      throw error;
    } finally {
      fs.writeFileSync(path.join(snapshots, prefix + '.json'), JSON.stringify(report, null, 2), { mode: 0o600 });
      console.log(`DOT QA snapshot: ${prefix} (${report.status})`);
    }
  });
});
