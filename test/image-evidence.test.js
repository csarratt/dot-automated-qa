'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {compareImageEvidence}=require('../dot-qa/image-evidence');
const {makePackage}=require('../dot-qa/report-package');
const {makeMatrix,aggregate}=require('../dot-qa/result-engine');

const evidence=broken=>({page:{imageEvidence:{
  broken:broken.map(fingerprint=>({fingerprint,visible:false,width:0,height:0})),
  truncated:false,unidentified:0
}}});
test('shared broken resources are review, not variation failure',()=>{
  const comparison=compareImageEvidence(evidence(['a','b','c']),evidence(['a','b','c']));
  assert.equal(comparison.status,'REVIEW_REQUIRED');
  assert.equal(comparison.shared.length,3);
  assert.equal(comparison.variationOnly.length,0);
});
test('new broken image in variation is a failure',()=>{
  const comparison=compareImageEvidence(evidence(['a']),evidence(['a','new']));
  assert.equal(comparison.status,'FAIL');
  assert.deepEqual(comparison.variationOnly.map(x=>x.fingerprint),['new']);
});
test('one repaired image on variation is baseline only',()=>{
  const comparison=compareImageEvidence(evidence(['a','b']),evidence(['b']));
  assert.equal(comparison.status,'REVIEW_REQUIRED');
  assert.equal(comparison.baselineOnly.length,1);
});
test('missing/incomplete inventories do not create a false pass',()=>{
  assert.equal(compareImageEvidence(evidence([]),null).status,'BLOCKED');
  const partial=evidence([]);
  partial.page.imageEvidence.truncated=true;
  assert.equal(compareImageEvidence(partial,evidence([])).status,'REVIEW_REQUIRED');
});
test('overall decision remains review for shared failed resources',()=>{
  const base={status:'Passed with review',page:{},checks:{images:'Needs review'}};
  const variation={status:'Passed with review',page:{},checks:{images:'Needs review'}};
  const result=aggregate(makeMatrix([{browser:'chrome',viewport:'1366x768',baseline:base,variation}]));
  assert.equal(result.status,'REVIEW_REQUIRED');
});
test('report packages safe image fingerprints and labels',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dot-image-test-'));
  try {
    const images=compareImageEvidence(evidence(['asset1']),evidence(['asset1']));
    const records=[{browser:'chrome',viewport:'1366x768',
      baseline:{status:'Passed with review',page:{},checks:{images:'Needs review'}},
      variation:{status:'Passed with review',page:{},checks:{images:'Needs review'}},
      imageComparison:images}];
    const pkg=makePackage(dir,records,'unit-image-evidence');
    const html=fs.readFileSync(path.join(pkg.root,'index.html'),'utf8');
    const results=JSON.parse(fs.readFileSync(path.join(pkg.root,'results.json'),'utf8'));
    assert(html.includes('Broken-image comparison'));
    assert(html.includes('SHARED WITH BASELINE'));
    assert.equal(results.imageComparisons[0].comparison.shared.length,1);
    assert.equal(results.qaPassed,false);
  } finally {fs.rmSync(dir,{recursive:true,force:true});}
});

test('empty-source placeholders are review findings, not broken resources',()=>{
  const baseline=evidence([]);
  const variation=evidence([]);
  baseline.page.imageEvidence.placeholders=Array.from({length:6},
    ()=>({fingerprint:null,visible:true,width:72,height:72}));
  baseline.page.imageEvidence.placeholderCount=6;
  variation.page.imageEvidence.placeholders=[...baseline.page.imageEvidence.placeholders];
  variation.page.imageEvidence.placeholderCount=6;
  const cmp=compareImageEvidence(baseline,variation);
  assert.equal(cmp.status,'REVIEW_REQUIRED');
  assert.equal(cmp.shared.length,0);
  assert.equal(cmp.variationOnly.length,0);
  assert.deepEqual(cmp.placeholders,{baseline:6,variation:6});
});
test('pending image sources prevent an unsupported image PASS',()=>{
  const baseline=evidence([]);
  const variation=evidence([]);
  variation.page.imageEvidence.pendingCount=2;
  const cmp=compareImageEvidence(baseline,variation);
  assert.equal(cmp.status,'REVIEW_REQUIRED');
  assert.equal(cmp.pending.variation,2);
});
