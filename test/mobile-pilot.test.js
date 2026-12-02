'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {buildMobileCapabilities}=require('../dot-qa/mobile-pilot-capabilities');
const {getProfile}=require('../dot-qa/mobile-device-profiles');
const url='https://rwww.usaa.com/insurance/life';
const make=(platform='ios')=>buildMobileCapabilities({
  ...getProfile({platform}),url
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
  const cap=buildMobileCapabilities({...getProfile({platform:'ios'}),
    url:'https://www.usaa.com/insurance/life',
    sauceOptions:{tunnelName:'stale',tunnelOwner:'stale'}});
  assert.equal(cap['sauce:options'].tunnelName,undefined);
  assert.equal(cap['sauce:options'].tunnelOwner,undefined);
});
test('reject invalid device selections',()=>{
  assert.throws(()=>buildMobileCapabilities({platform:'ios',deviceName:'',
    platformVersion:'18',appiumVersion:'2.11.3',url}),/exact virtual device/);
  assert.throws(()=>buildMobileCapabilities({platform:'ios',deviceName:'iPhone',
    platformVersion:'latest',appiumVersion:'2.11.3',url}),/specific mobile OS/);
  assert.throws(()=>make('windows'),/ios or android/);
});

test('verified fallbacks are fixed to previously successful mobile pilots',()=>{
  const ios=getProfile({platform:'ios'});
  const android=getProfile({platform:'android'});
  assert.deepEqual([ios.deviceName,ios.platformVersion,ios.appiumVersion],
    ['iPhone 16 Simulator','18.6','2.11.3']);
  assert.deepEqual([android.deviceName,android.platformVersion,android.appiumVersion],
    ['Google Pixel 8 Emulator','15.0','3.8.0']);
});
test('current profiles use Configurator dynamic capabilities without pinned Appium',()=>{
  for(const [platform,device] of [['ios','iPhone Instant Simulator'],['android','Google ARM Medium Phone Emulator']]){
    const cap=buildMobileCapabilities({...getProfile({platform,profile:'current'}),url});
    assert.equal(cap['appium:deviceName'],device);
    assert.equal(cap['appium:platformVersion'],'current_major');
    assert.equal(Object.hasOwn(cap['sauce:options'],'appiumVersion'),false);
    assert.equal(cap['sauce:options'].armRequired,platform==='ios'?true:undefined);
  }
});

test('tablet candidates preserve dynamic OS and native browser capabilities',()=>{
  for(const [platform,device,browser] of [['ios','iPad Instant Simulator','Safari'],['android','Google ARM Medium Tablet Emulator','Chrome']]){
    const cap=buildMobileCapabilities({...getProfile({platform,profile:'current',deviceType:'tablet'}),url});
    assert.equal(cap['appium:deviceName'],device);
    assert.equal(cap.browserName,browser);
    assert.equal(cap['appium:platformVersion'],'current_major');
    assert.equal(cap['sauce:options'].deviceOrientation,'PORTRAIT');
    assert.equal(cap['sauce:options'].armRequired,platform==='ios'?true:undefined);
    assert.equal(Object.hasOwn(cap['sauce:options'],'appiumVersion'),false);
  }
});
test('unverified tablet fallback and invalid device types are rejected',()=>{
  assert.throws(()=>getProfile({platform:'ios',deviceType:'tablet'}),/No configured/);
  assert.throws(()=>getProfile({platform:'ios',deviceType:'watch'}),/Device type/);
});
