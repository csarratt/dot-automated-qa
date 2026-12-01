'use strict';

// Passive Resource Timing inspection; no request interception, no raw URLs.
// responseStatus is browser-dependent and often unavailable for cross-origin
// resources without Timing-Allow-Origin. Unknown is NOT a pass.
async function inspectNetworkResources(browser) {
  return browser.execute(() => {
    const entries=performance.getEntriesByType('resource').slice(0,1200);
    const byType={};
    const failures=[];
    let observable=0, unknown=0, failed=0;
    for(const entry of entries){
      const kind=String(entry.initiatorType||'other').slice(0,25);
      byType[kind]=(byType[kind]||0)+1;
      const status=entry.responseStatus;
      if(typeof status!=='number'||status===0){
        unknown++;continue;
      }
      observable++;
      if(status>=400){
        failed++;
        if(failures.length<30)failures.push({
          initiatorType:kind,status:Math.round(status),
          // Only a pathname class, never a sensitive URL or query string.
          resourceClass:kind
        });
      }
    }
    return {
      method:'performance-resource-timing',
      total:entries.length,observedStatuses:observable,
      unobservableStatuses:unknown,failedStatuses:failed,
      failures,byType,truncated:performance.getEntriesByType('resource').length>1200,
      coverage:'partial',
      limitations:[
        'Resource Timing is not a complete network log',
        'Some resource response statuses are hidden by browser/cross-origin rules',
        'Fetch/XHR failures, retries and post-observation activity can be missed',
        'No URLs or payloads are stored'
      ]
    };
  });
}
function classifyNetwork(result){
  if(!result || result.truncated)return 'Needs review';
  if(result.failedStatuses>0)return 'Needs review';
  // Even when statuses are visible, this is not a full network failure test.
  return 'Needs review';
}
module.exports={inspectNetworkResources,classifyNetwork};
