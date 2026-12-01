'use strict';
const {spawnSync}=require('node:child_process');
const path=require('node:path');
const {requirePublicUsaaUrl}=require('./url');
const {resolveSauceCredentials}=require('./sauce-credentials');
const {buildMobileCapabilities}=require('./mobile-pilot-capabilities');
const argv=process.argv.slice(2);
const arg=k=>{const i=argv.indexOf(k);return i<0?undefined:argv[i+1];};
function main(){
  const platform=arg('--platform'),deviceName=arg('--device-name');
  const version=arg('--os-version'),rawUrl=arg('--url');
  if(!platform||!deviceName||!version||!rawUrl)
    throw new Error('Usage: node dot-qa/run-mobile-pilot.js --platform ios|android --device-name "SAUCE VIRTUAL DEVICE" --os-version "OS VERSION" --url "APPROVED_PREVIEW_URL"');
  const url=requirePublicUsaaUrl(rawUrl).toString();
  buildMobileCapabilities({platform,deviceName,platformVersion:version,url});
  const creds=resolveSauceCredentials();
  let failures=0;
  for(const mode of ['baseline','variation']){
    console.log('Starting '+platform+' mobile-web viewport pilot: '+mode);
    const result=spawnSync('npx',['--no-install','wdio','run',
      './dot-qa/wdio-mobile-pilot.conf.mjs',
      '--spec','./test/specs/dot-mobile-viewport-pilot.test.js'],{
      cwd:path.resolve(__dirname,'..'),stdio:'inherit',timeout:300000,
      env:{...process.env,SAUCE_USERNAME:creds.username,
        SAUCE_ACCESS_KEY:creds.accessKey,DOT_QA_URL:url,DOT_QA_MODE:mode,
        DOT_QA_MOBILE_PLATFORM:platform,DOT_QA_DEVICE_NAME:deviceName,
        DOT_QA_PLATFORM_VERSION:version}
    });
    if(result.error||result.status!==0){
      failures++;
      console.error('Mobile pilot '+mode+' failed or did not complete');
    }
  }
  if(failures)process.exitCode=1;
  else console.log('Mobile pilot completed both sessions. Confirm Sauce recordings and measured CSS widths before rollout.');
}
try{main();}catch(error){console.error(error.message);process.exitCode=1;}
