// Isolated WDIO 9 compatibility configuration. This file does NOT modify
// the existing WDIO 8 configuration or its dependencies.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require=createRequire(import.meta.url);
const path=require('node:path');
const {config:original}=require('../../wdio.conf.js');
const {requireSupportedUsaaUrl}=require('../../dot-qa/url.js');
const target=requireSupportedUsaaUrl(process.env.DOT_QA_URL||'');
const mode=process.env.DOT_QA_MODE;
if(!['baseline','variation'].includes(mode)) throw new Error('Pilot requires baseline or variation mode');
if(!original || !Array.isArray(original.capabilities))
  throw new Error('Existing WDIO config has no capabilities');
const cap=original.capabilities.find(x=>String(x.browserName||'').toLowerCase()==='chrome');
if(!cap)throw new Error('Existing WDIO config has no Chrome capability');
const existing=cap['sauce:options']||{};
const sauce={...existing,name:'DOT viewport compatibility Chrome '+mode,
  recordVideo:true};
// Preserve the already-approved Sauce tunnel for staging.
delete sauce.tunnelName;delete sauce.tunnelOwner;
if(target.hostname==='rwww.usaa.com'){
  sauce.tunnelName='usaa-stage-tunnel';sauce.tunnelOwner='usaa_admin';
}
// Use modern W3C BiDi, not WDIO 8 browser.cdp() or alternate proxies.
delete sauce.devTools;
const platform={...cap,webSocketUrl:true,'sauce:options':sauce};
const cfg={
  runner:'local',framework:'mocha',reporters:['spec'],logLevel:'error',
  specs:[path.resolve(path.dirname(fileURLToPath(import.meta.url)),'viewport.test.cjs')],
  maxInstances:1,capabilities:[platform],
  user:process.env.SAUCE_USERNAME,password:process.env.SAUCE_ACCESS_KEY,
  hostname:original.hostname,port:original.port,path:original.path,
  protocol:original.protocol,
  connectionRetryTimeout:120000,connectionRetryCount:1,
  mochaOpts:{timeout:90000}
};
if(!cfg.user||!cfg.password)throw new Error('Sauce credentials unavailable');
export const config=Object.fromEntries(Object.entries(cfg).filter(([,v])=>v!==undefined));
