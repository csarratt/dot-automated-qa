'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {spawn}=require('node:child_process');
const {getProfile}=require('./mobile-device-profiles');
const {requirePublicUsaaUrl}=require('./url');
const {resolveSauceCredentials}=require('./sauce-credentials');
const {makePackage}=require('./report-package');
const {compareImageEvidence}=require('./image-evidence');
const {compareDomInventories}=require('./dom-comparison');
const project=path.resolve(__dirname,'..');
const modes=['baseline','variation'];
function plan(){
  const desktop=['chrome','microsoftedge','firefox','safari'].map(browser=>({key:'desktop-'+browser,browser,viewport:'1366x768',type:'desktop'}));
  const mobile=['ios','android'].flatMap(platform=>['phone','tablet'].map(type=>({key:platform+'-'+type,browser:platform==='ios'?'safari':'chrome',platform,type,profile:getProfile({platform,profile:'current',deviceType:type})})));
  return [...desktop,...mobile].flatMap(target=>modes.map(mode=>({...target,mode})));
}
function sessionName(task){
  const labels={'desktop-chrome':'Desktop Chrome','desktop-microsoftedge':'Desktop Edge','desktop-firefox':'Desktop Firefox','desktop-safari':'Desktop Safari','ios-phone':'iPhone Safari','ios-tablet':'iPad Safari','android-phone':'Android Chrome','android-tablet':'Android Tablet Chrome'};
  return 'DOT QA - '+labels[task.key]+' - '+(task.mode==='baseline'?'Baseline':'Variation');
}
function selectTasks(tasks,value){
  if(value===undefined)return tasks;
  const keys=value.split(',').map(x=>x.trim());
  if(!keys.length||keys.some(k=>!tasks.some(t=>t.key===k)))throw new Error('Unknown environment in --only');
  return tasks.filter(t=>keys.includes(t.key));
}
function expected(task){
  if(task.type==='desktop')return [{key:task.key,browser:task.browser,viewport:task.viewport,file:task.browser+'-'+task.mode+'-'+task.viewport}];
  return (task.type==='tablet'?['portrait','landscape']:['portrait-requested']).map(o=>({key:task.key+'-'+o,browser:task.browser+' / '+task.platform+' '+task.type,viewport:'native '+o.replace('-requested',''),file:task.key+'-'+o+'-'+task.mode}));
}
async function pool(tasks,limit,work){
  if(!Number.isInteger(limit)||limit<1||limit>16)throw new Error('Concurrency must be 1–16');
  const results=new Array(tasks.length);let next=0;
  await Promise.all(Array.from({length:Math.min(limit,tasks.length)},async()=>{while(next<tasks.length){const i=next++;results[i]=await work(tasks[i]);}}));
  return results;
}
function readSnapshot(root,file){
  try{return JSON.parse(fs.readFileSync(path.join(root,'snapshots',file+'.json'),'utf8'));}
  catch{return {status:'Not executed',checks:{},screenshots:{},notes:['Expected result missing']};}
}
function mismatchReasons(a,b){
  const reasons=[];
  if(!a.page||!b.page)return ['Missing page evidence'];
  if(['Blocked','Not executed'].includes(a.status)||['Blocked','Not executed'].includes(b.status))reasons.push('Interrupted execution');
  if(a.platform||b.platform)for(const k of ['resolvedPlatformVersion','resolvedBrowserVersion']){
    if(!a[k]||!b[k])reasons.push(k+': missing');
    else if(a[k]!==b[k])reasons.push(k+': differs');
  }
  if(a.platform||b.platform){
    const x=a.page.renderingFingerprint||{},y=b.page.renderingFingerprint||{};
    for(const k of ['screenWidth','screenHeight','dpr','visualWidth','visualHeight','visualScale']){
      if(!Number.isFinite(x[k])||!Number.isFinite(y[k])||x[k]<=0||y[k]<=0)reasons.push(k+': missing');
      else if(Math.abs(x[k]-y[k])>0.01)reasons.push(k+': differs');
    }
    if(a.resolvedDevice&&b.resolvedDevice&&a.resolvedDevice!==b.resolvedDevice)reasons.push('Resolved device: differs');
  }
  for(const k of ['width','height']){
    if(!a.page.viewport?.[k]||!b.page.viewport?.[k])reasons.push('Viewport '+k+': missing');
    else if(a.page.viewport[k]!==b.page.viewport[k])reasons.push('Viewport '+k+': differs');
  }
  return reasons;
}
function classifyAttempt(ok,snapshots,log,expired){
  if(snapshots.some(s=>s.status==='Failed'||Object.values(s.checks||{}).some(x=>x==='Failed'||/^Mismatch/.test(String(x)))))return {kind:'QA_FAILURE',retry:false};
  if(ok&&snapshots.every(s=>s.page&&s.status==='Passed with review'))return {kind:'COMPLETED',retry:false};
  const rules=[
    ['DOCUMENT_UNAVAILABLE',/did not expose a document body/i],
    ['SESSION_INTERRUPTED',/session has already finished|invalid session id|session.*(?:terminated|deleted)|ECONNRESET|ECONNREFUSED|ETIMEDOUT|socket hang up/i],
    ['SCRIPT_TIMEOUT',/script timeout|timed out waiting for asynchronous script/i],
    ['REMOTE_TIMEOUT',/request timed out|connection timeout/i],
    ['SESSION_START_FAILED',/unable to create.*session|session not created|failed to create session/i]
  ];
  if(expired)return {kind:'LAUNCHER_TIMEOUT',retry:true};
  for(const [kind,pattern] of rules)if(pattern.test(log))return {kind,retry:true};
  return {kind:'UNCLASSIFIED_INTERRUPTION',retry:false};
}
function pairCompatible(a,b){
  return mismatchReasons(a,b).length===0;
}
function recordsFor(root,tasks,timing){
  const map=new Map();
  for(const task of tasks){
    const execution=timing.find(t=>t.key===task.key&&t.mode===task.mode);
    for(const e of expected(task)){
      const row=map.get(e.key)||{browser:e.browser,viewport:e.viewport};
      const snap=readSnapshot(root,e.file);
      if(!execution?.ok&&snap.status!=='Failed'&&snap.status!=='Not executed'&&!(task.type==='tablet'&&snap.status==='Passed with review'&&expected(task).some(other=>other.file!==e.file&&readSnapshot(root,other.file).status==='Failed'))){snap.status='Blocked';snap.notes=[...(snap.notes||[]),'Launcher did not complete successfully'];}
      row[task.mode]=snap;map.set(e.key,row);
    }
  }
  return [...map.values()].map(row=>{
    const a=row.baseline,b=row.variation;
    const compatible=pairCompatible(a,b);
    const deviceIdentity=a.platform||b.platform?(a.resolvedDevice&&b.resolvedDevice?(a.resolvedDevice===b.resolvedDevice?'MATCH':'DIFFERS'):'UNVERIFIED'):'NOT_ASSESSED';
    const assignmentVerified=b.variationIdentityMatched===true&&/^Expected experiment and variation active/i.test(b.checks?.variationIdentity||'');
    if(!compatible){
      if(a.page&&b.page){if(b.checks.viewport!=='Failed')b.checks.viewport='Needs review';b.notes=[...(b.notes||[]),'Resolved mobile device, OS, browser or viewport could not be matched'];}
      return {...row,deviceIdentity,assignmentVerified,environmentMatch:false,environmentMismatchReasons:mismatchReasons(a,b),imageComparison:{status:'NOT_TESTED',message:'Comparable environments not verified'},domComparison:{status:'NOT_TESTED'}};
    }
    const imageComparison=compareImageEvidence(a,b);
    const domComparison=compareDomInventories(a.domInventory,b.domInventory);
    if(imageComparison.status==='FAIL'&&!assignmentVerified){imageComparison.observedStatus='FAIL';imageComparison.status='REVIEW_REQUIRED';}
    imageComparison.attribution=assignmentVerified?'Assignment verified; causality still requires review':'Unverified assignment; candidate regression only';
    if(b.checks.images!=='Failed')b.checks.images=imageComparison.status==='FAIL'?'Failed':imageComparison.status==='PASS'?'Passed':'Needs review';
    b.checks.domComparison=domComparison.status==='COMPARED'&&!domComparison.truncated?'Passed':'Needs review';
    return {...row,deviceIdentity,assignmentVerified,environmentMatch:true,environmentMismatchReasons:[],imageComparison,domComparison};
  });
}
async function main(){
  const args=process.argv.slice(2),get=k=>args[args.indexOf(k)+1];
  if(args.includes('--only')&&!get('--only'))throw new Error('Missing --only environment');
  const tasks=selectTasks(plan(),args.includes('--only')?get('--only'):undefined);
  if(args.includes('--plan')){console.log(JSON.stringify(tasks.map(t=>({key:t.key,mode:t.mode,layouts:expected(t).length})),null,2));return;}
  if(!args.includes('--url')&&!process.env.DOT_QA_REQUEST_URL)throw new Error('Use --url APPROVED_PREVIEW_URL [--concurrency 4]');
  const url=requirePublicUsaaUrl(args.includes('--url')?get('--url'):process.env.DOT_QA_REQUEST_URL).toString();
  const expectedExperiment=args.includes('--expect-experiment')?get('--expect-experiment'):'';
  const expectedVariation=args.includes('--expect-variation')?get('--expect-variation'):'';
  if((expectedExperiment&&!/^\d{3,25}$/.test(expectedExperiment))||(expectedVariation&&(!expectedExperiment||!/^\d{3,25}$/.test(expectedVariation))))throw new Error('Invalid expected Optimizely IDs');
  const concurrency=args.includes('--concurrency')?Number(get('--concurrency')):4;
  if(!Number.isInteger(concurrency)||concurrency<1||concurrency>16)throw new Error('Concurrency must be 1–16');
  const creds=resolveSauceCredentials();
  const rootBase=path.join(project,'qa-results','runs');fs.mkdirSync(rootBase,{recursive:true,mode:0o700});
  const root=fs.mkdtempSync(path.join(rootBase,'unified-')),runId=path.basename(root);
  if(process.env.DOT_QA_RUN_RECEIPT)fs.writeFileSync(process.env.DOT_QA_RUN_RECEIPT,JSON.stringify({runId,root}),{flag:'wx',mode:0o600});
  const bin=path.join(project,'node_modules','.bin','wdio');
  if(!fs.existsSync(bin))throw new Error('WDIO executable not installed');
  const started=Date.now();
  console.log('Running '+tasks.length+' sessions; concurrency '+concurrency+'; scope '+(tasks.length===16?'full':'targeted'));
  const runAttempt=(task,attempt)=>new Promise(resolve=>{
    const start=Date.now(),desktop=task.type==='desktop',p=task.profile||{};
    const env={...process.env,SAUCE_USERNAME:creds.username,SAUCE_ACCESS_KEY:creds.accessKey,DOT_QA_URL:url,DOT_QA_MODE:task.mode,DOT_QA_OUTPUT:root,
      DOT_QA_WIDTH:'1366',DOT_QA_HEIGHT:'768',DOT_QA_BROWSERS:task.browser,DOT_QA_VIEWPORT_METHOD:'auto',
      DOT_QA_MOBILE_PLATFORM:task.platform||'',DOT_QA_DEVICE_TYPE:task.type,DOT_QA_DEVICE_NAME:p.deviceName||'',DOT_QA_PLATFORM_VERSION:p.platformVersion||'',DOT_QA_APPIUM_VERSION:p.appiumVersion||'',DOT_QA_ARM_REQUIRED:p.armRequired?'true':'false',DOT_QA_MOBILE_FULL_QA:desktop?'false':'true',
      DOT_QA_EXPECT_EXPERIMENT:expectedExperiment,DOT_QA_EXPECT_VARIATION:expectedVariation,DOT_QA_FAST_WALKTHROUGH:desktop&&attempt===1?'true':'false',DOT_QA_SESSION_NAME:sessionName(task)+(attempt>1?' - Retry '+(attempt-1):''),DOT_QA_BUILD_ID:'DOT QA - '+runId};
    console.log('Starting '+task.key+' '+task.mode);
    const logDir=path.join(root,'logs');fs.mkdirSync(logDir,{recursive:true,mode:0o700});
    const logPath=path.join(logDir,task.key+'-'+task.mode+(attempt>1?'-retry':'')+'.log');
    const log=fs.openSync(logPath,'w',0o600);
    const child=spawn(bin,['run',path.join(project,'dot-qa',desktop?'wdio-environment.conf.mjs':'wdio-mobile-pilot.conf.js'),'--spec',path.join(project,'test/specs',desktop?'dot-experiment.test.js':'dot-mobile-viewport-pilot.test.js')],{cwd:project,env,stdio:['ignore',log,log]});
    fs.closeSync(log);
    let expired=false,finished=false;const timer=setTimeout(()=>{expired=true;child.kill('SIGTERM');},900000);
    const finish=ok=>{if(finished)return;finished=true;clearTimeout(timer);const snapshots=expected(task).map(e=>readSnapshot(root,e.file));
      const outcome=classifyAttempt(ok,snapshots,fs.readFileSync(logPath,'utf8'),expired);
      const item={key:task.key,mode:task.mode,ok:ok&&outcome.kind==='COMPLETED',attempt,kind:outcome.kind,retry:outcome.retry,elapsedMs:Date.now()-start};console.log('Finished '+task.key+' '+task.mode+' '+(item.ok?'completed':item.kind)+' '+Math.round(item.elapsedMs/1000)+'s');resolve(item);};
    child.once('error',()=>finish(false));child.once('close',code=>finish(!expired&&code===0));
  });
  const timing=await pool(tasks,concurrency,async task=>{
    const first=await runAttempt(task,1);
    if(!first.retry)return {...first,attempts:[first]};
    const archive=path.join(root,'attempts',task.key+'-'+task.mode,'attempt-1');
    for(const folder of ['snapshots','screenshots']){
      const source=path.join(root,folder);
      if(!fs.existsSync(source))continue;
      for(const file of fs.readdirSync(source)){
        if(!expected(task).some(e=>file===e.file+'.json'||file.startsWith(e.file+'-')))continue;
        const target=path.join(archive,folder);
        fs.mkdirSync(target,{recursive:true,mode:0o700});
        fs.renameSync(path.join(source,file),path.join(target,file));
      }
    }
    console.log('Retrying '+task.key+' '+task.mode+' once: '+first.kind);
    const second=await runAttempt(task,2);
    return {...second,elapsedMs:first.elapsedMs+second.elapsedMs,attempts:[first,second],recovered:second.ok};
  });
  const records=recordsFor(root,tasks,timing);
  for(const row of records)if(!row.environmentMatch)console.log('Comparison unavailable: '+row.browser+' '+row.viewport+' — '+row.environmentMismatchReasons.join('; '));
  fs.writeFileSync(path.join(root,'report.json'),JSON.stringify({runId,records},null,2),{mode:0o600});
  const performance={elapsedMs:Date.now()-started,concurrency,sessions:timing,scope:tasks.length===16?'full':'targeted'};
  fs.writeFileSync(path.join(root,'timing.json'),JSON.stringify(performance,null,2),{mode:0o600});
  const pkg=makePackage(root,records,runId,{performance,profile:{spa:args.includes('--spa'),authenticated:args.includes('--authenticated'),accessibility:args.includes('--accessibility')}});
  console.log('Report: '+path.join(pkg.root,'index.html'));
  console.log('QA decision: '+pkg.summary.status+'; elapsed '+Math.round(performance.elapsedMs/1000)+'s');
  if(timing.some(t=>!t.ok)||['FAIL','BLOCKED'].includes(pkg.summary.status))process.exitCode=1;
}
module.exports={plan,expected,pool,pairCompatible,recordsFor,sessionName,selectTasks,mismatchReasons,classifyAttempt};
if(require.main===module)main().catch(e=>{console.error(String(e.message).replace(/https?:\/\/[^\s]+/g,'[URL redacted]'));process.exitCode=1;});
