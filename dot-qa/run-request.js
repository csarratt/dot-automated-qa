'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const {requireSupportedUsaaUrl}=require('./url');
const {readPackage,handoff}=require('./report-handoff');
function validateRequest(r){
  if(!r||typeof r.requestId!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(r.requestId))throw new Error('Invalid request ID');
  const url=requireSupportedUsaaUrl(r.previewUrl);
  if(url.hostname!=='www.usaa.com')throw new Error('Operational intake currently supports approved public pages only');
  if(r.approved!==true)throw new Error('Request must be explicitly approved');
  for(const k of ['spa','authenticated','accessibility'])if(typeof r[k]!=='boolean')throw new Error('Explicit scope required: '+k);
  if(r.authenticated)throw new Error('Authenticated requests are not supported by this worker');
  for(const k of ['experimentId','variationId'])if(r[k]!=null&&(typeof r[k]!=='string'||!/^\d{3,25}$/.test(r[k])))throw new Error('Invalid expected ID');
  if(r.variationId&&!r.experimentId)throw new Error('Variation ID requires experiment ID');
  return r;
}
function executeRequest({request,workDir,boxFolder,approvedDestination=false,launch=spawnSync}){
  const r=validateRequest(request);
  if(boxFolder&&!approvedDestination)throw new Error('Destination approval required');
  const root=fs.realpathSync(workDir);
  const dir=path.join(root,r.requestId);
  fs.mkdirSync(dir,{mode:0o700}); // refuse duplicate request execution
  const receipt=path.join(dir,'run-receipt.json');
  const output=path.join(dir,'result.json');
  const save=o=>{fs.writeFileSync(output,JSON.stringify(o,null,2),{mode:0o600});return o;};
  const base={requestId:r.requestId,qaPassed:false,publicationStatus:'NOT_PUBLISHED',sharepointWriteStatus:'NOT_ATTEMPTED',boxReportUrl:null};
  let result={...base,status:'BLOCKED',executionStatus:'INCOMPLETE'};
  try{
    const args=[path.join(__dirname,'run-unified.js'),'--concurrency','4'];
    if(r.experimentId)args.push('--expect-experiment',r.experimentId);
    if(r.variationId)args.push('--expect-variation',r.variationId);
    for(const k of ['spa','accessibility'])if(r[k])args.push('--'+k);
    const child=launch(process.execPath,args,{env:{...process.env,DOT_QA_REQUEST_URL:r.previewUrl,DOT_QA_RUN_RECEIPT:receipt},stdio:'inherit'});
    if(!fs.existsSync(receipt))return save({...result,reason:'RUN_RECEIPT_MISSING'});
    const run=JSON.parse(fs.readFileSync(receipt,'utf8'));
    const pkg=readPackage(path.join(run.root,'package'));
    if(pkg.manifest.runId!==run.runId||pkg.result.scope!=='full')throw new Error('Full run receipt mismatch');
    if(child.error||child.signal)throw new Error('Runner interrupted');
    result={...pkg.result,...base,runId:run.runId,status:pkg.result.status,qaPassed:pkg.result.qaPassed,executionStatus:pkg.result.executionComplete?'COMPLETED':'INCOMPLETE',packageDir:pkg.root,runnerExitCode:child.status};
    if(child.status!==0&&!['FAIL','BLOCKED'].includes(result.status)){result.status='BLOCKED';result.qaPassed=false;result.executionStatus='INCOMPLETE';}
    if(boxFolder){
      try{
        const copied=handoff({packageDir:pkg.root,destination:boxFolder,approved:approvedDestination});
        result={...result,publicationStatus:copied.copyStatus,localBoxPath:copied.destination};
      }catch{result.publicationStatus='LOCAL_COPY_FAILED';}
    }
    return save(result);
  }catch{return save({...result,reason:'PACKAGE_OR_EXECUTION_UNVERIFIED'});}
}
if(require.main===module){
  try{
    const args=process.argv.slice(2),get=k=>args[args.indexOf(k)+1];
    if(!args.includes('--request')||!args.includes('--work-dir'))throw new Error('Usage: --request local.json --work-dir local-directory [--box-folder approved-directory --confirm-approved-destination]');
    const request=JSON.parse(fs.readFileSync(get('--request'),'utf8'));
    const result=executeRequest({request,workDir:get('--work-dir'),boxFolder:args.includes('--box-folder')?get('--box-folder'):undefined,approvedDestination:args.includes('--confirm-approved-destination')});
    console.log('Request '+result.requestId+': '+result.status+'; '+result.publicationStatus+'; SharePoint '+result.sharepointWriteStatus);
    if(result.status==='BLOCKED'||result.status==='FAIL'||result.publicationStatus==='LOCAL_COPY_FAILED')process.exitCode=1;
  }catch{console.error('Request rejected or local execution unavailable; review approved request and directory configuration.');process.exitCode=1;}
}
module.exports={validateRequest,executeRequest};
