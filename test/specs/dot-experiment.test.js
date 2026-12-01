'use strict';
const fs = require('fs');
const path = require('path');
const { requirePublicUsaaUrl, createBaselineUrl } = require('../../dot-qa/url');
const { acceptCookies } = require('../../dot-qa/cookie-consent');
const { inspectOptimizelyState } = require('../../dot-qa/optimizely-state');
const { validateVariationIdentity } = require('../../dot-qa/variation-validation');
const { recordPageWalkthrough } = require('../../dot-qa/video-walkthrough');
const { collectDomInventory } = require('../../dot-qa/dom-inventory');
const { inspectResponsiveLayout } = require('../../dot-qa/responsive-layout');
const { startRuntimeMonitor, inspectRuntimeMonitor, classifyRuntime } = require('../../dot-qa/runtime-monitor');
const { inspectNetworkResources, classifyNetwork } = require('../../dot-qa/network-health');
const { inspectSafeInteractions, classifySafeInteractions } = require('../../dot-qa/interaction-readiness');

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

async function waitForRenderedPage() {
  // Responsive pages can legitimately keep changing their document height,
  // link count and background loaders. Do not mistake that for missing content.
  let consecutive = 0;
  let last = null;
  await browser.waitUntil(async () => {
    last = await browser.execute(() => {
      const visible = element => {
        if (!element) return false;
        const rect = element.getBoundingClientRect();
        const css = getComputedStyle(element);
        return rect.width > 0 && rect.height > 0 &&
          css.display !== 'none' && css.visibility !== 'hidden';
      };
      const headings = [...document.querySelectorAll('h1, main h2')]
        .filter(visible);
      const main = document.querySelector('main, [role="main"]');
      const candidate = main && visible(main) ? main : document.body;
      const bodyText = (candidate?.innerText || '').trim();
      // A spinner in a nonblocking widget is diagnostic, not a reason to
      // reject a page with a visible heading and substantial main content.
      const activeIndicators = [...document.querySelectorAll(
        '[role="progressbar"], [aria-busy="true"]'
      )].filter(visible).length;
      return {
        complete: document.readyState === 'complete',
        domReady: ['interactive','complete'].includes(document.readyState),
        hasHeading: headings.length > 0,
        hasMainContent: bodyText.length > 120,
        activeIndicators,
        bodyLength: bodyText.length
      };
    });
    const usable = last.domReady && last.hasHeading && last.hasMainContent;
    consecutive = usable ? consecutive + 1 : 0;
    return consecutive >= 3;
  }, {
    timeout: 20000,
    interval: 750,
    timeoutMsg: 'Visible heading and substantive main content not available'
  });
  return last;
}

async function inspect() {
  return browser.execute(() => {
    const sanitize = raw => {
      try {
        const url = new URL(raw, location.href);
        if (!['http:', 'https:'].includes(url.protocol)) return url.protocol + '[value redacted]';
        return url.origin + url.pathname + (url.search ? '?[query redacted]' : '');
      } catch { return '[invalid destination]'; }
    };
    const links = [...document.querySelectorAll('a[href]')].map(a => {
      const raw = (a.getAttribute('href') || '').trim();
      const label = (a.innerText || a.getAttribute('aria-label') || '')
        .trim().replace(/\s+/g, ' ').slice(0, 100);
      let issue = null;
      if (!raw || raw === '#') issue = 'Placeholder';
      else if (/^javascript:/i.test(raw)) issue = 'JavaScript URL';
      else if (/^https?:\/\/tel:/i.test(raw)) issue = 'Suspicious telephone destination';
      else {
        try {
          const protocol = new URL(raw, location.href).protocol;
          if (!['http:', 'https:', 'mailto:', 'tel:'].includes(protocol)) issue = 'Unexpected protocol';
        } catch { issue = 'Malformed URL'; }
      }
      return { label, destination: sanitize(raw), issue };
    });
    const images=[...document.images];
    const fingerprint=source=>{
      if(!String(source||'').trim())return null;
      try{
        const u=new URL(String(source),location.href);
        if(!['http:','https:'].includes(u.protocol))return null;
        const plain=u.origin+u.pathname;
        let h=2166136261;
        for(let n=0;n<plain.length;n++)h=Math.imul(h^plain.charCodeAt(n),16777619);
        return (h>>>0).toString(16);
      }catch{return null;}
    };
    const describe=i=>{
      const rect=i.getBoundingClientRect();
      const style=getComputedStyle(i);
      return {
        fingerprint:fingerprint(i.currentSrc||i.getAttribute('src')),
        visible:rect.width>0 && rect.height>0 &&
          style.display!=='none' && style.visibility!=='hidden',
        width:Math.round(rect.width),height:Math.round(rect.height),
        // Do not store URL, alt text, or other potentially sensitive data.
        kind:'image'
      };
    };
    const failed=[],placeholders=[],pending=[],otherUnidentified=[];
    for(const img of images){
      if(img.naturalWidth>0)continue;
      const raw=String(img.currentSrc||img.getAttribute('src')||'').trim();
      const declared=String(img.getAttribute('srcset')||'').trim();
      const src=raw||declared;
      // An empty source or a srcset awaiting selection is not a failed HTTP request.
      if(!src){placeholders.push(describe(img));continue;}
      if(!img.complete){pending.push(describe(img));continue;}
      const diagnostic=describe(img);
      if(diagnostic.fingerprint)failed.push(diagnostic);
      else otherUnidentified.push(diagnostic); // data:, blob:, malformed etc.
    }
    const bound=items=>items.slice(0,60);
    const imageEvidence={
      broken:bound(failed),placeholders:bound(placeholders),
      pending:bound(pending),otherUnidentified:bound(otherUnidentified),
      truncated:[failed,placeholders,pending,otherUnidentified]
        .some(items=>items.length>60),
      unidentified:otherUnidentified.length,
      placeholderCount:placeholders.length,
      pendingCount:pending.length,
      failedResourceCount:failed.length
    };
    const doc = document.documentElement;
    return {
      title: document.title.slice(0, 150),
      ready: ['interactive','complete'].includes(document.readyState),
      hasContent: Boolean(document.body?.innerText.trim()),
      viewport: { width: window.innerWidth, height: window.innerHeight },
      brokenImageCount: failed.length,
      imageEvidence,
      horizontalOverflow: Math.max(0, doc.scrollWidth - doc.clientWidth),
      links
    };
  });
}

async function scrollCheck() {
  const max = await browser.execute(() => Math.max(0,
    document.documentElement.scrollHeight - window.innerHeight));
  if (max <= 2) return 'Not applicable';
  await browser.execute(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await browser.waitUntil(() => browser.execute(() =>
    window.scrollY >= document.documentElement.scrollHeight - window.innerHeight - 8
  ), { timeout: 7000 });
  await browser.execute(() => window.scrollTo(0, 0));
  await browser.waitUntil(() => browser.execute(() => window.scrollY <= 5), { timeout: 7000 });
  return 'Passed';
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
      report.checks.renderReady = 'Not verified';
      report.executionStage = 'page-stabilization';
      const readiness = await waitForRenderedPage();
      report.checks.renderReady = 'Passed';
      report.readiness = readiness;
      if (readiness.activeIndicators > 0) report.notes.push(
        'Background loading indicators remained visible after main content rendered; inspect screenshots if relevant');
      if (!readiness.complete) report.notes.push(
        'Document remained interactive; rendered content passed stability checks but some resources may still be loading');
      try {
        report.runtimeMonitorSetup=await startRuntimeMonitor(browser);
      } catch(error) {
        report.notes.push('Runtime monitor could not initialize');
        report.runtimeMonitorSetup={installed:false};
      }
      // Preserve evidence before the consent interaction.
      const initial = `${prefix}-before-consent.png`;
      await browser.saveScreenshot(path.join(shots, initial));
      report.screenshots.beforeConsent = `screenshots/${initial}`;
      report.consent = await acceptCookies(browser);
      report.checks.cookieConsent = report.consent.clicked
        ? 'Accept Cookies selected'
        : 'Not shown (review if banner remains)';
      // Consent can change page layout or analytics behavior.
      if (report.consent.clicked) {
        await waitForRenderedPage();
      }
      report.executionStage = 'page-inspection';
      const page = await inspect();
      report.page = page;
      report.optimizely = await inspectOptimizelyState(browser);
      const os = report.optimizely;
      report.checks.optimizelySdk = os.sdkAvailable
        ? 'Detected' : 'Not detected';
      report.checks.activeExperimentCount = String(os.activeExperiments.length);
      report.checks.activeCampaignCount = String(os.activeCampaigns.length);
      report.checks.previewLayerMatch = mode === 'baseline'
        ? 'Not applicable (disabled baseline)'
        : !os.previewLayerIds.length ? 'Not determined (preview layer ID unavailable)'
        : os.matchedPreviewLayer ? 'Active ID matched preview layer (review required)'
        : 'Unconfirmed (no active ID matched preview layer)';
      const identity = validateVariationIdentity(os, mode,
        process.env.DOT_QA_EXPECT_EXPERIMENT || null,
        process.env.DOT_QA_EXPECT_VARIATION || null);
      report.checks.variationIdentity = identity.status;
      report.variationIdentityMatched = identity.matched;
      report.notes.push('Assignment verification uses Optimizely state. It does not prove that intended DOM changes executed or any metric fired.');
      report.checks.viewport = page.viewport.width === width && page.viewport.height === height ? 'Passed' : 'Failed';
      report.checks.page = page.ready && page.hasContent ? 'Passed' : 'Failed';
      // Broken assets are recorded, but only a baseline-versus-variation
      // comparison can establish whether a regression is experiment-specific.
      report.checks.images = page.brokenImageCount ||
        page.imageEvidence.placeholderCount || page.imageEvidence.pendingCount ||
        page.imageEvidence.unidentified || page.imageEvidence.truncated
        ? 'Needs review' : 'Passed';
      report.checks.overflow = page.horizontalOverflow > 2 ? 'Failed' : 'Passed';
      report.checks.links = page.links.some(link => link.issue) ? 'Needs review' : 'Passed';
      // Phase 3: capture a bounded public-page inventory and potential
      // responsive issues before scrolling changes sticky/animated content.
      try {
        report.domInventory = await collectDomInventory(browser);
        report.checks.domInventory = report.domInventory.truncated ?
          'Needs review' : 'Passed';
      } catch (error) {
        report.checks.domInventory = 'Needs review';
        report.notes.push('DOM inventory unavailable: '+String(error.message||'Error')
          .replace(/https?:\/\/[^\s"'<>]+/g,'[URL redacted]').slice(0,160));
      }
      try {
        report.responsive = await inspectResponsiveLayout(browser);
        report.checks.responsiveLayout = report.responsive.classification === 'PASS'
          ? 'Passed' : 'Needs review';
      } catch (error) {
        report.checks.responsiveLayout = 'Needs review';
        report.notes.push('Responsive scan unavailable: '+String(error.message||'Error')
          .replace(/https?:\/\/[^\s"'<>]+/g,'[URL redacted]').slice(0,160));
      }
      // Phase 4: safe structural interaction scan, no navigation or clicks.
      try {
        report.interactionReadiness=await inspectSafeInteractions(browser);
        report.checks.interactionReadiness=classifySafeInteractions(report.interactionReadiness);
      } catch (error) {
        report.checks.interactionReadiness='Needs review';
        report.notes.push('Interaction readiness scan unavailable');
      }
      // Screenshot reflects the actual post-consent page, not hidden DOM elements.
      const top = `${prefix}-top.png`;
      await browser.saveScreenshot(path.join(shots, top));
      report.screenshots.top = `screenshots/${top}`;
      report.notes.push('Consent uses the actual Accept Cookies control when available; no masking or synthetic cookie changes were performed.');
      // A visible preview badge is indicative of preview UI, NOT proof the variation applied.
      report.checks.previewUiDetected = await browser.execute(() =>
        [...document.querySelectorAll('body *')].some(el => el.children.length === 0 &&
          /welcome to optimizely qa/i.test(el.textContent || ''))
      ) ? 'Detected (not variation verified)' : 'Not detected';
      const maxScroll = await browser.execute(() =>
        document.documentElement.scrollHeight - window.innerHeight);
      if (maxScroll > 2) {
        await browser.execute(() => window.scrollTo(0, document.documentElement.scrollHeight));
        await browser.pause(350);
        const bottom = `${prefix}-bottom.png`;
        await browser.saveScreenshot(path.join(shots, bottom));
        report.screenshots.bottom = `screenshots/${bottom}`;
      }
      report.checks.scrolling = await scrollCheck();
      // Sauce Labs normally records every desktop session. Give reviewers a
      // controlled visual walk-through, without generating dozens of images.
      report.executionStage = 'video-walkthrough';
      report.videoWalkthrough = await recordPageWalkthrough(browser);
      report.checks.fullPageCoverage = report.videoWalkthrough.complete
        ? 'Passed' : 'Needs review';
      if (!report.videoWalkthrough.complete) report.notes.push(
        'Video walkthrough did not reach document end: '+report.videoWalkthrough.reason);
      // Passive runtime and resource observations occur after consent and
      // the walkthrough, allowing time to observe dynamic page behavior.
      // Initial page-load errors can be missed, so they are not marked PASS.
      try {
        report.runtimeDiagnostics=await inspectRuntimeMonitor(browser);
        report.checks.javascriptErrors=classifyRuntime(report.runtimeDiagnostics);
      } catch(error) {
        report.checks.javascriptErrors='Needs review';
        report.notes.push('Runtime error monitor observation unavailable');
      }
      try {
        report.networkDiagnostics=await inspectNetworkResources(browser);
        report.checks.networkErrors=classifyNetwork(report.networkDiagnostics);
      } catch(error) {
        report.checks.networkErrors='Needs review';
        report.notes.push('Network status observation unavailable');
      }
      for (const item of ['optimizelyMetrics', 'ctaInteractions', 'visualRegression']) {
        report.checks[item] = 'Not tested';
      }
      report.status = ['renderReady','viewport','page','overflow','scrolling'].some(k =>
        report.checks[k] === 'Failed') ? 'Failed' : 'Passed with review';
      if (identity.matched === false && mode === 'variation') {
        report.status = 'Failed';
        throw new Error('Optimizely variation assignment was not confirmed');
      }
      if (report.status === 'Failed') throw new Error('Core page validation failed');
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
