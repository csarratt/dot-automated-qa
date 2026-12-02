'use strict';
const path = require('path');
const { acceptCookies } = require('./cookie-consent');
const { inspectOptimizelyState } = require('./optimizely-state');
const { validateVariationIdentity } = require('./variation-validation');
const { recordPageWalkthrough } = require('./video-walkthrough');
const { collectDomInventory } = require('./dom-inventory');
const { inspectResponsiveLayout } = require('./responsive-layout');
const { startRuntimeMonitor, inspectRuntimeMonitor, classifyRuntime } = require('./runtime-monitor');
const { inspectNetworkResources, classifyNetwork } = require('./network-health');
const { inspectSafeInteractions, classifySafeInteractions } = require('./interaction-readiness');

async function waitForRenderedPage(browser, timeout=20000) {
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
    timeout,
    interval: 750,
    timeoutMsg: 'Visible heading and substantive main content not available'
  });
  return last;
}

async function inspect(browser) {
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
      renderingFingerprint: {
        screenWidth:screen.width,screenHeight:screen.height,dpr:window.devicePixelRatio,
        visualWidth:window.visualViewport?.width??null,visualHeight:window.visualViewport?.height??null,
        visualScale:window.visualViewport?.scale??null,documentWidth:doc.scrollWidth,
        clientWidth:doc.clientWidth,viewportMeta:(document.querySelector('meta[name="viewport"]')?.content||'').replace(/[^a-zA-Z0-9.,=; _-]/g,'').slice(0,200)
      },
      brokenImageCount: failed.length,
      imageEvidence,
      horizontalOverflow: Math.max(0, doc.scrollWidth - doc.clientWidth),
      links
    };
  });
}

async function scrollCheck(browser) {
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


async function validatePage({browser,report,mode,prefix,shots,viewportMatches,readinessTimeout=20000,expectedExperiment=null,expectedVariation=null}) {
      report.checks.renderReady = 'Not verified';
      report.executionStage = 'page-stabilization';
      const readiness = await waitForRenderedPage(browser, readinessTimeout);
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
        await waitForRenderedPage(browser, readinessTimeout);
      }
      report.executionStage = 'page-inspection';
      report.executionStage = 'assignment-readiness';
      const started=Date.now();
      let attempts=0;
      let state;
      do {
        state=await inspectOptimizelyState(browser);
        attempts++;
        const result=validateVariationIdentity(state,mode,expectedExperiment,expectedVariation);
        if(mode==='baseline'||result.matched!==false||Date.now()-started>=30000)break;
        await browser.pause(1000);
      } while(true);
      report.assignmentReadiness={attempts,elapsedMs:Date.now()-started};
      report.optimizely=state;
      report.executionStage = 'page-inspection';
      const page = await inspect(browser);
      report.page = page;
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
        expectedExperiment, expectedVariation);
      report.checks.variationIdentity = identity.status;
      report.variationIdentityMatched = identity.matched;
      report.notes.push('Assignment verification uses Optimizely state. It does not prove that intended DOM changes executed or any metric fired.');
      report.checks.viewport = viewportMatches(page.viewport) ? 'Passed' : 'Failed';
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
      report.checks.scrolling = await scrollCheck(browser);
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
      if (identity.matched === false && mode === 'variation' && /^Mismatch/.test(identity.status) && os.sdkAvailable && !os.stateReadError) {
        report.status = 'Failed';
        throw new Error('Optimizely variation assignment was not confirmed');
      }
      if(mode==='variation'&&identity.matched!==true)report.notes.push('Expected variation identity not verified; comparison findings cannot be attributed to the experiment.');
      if (report.status === 'Failed') throw new Error('Core page validation failed');

}
module.exports={validatePage,waitForRenderedPage,inspect,scrollCheck};
