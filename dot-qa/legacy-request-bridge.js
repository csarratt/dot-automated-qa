'use strict';
// Generic bridge: all company-specific paths and approval decisions remain local.
const fs=require('node:fs');
const path=require('node:path');
const {executeRequest,validateRequest}=require('./run-request');
function atomic(file,value){
  const temp=file+'.'+process.pid+'.tmp';
  try{fs.writeFileSync(temp,JSON.stringify(value,null,2)+'\n',{flag:'wx',mode:0o600});fs.renameSync(temp,file);}
  finally{if(fs.existsSync(temp))fs.unlinkSync(temp);}
}
function normalize(raw,id){
  if(String(raw.requestId)!==id||typeof raw.experimentName!=='string'||!raw.experimentName.trim())throw new Error('Invalid request identity');
  if(raw.browserCoverage!=='Full Responsive')throw new Error('Full Responsive coverage must be explicitly requested');
  return validateRequest({...raw,requestId:id});
}
function completion(r){
  return {schemaVersion:'1.0',requestId:r.requestId,runId:r.runId||null,
    executionStatus:r.executionStatus,qaStatus:r.status,qaPassed:r.qaPassed===true,
    publicationStatus:r.publicationStatus,boxReportUrl:null,
    sharepointWriteStatus:'NOT_ATTEMPTED',completedAt:new Date().toISOString(),
    mandatoryPassed:r.mandatoryPassed??null,mandatoryTotal:r.mandatoryTotal??null,
    reportFolder:r.localBoxPath?path.basename(r.localBoxPath):null};
}
function bridge({id,stateFolder,requestFolder,workDir,boxFolder,approvedDestination=false,resultFolder,execute=executeRequest}){
  if(!/^\d+$/.test(id))throw new Error('Invalid numeric request ID');
  if((boxFolder||resultFolder)&&!approvedDestination)throw new Error('Approved destinations required');
  const stateFile=path.join(stateFolder,id+'.json'),lock=path.join(stateFolder,id+'.lock');
  fs.mkdirSync(lock);
  let state,started=false;
  try{
    state=JSON.parse(fs.readFileSync(stateFile,'utf8'));
    if(String(state.requestId)!==id||state.status!=='Pending')throw new Error('Request is not pending');
    const raw=JSON.parse(fs.readFileSync(path.join(requestFolder,'qa-request-'+id+'.json'),'utf8'));
    const request=normalize(raw,id);
    if(fs.existsSync(path.join(workDir,id)))throw new Error('Prior execution exists; reconcile before rerun');
    state={...state,status:'Running',startedAt:new Date().toISOString()};
    atomic(stateFile,state);started=true;
    const result=execute({request,workDir,boxFolder,approvedDestination});
    const record=completion(result);
    atomic(path.join(workDir,id,'completion.json'),record);
    state={...state,status:record.executionStatus==='COMPLETED'?'Completed':'Failed',completedAt:record.completedAt,
      qaStatus:record.qaStatus,qaPassed:record.qaPassed,runId:record.runId,publicationStatus:record.publicationStatus,
      sharepointWriteStatus:'NOT_ATTEMPTED',resultHandoffStatus:'LOCAL_ONLY'};
    atomic(stateFile,state);
    if(resultFolder){
      // A separate approval must cover this destination; never overwrite a receipt.
      const target=path.join(resultFolder,'qa-result-'+id+'.json');
      try{
        const stage=target+'.'+process.pid+'.tmp';
        try{fs.writeFileSync(stage,JSON.stringify(record,null,2)+'\n',{flag:'wx',mode:0o600});fs.linkSync(stage,target);}
        finally{if(fs.existsSync(stage))fs.unlinkSync(stage);}
        state.resultHandoffStatus='COPIED_LOCAL_ONLY';
      }catch{state.resultHandoffStatus='LOCAL_COPY_FAILED';}
      atomic(stateFile,state);
    }
    return state;
  }catch(error){
    if(started)atomic(stateFile,{...state,status:'Failed',qaPassed:false,qaStatus:'BLOCKED',completedAt:new Date().toISOString(),sharepointWriteStatus:'NOT_ATTEMPTED'});
    throw error;
  }finally{fs.rmdirSync(lock);}
}
module.exports={bridge,normalize,completion};

if(require.main===module){
  try{
    const id=process.argv[2];
    const configPath=process.env.DOT_QA_BRIDGE_CONFIG;
    if(!configPath)throw new Error('Local bridge configuration required');
    const config=JSON.parse(fs.readFileSync(configPath,'utf8'));
    if(!['stateFolder','requestFolder','workDir'].every(k=>typeof config[k]==='string'&&path.isAbsolute(config[k])))throw new Error('Absolute local folders required');
    for(const k of ['boxFolder','resultFolder'])if(config[k]&&(!path.isAbsolute(config[k])||!fs.statSync(config[k]).isDirectory()))throw new Error('Invalid destination');
    const state=bridge({id,stateFolder:config.stateFolder,requestFolder:config.requestFolder,workDir:config.workDir,boxFolder:config.boxFolder,resultFolder:config.resultFolder,approvedDestination:config.approvedDestination===true});
    console.log('Request '+id+': '+state.status+' / '+state.qaStatus+' / '+state.publicationStatus);
    if(state.status!=='Completed'||state.publicationStatus==='LOCAL_COPY_FAILED'||state.resultHandoffStatus==='LOCAL_COPY_FAILED')process.exitCode=1;
  }catch{console.error('Bridge could not complete request; inspect local state and approved configuration.');process.exitCode=1;}
}
