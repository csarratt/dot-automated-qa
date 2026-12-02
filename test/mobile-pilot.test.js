'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {buildMobileCapabilities}=require('../dot-qa/mobile-pilot-capabilities');
const url='https://rwww.usaa.com/insurance/life';
const make=(platform='ios')=>buildMobileCapabilities({
  platform,deviceName:'Test Simulator',platformVersion:'18.0',url
});
test('iOS pilot requests Safari Appium without desktop capability inheritance',()=>{
  const cap=make();
  assert.equal(cap.browserName,'Safari');
  assert.equal(cap.platformName,'iOS');
  assert.equal(cap['appium:automationName'],'XCUITest');
  assert.equal(cap['sauce:options'].tunnelName,'usaa-stage-tunnel');
  assert.equal(cap['sauce:options'].appiumVersion,'2.11.3');
  assert.equal(cap['sauce:options'].armRequired,true);
});
test('Android pilot requests Chrome Appium',()=>{
  const cap=make('android');
  assert.equal(cap.browserName,'Chrome');
  assert.equal(cap['appium:automationName'],'UiAutomator2');
  assert.equal(cap['sauce:options'].appiumVersion,'3.8.0');
  assert.equal(cap['sauce:options'].deviceOrientation,'PORTRAIT');
});
test('public URL does not inherit staging tunnel',()=>{
  const cap=buildMobileCapabilities({platform:'ios',deviceName:'Test Simulator',
    platformVersion:'18',url:'https://www.usaa.com/insurance/life',
    sauceOptions:{tunnelName:'stale',tunnelOwner:'stale'}});
  assert.equal(cap['sauce:options'].tunnelName,undefined);
  assert.equal(cap['sauce:options'].tunnelOwner,undefined);
});
test('reject invalid device selections',()=>{
  assert.throws(()=>buildMobileCapabilities({platform:'ios',deviceName:'',
    platformVersion:'18',url}),/exact virtual device/);
  assert.throws(()=>buildMobileCapabilities({platform:'ios',deviceName:'iPhone',
    platformVersion:'latest',url}),/specific mobile OS/);
  assert.throws(()=>make('windows'),/ios or android/);
});
