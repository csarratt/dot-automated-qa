'use strict';

// Compare broken image resources without recording any image URLs or tokens.
// Hashing is for matching evidence across baseline and variation, not security.
function compareImageEvidence(baseline,variation) {
  const a=baseline?.page?.imageEvidence;
  const b=variation?.page?.imageEvidence;
  if(!a || !b) return {
    status:'BLOCKED',shared:[],baselineOnly:[],variationOnly:[],
    message:'Both image inventories are required to determine experiment impact'
  };
  const group=items=>{
    const map=new Map();
    for(const image of items||[]){
      const key=String(image.fingerprint||'');
      if(!key)continue;
      if(!map.has(key))map.set(key,[]);
      map.get(key).push(image);
    }
    return map;
  };
  const baselineMap=group(a.broken), variationMap=group(b.broken);
  const shared=[],baselineOnly=[],variationOnly=[];
  for(const [key,items] of baselineMap) {
    const matched=variationMap.get(key)||[];
    const common=Math.min(items.length,matched.length);
    shared.push(...items.slice(0,common).map(x=>({...x,classification:'shared'})));
    baselineOnly.push(...items.slice(common).map(x=>({...x,classification:'baseline-only'})));
  }
  for(const [key,items] of variationMap){
    const matched=baselineMap.get(key)||[];
    variationOnly.push(...items.slice(Math.min(matched.length,items.length))
      .map(x=>({...x,classification:'variation-only'})));
  }
  const complete=a.truncated!==true && b.truncated!==true &&
    a.unidentified===0 && b.unidentified===0;
  const placeholders={
    baseline:a.placeholderCount??(a.placeholders||[]).length,
    variation:b.placeholderCount??(b.placeholders||[]).length
  };
  const pending={
    baseline:a.pendingCount??(a.pending||[]).length,
    variation:b.pendingCount??(b.pending||[]).length
  };
  const requiresReview=placeholders.baseline>0 || placeholders.variation>0 ||
    pending.baseline>0 || pending.variation>0;
  return {
    status:!complete?'REVIEW_REQUIRED':
      variationOnly.length?'FAIL':
      shared.length||baselineOnly.length||requiresReview?'REVIEW_REQUIRED':'PASS',
    shared,baselineOnly,variationOnly,placeholders,pending,
    message:variationOnly.length?'New broken images appear in variation':
      shared.length?'Broken image resources also occur in baseline':
      baselineOnly.length?'Broken image resources occur only in baseline':
      requiresReview?'Image placeholders or unfinished loads need review':
      complete?'No broken image resources observed':'Image diagnostics incomplete'
  };
}
module.exports={compareImageEvidence};
