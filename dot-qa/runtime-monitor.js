'use strict';

// Installs passive monitoring after navigation. Cannot observe errors emitted
// before installation, cross-origin iframes, or every network operation.
async function startRuntimeMonitor(browser) {
  return browser.execute(() => {
    if (!window.__dotQaRuntimeV1) {
      const state={errors:[],rejections:[],startedAt:performance.now()};
      const sanitize=error => {
        const text=String(error||'').replace(/https?:\/\/[^\s"'<>]+/g,'[URL redacted]');
        return text.slice(0,180);
      };
      window.addEventListener('error',event=>{
        // Resource load errors are captured separately via Performance API.
        if (event.target && event.target !== window) return;
        if(state.errors.length<25) state.errors.push({
          type:'window-error',message:sanitize(event.message||'Script error')
        });
      },true);
      window.addEventListener('unhandledrejection',event=>{
        if(state.rejections.length<25)state.rejections.push({
          type:'unhandled-rejection',
          message:sanitize(event.reason?.message||event.reason||'Promise rejection')
        });
      });
      Object.defineProperty(window,'__dotQaRuntimeV1',{
        value:state,configurable:false,enumerable:false,writable:false
      });
    }
    return {installed:true,stage:'post-navigation'};
  });
}

async function inspectRuntimeMonitor(browser) {
  return browser.execute(() => {
    const state=window.__dotQaRuntimeV1;
    if(!state)return {supported:false,reason:'Runtime monitor not installed'};
    return {
      supported:true,stage:'post-navigation',
      observationMs:Math.round(performance.now()-state.startedAt),
      javascriptErrors:state.errors.slice(0,25),
      unhandledRejections:state.rejections.slice(0,25),
      earlyPageLoadCovered:false
    };
  });
}

function classifyRuntime(observation){
  if(!observation?.supported)return 'Needs review';
  if((observation.javascriptErrors?.length||0)+(observation.unhandledRejections?.length||0)>0)
    return 'Needs review';
  // Not a PASS: listeners attach only after page load; page-load JS failures
  // could have already occurred.
  return 'Needs review';
}
module.exports={startRuntimeMonitor,inspectRuntimeMonitor,classifyRuntime};
