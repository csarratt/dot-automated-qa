'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {makePackage}=require('../dot-qa/report-package');
const {readPackage,handoff}=require('../dot-qa/report-handoff');
function fixture(){
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'dot-handoff-'));
  const run=path.join(temp,'run');
  fs.mkdirSync(run);
  const snap={status:'Passed with review',page:{},checks:{}};
  const pkg=makePackage(run,[{
    browser:'chrome',viewport:'1366x768',
    baseline:snap,variation:{...snap}
  }],'test-handoff-run');
  const destination=path.join(temp,'approved-box-folder');
  fs.mkdirSync(destination);
  return {temp,pkg,destination};
}
test('dry run verifies manifest with no copy',()=>{
  const f=fixture();
  try{
    const result=handoff({packageDir:f.pkg.root});
    assert.equal(result.copyStatus,'DRY_RUN');
    assert.equal(result.runId,'test-handoff-run');
    assert.equal(result.destination,null);
    assert.equal(fs.readdirSync(f.destination).length,0);
  }finally{fs.rmSync(f.temp,{recursive:true,force:true});}
});
test('copy requires explicit destination approval',()=>{
  const f=fixture();
  try{
    assert.throws(()=>handoff({packageDir:f.pkg.root,destination:f.destination}),/confirm-approved/);
    assert.equal(fs.readdirSync(f.destination).length,0);
  }finally{fs.rmSync(f.temp,{recursive:true,force:true});}
});
test('approved copy retains report and integrity without claiming upload',()=>{
  const f=fixture();
  try{
    const result=handoff({packageDir:f.pkg.root,destination:f.destination,approved:true});
    assert.equal(result.copyStatus,'COPIED_LOCAL_ONLY');
    assert.equal(result.sharepointWriteStatus,'NOT_ATTEMPTED');
    assert(fs.existsSync(path.join(result.destination,'index.html')));
    assert(fs.existsSync(path.join(result.destination,'manifest.json')));
    assert.equal(readPackage(result.destination).manifest.runId,'test-handoff-run');
    assert.throws(()=>handoff({packageDir:f.pkg.root,destination:f.destination,approved:true}),/refusing overwrite/);
  }finally{fs.rmSync(f.temp,{recursive:true,force:true});}
});
test('mutated package asset blocks handoff',()=>{
  const f=fixture();
  try{
    fs.appendFileSync(path.join(f.pkg.root,'index.html'),'tampered');
    assert.throws(()=>handoff({packageDir:f.pkg.root}),/integrity check failed/);
  }finally{fs.rmSync(f.temp,{recursive:true,force:true});}
});
test('failed copy does not leave a partial published folder',()=>{
  const f=fixture();
  try{
    assert.throws(()=>handoff({packageDir:f.pkg.root,destination:f.destination,
      approved:true,copy(){throw new Error('disk failure');}}),/disk failure/);
    assert.deepEqual(fs.readdirSync(f.destination),[]);
  }finally{fs.rmSync(f.temp,{recursive:true,force:true});}
});
