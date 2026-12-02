'use strict';
// WDIO 8-compatible CommonJS mobile-only configuration.
// Does not modify the working desktop runner or root config.
const path=require('node:path');
const {config:base}=require('../wdio.conf.js');
const {buildMobileCapabilities}=require('./mobile-pilot-capabilities');
if(!base||!Array.isArray(base.capabilities))
  throw new Error('Existing WebdriverIO configuration is unavailable');
const capability=buildMobileCapabilities({
  platform:process.env.DOT_QA_MOBILE_PLATFORM,
  deviceName:process.env.DOT_QA_DEVICE_NAME,
  platformVersion:process.env.DOT_QA_PLATFORM_VERSION,
  appiumVersion:process.env.DOT_QA_APPIUM_VERSION,
  armRequired:process.env.DOT_QA_ARM_REQUIRED==='true',
  url:process.env.DOT_QA_URL
});
if(process.env.DOT_QA_SESSION_NAME)capability['sauce:options'].name=process.env.DOT_QA_SESSION_NAME;
if(process.env.DOT_QA_BUILD_ID)capability['sauce:options'].build=process.env.DOT_QA_BUILD_ID;
exports.config={
  ...base,
  capabilities:[capability],
  maxInstances:1,
  connectionRetryTimeout:180000,
  connectionRetryCount:0,
  mochaOpts:{...(base.mochaOpts||{}),timeout:process.env.DOT_QA_MOBILE_FULL_QA==='true'?720000:process.env.DOT_QA_DEVICE_TYPE==='tablet'?180000:120000},
  specs:[path.resolve(__dirname,'../test/specs/dot-mobile-viewport-pilot.test.js')],
  exclude:[]
};
