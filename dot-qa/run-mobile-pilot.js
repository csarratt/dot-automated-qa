'use strict';
const {spawn}=require('node:child_process');
const path=require('node:path');
const fs=require('node:fs');
const {requirePublicUsaaUrl}=require('./url');
const {resolveSauceCredentials}=require('./sauce-credentials');
const {buildMobileCapabilities}=require('./mobile-pilot-capabilities');
const {getProfile}=require('./mobile-device-profiles');
const argv=process.argv.slice(2);
const arg=k=>{const i=argv.indexOf(k);return i<0?undefined:argv[i+1];};
async function main(){
  const platform=arg('--platform'),rawUrl=arg('--url');
  const profileName=arg('--profile')||'verified';
  const deviceType=arg('--device-type')||'phone';
  const fullQa=argv.includes('--full-qa');
  const concurrency=argv.includes('--concurrency')?Number(arg('--concurrency')):1;
  if(![1,2].includes(concurrency)) throw new Error('Mobile concurrency must be 1 or 2');
  if(argv.includes('--device-type')&&!arg('--device-type')) throw new Error('Missing device type');
  if(!platform||!rawUrl)
    throw new Error('Usage: node dot-qa/run-mobile-pilot.js --platform ios|android --profile verified|current [--device-type phone|tablet] [--full-qa] --url "APPROVED_PREVIEW_URL"');
  if(argv.includes('--device-name')||argv.includes('--os-version'))
    throw new Error('Device selections now come from dot-qa/mobile-devices.json');
  const choice=getProfile({platform,profile:profileName,deviceType});
  const {deviceName,platformVersion:version,appiumVersion,armRequired}=choice;
  const url=requirePublicUsaaUrl(rawUrl).toString();
  buildMobileCapabilities({platform,deviceName,platformVersion:version,appiumVersion,armRequired,url});
  const project=path.resolve(__dirname,'..');
  const configFile=path.resolve(__dirname,'wdio-mobile-pilot.conf.js');
  const specFile=path.resolve(project,'test/specs/dot-mobile-viewport-pilot.test.js');
  const wdioBin=path.resolve(project,'node_modules/.bin/wdio');
  for(const file of [configFile,specFile,wdioBin]){
    if(!fs.existsSync(file))throw new Error('Mobile pilot prerequisite missing: '+file);
  }
  console.log('Using WDIO config: '+configFile);
  console.log('Selected '+platform+' '+deviceType+' '+profileName+' profile: '+deviceName+' / OS '+version+' / Appium '+(appiumVersion||'automatic'));
  const creds=resolveSauceCredentials();
  const root=path.join(project,'qa-results','mobile-runs');
  if(fullQa) fs.mkdirSync(root,{recursive:true,mode:0o700});
  const output=fullQa?fs.mkdtempSync(path.join(root,platform+'-'+deviceType+'-')):'';
  if(fullQa) console.log('Local mobile QA evidence: '+output);
  const started=Date.now();
  console.log('Mobile concurrency: '+concurrency);
  const runMode=mode=>new Promise(resolve=>{
    const start=Date.now();
    console.log('Starting '+platform+' mobile-web viewport pilot: '+mode);
    const child=spawn(wdioBin,['run',configFile,'--spec',specFile],{
      cwd:project,stdio:'inherit',
      env:{...process.env,SAUCE_USERNAME:creds.username,
        SAUCE_ACCESS_KEY:creds.accessKey,DOT_QA_URL:url,DOT_QA_MODE:mode,
        DOT_QA_MOBILE_PLATFORM:platform,DOT_QA_DEVICE_TYPE:deviceType,DOT_QA_DEVICE_NAME:deviceName,
        DOT_QA_PLATFORM_VERSION:version,DOT_QA_APPIUM_VERSION:appiumVersion||'',
        DOT_QA_ARM_REQUIRED:armRequired?'true':'false',
        DOT_QA_MOBILE_FULL_QA:fullQa?'true':'false',DOT_QA_OUTPUT:output}
    });
    let expired=false;
    const timer=setTimeout(()=>{expired=true;child.kill('SIGTERM');},fullQa?900000:300000);
    child.once('error',()=>{clearTimeout(timer);resolve({mode,ok:false,elapsedMs:Date.now()-start});});
    child.once('close',code=>{clearTimeout(timer);resolve({mode,ok:!expired&&code===0,elapsedMs:Date.now()-start});});
  });
  const results=concurrency===2?await Promise.all(['baseline','variation'].map(runMode)):[await runMode('baseline'),await runMode('variation')];
  const timing={concurrency,elapsedMs:Date.now()-started,sessions:results};
  console.log('Mobile execution timing '+JSON.stringify(timing));
  if(fullQa)fs.writeFileSync(path.join(output,'timing.json'),JSON.stringify(timing,null,2),{mode:0o600});
  if(results.some(r=>!r.ok))process.exitCode=1;
  else console.log('Mobile pilot completed both sessions. Confirm Sauce recordings and measured CSS widths before rollout.');
  if(fullQa) console.log('Review local evidence at '+output+'; no consolidated QA decision or upload was performed.');
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
