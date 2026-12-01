'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {classifyRuntime}=require('../dot-qa/runtime-monitor');
const {classifyNetwork}=require('../dot-qa/network-health');
const {classifySafeInteractions}=require('../dot-qa/interaction-readiness');
const {makeMatrix,aggregate}=require('../dot-qa/result-engine');
const {makePackage}=require('../dot-qa/report-package');
const {registry}=require('../dot-qa/check-registry');

test('runtime monitor never claims full coverage of initial load',()=>{
  assert.equal(classifyRuntime({supported:true,javascriptErrors:[],unhandledRejections:[]}),
    'Needs review');
  assert.equal(classifyRuntime({supported:true,javascriptErrors:[{type:'window-error'}]}),
    'Needs review');
  assert.equal(classifyRuntime(null),'Needs review');
});
test('partial network status cannot be marked fully passed',()=>{
  assert.equal(classifyNetwork({failedStatuses:0,unobservableStatuses:20}),'Needs review');
  assert.equal(classifyNetwork({failedStatuses:1,unobservableStatuses:0}),'Needs review');
  assert.equal(classifyNetwork(null),'Needs review');
});
test('structural interactions are safe and narrowly classified',()=>{
  assert.equal(classifySafeInteractions({visible:5,needsReview:0,truncated:false}),'Passed');
  assert.equal(classifySafeInteractions({visible:5,needsReview:1,truncated:false}),'Needs review');
  assert.equal(classifySafeInteractions({visible:0,needsReview:0,truncated:false}),'Needs review');
});
test('registry calls out partial runtime coverage and untested real CTA actions',()=>{
  const by=id=>registry.find(x=>x.id===id);
  assert.equal(by('javascriptErrors').implementation,'partial');
  assert.equal(by('networkErrors').implementation,'partial');
  assert.equal(by('ctaInteractions').implementation,'planned');
  assert.equal(by('interactionReadiness').implementation,'implemented');
});
test('runtime uncertainty prevents overall pass and does not falsely fail website',()=>{
  const base={status:'Passed with review',page:{},checks:{
    javascriptErrors:'Needs review',networkErrors:'Needs review',
    interactionReadiness:'Passed'
  }};
  const variation={...base,checks:{...base.checks,variationIdentity:
    'Active variation assignment detected (expected identity not supplied)'}};
  const cases=makeMatrix([{browser:'chrome',viewport:'1366x768',baseline:base,variation}]);
  assert.equal(cases[0].checks.find(x=>x.id==='javascriptErrors').status,'REVIEW_REQUIRED');
  assert.equal(cases[1].checks.find(x=>x.id==='networkErrors').status,'REVIEW_REQUIRED');
  assert.equal(aggregate(cases).status,'REVIEW_REQUIRED');
});
test('report includes evidence summaries and never publishes automatically',()=>{
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'dot-phase4-'));
  try{
    const s={status:'Passed with review',page:{},checks:{
      javascriptErrors:'Needs review',networkErrors:'Needs review',
      interactionReadiness:'Passed'
    },runtimeDiagnostics:{supported:true,javascriptErrors:[],unhandledRejections:[]},
      networkDiagnostics:{total:4,failedStatuses:0,unobservableStatuses:4},
      interactionReadiness:{visible:6,needsReview:0}};
    const records=[{browser:'chrome',viewport:'1366x768',
      baseline:s,variation:{...s,checks:{...s.checks}},domComparison:{status:'COMPARED',changes:[],counts:{}}}];
    const pkg=makePackage(temp,records,'unit-phase4');
    const html=fs.readFileSync(path.join(pkg.root,'index.html'),'utf8');
    const result=JSON.parse(fs.readFileSync(path.join(pkg.root,'results.json'),'utf8'));
    const sharepoint=JSON.parse(fs.readFileSync(path.join(pkg.root,'sharepoint-result.json'),'utf8'));
    assert(html.includes('Runtime, network and interaction observations'));
    assert(html.includes('post-load only'));
    assert.equal(result.runtimeEvidence.length,2);
    assert.equal(sharepoint.qaPassed,false);
    assert.equal(sharepoint.published,false);
  }finally{fs.rmSync(temp,{recursive:true,force:true});}
});
