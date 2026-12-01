'use strict';
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const {resolveSauceCredentials}=require('../../dot-qa/sauce-credentials.js');
const {requirePublicUsaaUrl}=require('../../dot-qa/url.js');
const {parseViewport}=require('./viewport-check.cjs');
const argv=process.argv.slice(2),arg=flag=>argv[argv.indexOf(flag)+1];
if(!argv.includes('--url'))throw new Error('Usage: npm run pilot -- --url "APPROVED_PREVIEW_URL" [--viewport 390x844]');
const url=requirePublicUsaaUrl(arg('--url')).toString();
const vp=parseViewport(argv.includes('--viewport')?arg('--viewport'):'390x844');
const creds=resolveSauceCredentials();
const bin=path.join(__dirname,'node_modules','.bin','wdio');
let fails=0;
for(const mode of ['baseline','variation']){
  console.log('Isolated WDIO 9 pilot: '+mode+' at '+vp.width+'x'+vp.height);
  const result=spawnSync(bin,['run','./wdio.conf.mjs'],{
    cwd:__dirname,stdio:'inherit',timeout:200000,
    env:{...process.env,SAUCE_USERNAME:creds.username,SAUCE_ACCESS_KEY:creds.accessKey,
      DOT_QA_URL:url,DOT_QA_MODE:mode,DOT_QA_VIEWPORT:vp.width+'x'+vp.height}
  });
  if(result.status!==0||result.error){fails++;console.error('Pilot '+mode+' did not complete');}
}
if(fails)process.exitCode=1;
else console.log('Viewport pilot complete: baseline and variation confirmed exact dimensions. Existing QA runner untouched.');
