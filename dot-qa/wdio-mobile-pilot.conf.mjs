// Separate mobile-web pilot. Preserves root WDIO 8 setup and desktop configs.
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {config:base}=require('../wdio.conf.js');
const {buildMobileCapabilities}=require('./mobile-pilot-capabilities.js');
if(!base || !Array.isArray(base.capabilities))
  throw new Error('Existing WDIO configuration is unavailable');
const url=process.env.DOT_QA_URL;
const capability=buildMobileCapabilities({
  platform:process.env.DOT_QA_MOBILE_PLATFORM,
  deviceName:process.env.DOT_QA_DEVICE_NAME,
  platformVersion:process.env.DOT_QA_PLATFORM_VERSION,
  url
});
export const config={
  ...base,
  // One mobile session at a time; no unintended desktop launches.
  capabilities:[capability],
  maxInstances:1,
  // Virtual devices may start more slowly than desktop sessions.
  connectionRetryTimeout:180000,
  mochaOpts:{...(base.mochaOpts||{}),timeout:120000},
  specs:['./test/specs/dot-mobile-viewport-pilot.test.js'],
  exclude:[]
};
