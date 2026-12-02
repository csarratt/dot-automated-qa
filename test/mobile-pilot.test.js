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

test('unified matrix includes sixteen sessions and twenty unique evidence files',()=>{
  const {plan,expected}=require('../dot-qa/run-unified');
  const tasks=plan(),files=tasks.flatMap(expected).map(e=>e.file);
  assert.equal(tasks.length,16);assert.equal(files.length,20);
  assert.equal(new Set(files).size,20);
});
test('unified pool respects concurrency and retains results',async()=>{
  const {pool}=require('../dot-qa/run-unified');
  let active=0,peak=0;
  const results=await pool([1,2,3,4,5],2,async n=>{
    active++;peak=Math.max(peak,active);
    await new Promise(r=>setTimeout(r,5));active--;return n;
  });
  assert.equal(peak,2);assert.deepEqual(results,[1,2,3,4,5]);
});
test('mobile comparisons require matching resolved environments',()=>{
  const {pairCompatible}=require('../dot-qa/run-unified');
  const a={platform:'ios',resolvedPlatformVersion:'27.0',resolvedDevice:'iPhone',resolvedBrowserVersion:'27',page:{viewport:{width:390,height:844},renderingFingerprint:{screenWidth:390,screenHeight:844,dpr:3,visualWidth:390,visualHeight:844,visualScale:1}}};
  assert.equal(pairCompatible(a,{...a}),true);
  assert.equal(pairCompatible(a,{...a,resolvedPlatformVersion:'17.0'}),false);
  assert.equal(pairCompatible(a,{...a,resolvedBrowserVersion:null}),false);
});
test('missing unified evidence remains blocked in report matrix',()=>{
  const {plan,recordsFor}=require('../dot-qa/run-unified');
  const {makeMatrix,aggregate}=require('../dot-qa/result-engine');
  const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'dot-unified-'));
  try{const records=recordsFor(root,plan(),[]);assert.equal(records.length,10);assert.equal(aggregate(makeMatrix(records)).status,'BLOCKED');}
  finally{fs.rmSync(root,{recursive:true,force:true});}
});

test('unified session names distinguish platform and experience',()=>{
  const {plan,sessionName,selectTasks}=require('../dot-qa/run-unified');
  const tasks=plan();
  assert.equal(new Set(tasks.map(sessionName)).size,16);
  const ipad=selectTasks(tasks,'ios-tablet');
  assert.equal(ipad.length,2);
  assert.equal(sessionName(ipad[0]),'DOT QA - iPad Safari - Baseline');
  assert.throws(()=>selectTasks(tasks,'unknown'),/Unknown environment/);
});

test('recovery retries recognized interruptions but never recorded QA failures',()=>{
  const {classifyAttempt}=require('../dot-qa/run-unified');
  assert.equal(classifyAttempt(false,[],'Mobile browser did not expose a document body',false).retry,true);
  assert.equal(classifyAttempt(false,[],'script timeout',false).retry,true);
  assert.equal(classifyAttempt(false,[{status:'Failed'}],'script timeout',false).retry,false);
  assert.equal(classifyAttempt(false,[],'unknown error',false).retry,false);
  assert.equal(classifyAttempt(true,[{status:'Passed with review',page:{}}],'',false).kind,'COMPLETED');
});
test('environment diagnostics identify missing and different capabilities',()=>{
  const {mismatchReasons}=require('../dot-qa/run-unified');
  const a={platform:'ios',resolvedPlatformVersion:'27',resolvedDevice:'iPhone',resolvedBrowserVersion:'27',page:{viewport:{width:390,height:844},renderingFingerprint:{screenWidth:390,screenHeight:844,dpr:3,visualWidth:390,visualHeight:844,visualScale:1}}};
  const b={...a,resolvedBrowserVersion:null,page:{...a.page,viewport:{width:390,height:800}}};
  assert.deepEqual(mismatchReasons(a,b),['resolvedBrowserVersion: missing','Viewport height: differs']);
});

test('matching responsive fingerprints allow missing device identity but reject differing scale',()=>{
  const {pairCompatible}=require('../dot-qa/run-unified');
  const a={platform:'android',resolvedPlatformVersion:'17',resolvedBrowserVersion:'146',resolvedDevice:null,page:{viewport:{width:411,height:786},renderingFingerprint:{screenWidth:411,screenHeight:900,dpr:3,visualWidth:411,visualHeight:786,visualScale:1}}};
  assert.equal(pairCompatible(a,{...a}),true);
  assert.equal(pairCompatible(a,{...a,page:{...a.page,renderingFingerprint:{...a.page.renderingFingerprint,visualScale:2}}}),false);
  assert.equal(pairCompatible(a,{...a,page:{viewport:a.page.viewport}}),false);
});
test('unavailable Optimizely state is distinct from an active assignment mismatch',()=>{
  const {validateVariationIdentity}=require('../dot-qa/variation-validation');
  const result=validateVariationIdentity({sdkAvailable:true,stateAvailable:false},'variation','123','456');
  assert.match(result.status,/^Unconfirmed/);
  assert.equal(result.matched,false);
});

test('operational intake requires approval, explicit scope and public URL',()=>{
  const {validateRequest}=require('../dot-qa/run-request');
  const r={requestId:'example-1',previewUrl:'https://www.usaa.com/example',approved:true,spa:false,authenticated:false,accessibility:false};
  assert.equal(validateRequest(r),r);
  for(const change of [{approved:false},{requestId:'../outside'},{authenticated:true},{spa:undefined},{previewUrl:'https://example.com'},{previewUrl:'https://rwww.usaa.com/example'}])assert.throws(()=>validateRequest({...r,...change}));
});
test('request adapter preserves blocked result and refuses duplicate request',()=>{
  const {executeRequest}=require('../dot-qa/run-request');
  const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dot-intake-'));
  const request={requestId:'example-2',previewUrl:'https://www.usaa.com/example',approved:true,spa:false,authenticated:false,accessibility:false};
  try{
    const result=executeRequest({request,workDir:dir,launch:()=>({status:1})});
    assert.equal(result.status,'BLOCKED');assert.equal(result.qaPassed,false);
    assert.equal(result.sharepointWriteStatus,'NOT_ATTEMPTED');
    assert.throws(()=>executeRequest({request,workDir:dir,launch:()=>({status:0})}));
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

test('legacy bridge requires explicit full coverage and approval',()=>{
  const {normalize}=require('../dot-qa/legacy-request-bridge');
  const raw={requestId:42,experimentName:'Example',browserCoverage:'Full Responsive',previewUrl:'https://www.usaa.com/example',approved:true,spa:false,authenticated:false,accessibility:false};
  assert.equal(normalize(raw,'42').requestId,'42');
  assert.throws(()=>normalize({...raw,browserCoverage:'Desktop Standard'},'42'));
  assert.throws(()=>normalize({...raw,approved:undefined},'42'));
});
test('legacy bridge preserves review verdict and prevents duplicate execution',()=>{
  const {bridge}=require('../dot-qa/legacy-request-bridge');
  const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'dot-bridge-'));
  try{
    const stateFolder=path.join(root,'state'),requestFolder=path.join(root,'requests'),workDir=path.join(root,'work');
    for(const p of [stateFolder,requestFolder,workDir])fs.mkdirSync(p);
    fs.writeFileSync(path.join(stateFolder,'42.json'),JSON.stringify({requestId:42,status:'Pending'}));
    fs.writeFileSync(path.join(requestFolder,'qa-request-42.json'),JSON.stringify({requestId:42,experimentName:'Example',browserCoverage:'Full Responsive',previewUrl:'https://www.usaa.com/example',approved:true,spa:false,authenticated:false,accessibility:false}));
    const options={id:'42',stateFolder,requestFolder,workDir,execute:()=>{fs.mkdirSync(path.join(workDir,'42'));return {requestId:'42',status:'REVIEW_REQUIRED',qaPassed:false,executionStatus:'COMPLETED',publicationStatus:'NOT_PUBLISHED'};}};
    const result=bridge(options);
    assert.equal(result.status,'Completed');assert.equal(result.qaStatus,'REVIEW_REQUIRED');assert.equal(result.qaPassed,false);
    assert.equal(result.sharepointWriteStatus,'NOT_ATTEMPTED');assert.throws(()=>bridge(options));
  }finally{fs.rmSync(root,{recursive:true,force:true});}
});
