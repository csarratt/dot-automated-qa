'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {assertViewport,parseViewport}=require('./viewport-check.cjs');
test('exact viewport measurement is PASS',()=>assert.deepEqual(
  assertViewport({width:390,height:844},parseViewport('390x844')),
  {status:'PASS',width:390,height:844}));
test('desktop minimum width is not silently accepted',()=>assert.throws(()=>
  assertViewport({width:500,height:844},parseViewport('390x844')),/VIEWPORT_UNSUPPORTED/));
test('incomplete and invalid sizes fail closed',()=>{
  assert.throws(()=>assertViewport(null,{width:390,height:844}),/VIEWPORT_UNSUPPORTED/);
  assert.throws(()=>parseViewport('200x100'),/outside/);
  assert.throws(()=>parseViewport('390'),/formatted/);
});
