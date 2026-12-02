// WebdriverIO requires a named "config" export when loading this file.
// Keep the existing project's WDIO configuration unchanged.
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { config: base } = require('../wdio.conf.js');
const { requireSupportedUsaaUrl } = require('./url.js');

if (!base || !Array.isArray(base.capabilities)) {
  throw new Error('Expected capabilities in the existing wdio.conf.js');
}
const target = requireSupportedUsaaUrl(process.env.DOT_QA_URL);
const runway = target.hostname === 'rwww.usaa.com';
const chosen=(process.env.DOT_QA_BROWSERS||'chrome,microsoftedge,firefox,safari').split(',');
const useCdp=process.env.DOT_QA_VIEWPORT_METHOD==='cdp';
const nameOf=cap=>String(cap.browserName||'').toLowerCase();
const selected=base.capabilities.filter(cap=>chosen.includes(nameOf(cap)));
if(!selected.length || selected.length!==chosen.length)
  throw new Error('Selected browser capabilities unavailable in existing WDIO configuration');

export const config = {
  ...base,
  // Phase 4 adds additional remote commands to the existing full-page video.
  // Mocha's default 60s is too short for an entire Sauce Labs session.
  // This is a per-test timeout; command-specific waits remain bounded.
  mochaOpts: { ...(base.mochaOpts || {}), timeout: 240000 },
  capabilities: selected.map(cap => {
    const options = { ...(cap['sauce:options'] || {}) };
    // Video evidence is the primary review artifact for this QA runner.
    options.recordVideo = true;
    if(process.env.DOT_QA_SESSION_NAME)options.name=process.env.DOT_QA_SESSION_NAME;
    if(process.env.DOT_QA_BUILD_ID)options.build=process.env.DOT_QA_BUILD_ID;
    // Enable Sauce remote DevTools endpoint only for an explicit Chromium pilot.
    // Does not grant CDP APIs to WDIO automatically; the test verifies support.
    if (useCdp && ['chrome','microsoftedge'].includes(nameOf(cap)))
      options.devTools = true;
    // Keep Sauce Labs session visibility at its existing approved setting.
    delete options.tunnelName;
    delete options.tunnelOwner;
    if (runway) {
      options.tunnelName = 'usaa-stage-tunnel';
      options.tunnelOwner = 'usaa_admin';
    }
    return { ...cap, 'sauce:options': options };
  })
};
