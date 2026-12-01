'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {PRESETS,resolveViewports,sessionCount}=require('../dot-qa/viewport-presets');
const {makePackage}=require('../dot-qa/report-package');

test('quick is the default inexpensive smoke-check viewport',()=>{
  assert.deepEqual(resolveViewports(),['1440x900','768x1024','390x844']);
  assert.equal(sessionCount(resolveViewports()),24);
});
test('standard and expanded presets increase viewport coverage deliberately',()=>{
  assert.deepEqual(resolveViewports({preset:'standard'}),['1440x900','1280x720','1024x768','768x1024','430x932','390x844']);
  assert.deepEqual(resolveViewports({preset:'expanded'}),['1920x1080','1440x900','1280x720','1024x768','768x1024','430x932','390x844','360x800']);
  assert.equal(sessionCount(resolveViewports({preset:'expanded'})),64);
  assert(Object.isFrozen(PRESETS));
});
test('explicit viewport override is validated and order preserved',()=>{
  assert.deepEqual(resolveViewports({preset:'standard',viewports:'1024x768,1366x768'}),
    ['1024x768','1366x768']);
  assert.throws(()=>resolveViewports({preset:'unknown'}),/Unknown QA preset/);
  assert.throws(()=>resolveViewports({viewports:'1366x768,1366x768'}),/unique/);
  assert.throws(()=>resolveViewports({viewports:'250x700'}),/Unsupported/);
  assert.throws(()=>resolveViewports({viewports:'abc'}),/Invalid/);
  assert.deepEqual(resolveViewports({viewports:'1920x1080'}),['1920x1080']);
});
test('report shows operational completion distinct from mandatory QA status',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dot-quick-'));
  try{
    const snap={status:'Passed with review',page:{},checks:{renderReady:'Passed'},
      videoWalkthrough:{complete:true}};
    const records=[{browser:'chrome',viewport:'1366x768',
      baseline:snap,variation:{...snap},
      imageComparison:{status:'REVIEW_REQUIRED',shared:[],variationOnly:[]},
      domComparison:{status:'COMPARED'}}];
    const pkg=makePackage(dir,records,'quick-test');
    const json=JSON.parse(fs.readFileSync(path.join(pkg.root,'results.json'),'utf8'));
    const sp=JSON.parse(fs.readFileSync(path.join(pkg.root,'sharepoint-result.json'),'utf8'));
    const html=fs.readFileSync(path.join(pkg.root,'index.html'),'utf8');
    assert.equal(json.operational.executionComplete,true);
    assert.equal(json.operational.experiencesCompleted,2);
    assert.equal(json.operational.experiencesExpected,2);
    assert.equal(json.qaPassed,false);
    assert.equal(sp.executionComplete,true);
    assert.equal(sp.qaPassed,false);
    assert(html.includes('Run at a glance'));
    assert(html.includes('Browser and viewport execution overview'));
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('interrupted experiences remain incomplete, not positive QA results',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dot-blocked-'));
  try{
    const records=[{browser:'safari',viewport:'1024x768',
      baseline:{status:'Passed with review',page:{},checks:{}},
      variation:{status:'Blocked',page:null,checks:{}},
      imageComparison:{status:'BLOCKED',variationOnly:[]}}];
    const pkg=makePackage(dir,records,'blocked-test');
    const results=JSON.parse(fs.readFileSync(path.join(pkg.root,'results.json'),'utf8'));
    assert.equal(results.operational.executionComplete,false);
    assert.equal(results.operational.experiencesCompleted,1);
    assert.equal(results.overallStatus,'BLOCKED');
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
