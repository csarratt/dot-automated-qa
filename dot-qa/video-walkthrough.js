'use strict';

// Creates a deliberate, reviewable top-to-bottom walk-through within
// the existing Sauce Labs session. Sauce Labs records the session video.
// No images are generated; the recording remains a remote job asset.
async function fastWalkthrough(browser, options={}){
  const maxSteps=options.maxSteps||65, intervalMs=options.intervalMs||400, pauseMs=options.pauseMs||300;
  const start=await browser.execute(()=>{window.scrollTo(0,0);return window.innerHeight;});
  if(start<300)throw new Error('Viewport too small for page walk-through');
  await browser.pause(800);
  let steps=0,current=0,previous=-1;
  while(steps<maxSteps){
    const chunk=await browser.executeAsync((state,done)=>{
      const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
      (async()=>{
        let {current,previous}=state;
        for(let i=0;i<state.count;i++){
          const height=()=>Math.max(document.documentElement.scrollHeight,document.body.scrollHeight);
          window.scrollTo({top:Math.min(current,Math.max(0,height()-innerHeight)),left:0,behavior:'instant'});
          await wait(state.interval);
          if([...document.images].some(img=>{const r=img.getBoundingClientRect();return r.bottom>=0&&r.top<=innerHeight&&!img.complete;}))await wait(state.pause);
          const y=Math.round(scrollY);
          if(y+innerHeight>=height()-3)return {complete:true,steps:i+1,current:y,previous:y};
          if(y<=previous)return {complete:false,steps:i+1,reason:'Scrolling did not advance',current:y,previous:y};
          previous=y;current=y+Math.max(120,Math.floor(innerHeight*.8));
        }
        return {complete:false,steps:state.count,current,previous};
      })().then(done,()=>done({error:true}));
    },{current,previous,count:Math.min(8,maxSteps-steps),interval:intervalMs,pause:pauseMs});
    if(!chunk||chunk.error||!chunk.steps)throw new Error('Browser-side walkthrough unavailable');
    steps+=chunk.steps;current=chunk.current;previous=chunk.previous;
    if(chunk.complete||chunk.reason)return {method:'sauce-video-scroll-batched',complete:chunk.complete,steps,reason:chunk.reason||null,recordingAvailable:'NOT_VERIFIED'};
  }
  return {method:'sauce-video-scroll-batched',complete:false,steps,reason:'Maximum scroll steps reached',recordingAvailable:'NOT_VERIFIED'};
}
async function recordPageWalkthrough(browser, options = {}) {
  if(process.env.DOT_QA_FAST_WALKTHROUGH==='true'&&typeof browser.executeAsync==='function'){
    try{await browser.setTimeout({script:15000});return await fastWalkthrough(browser,options);}
    catch(error){if(/session.*(finished|terminated|deleted)|invalid session/i.test(String(error.message)))throw error; /* fall back to established remote-command walkthrough */ }
  }
  const maxSteps = options.maxSteps || 65;
  const intervalMs = options.intervalMs || 400;
  const pauseMs = options.pauseMs || 300;
  const start = await browser.execute(() => {
    window.scrollTo({top:0,left:0,behavior:'instant'});
    return {
      height:Math.max(document.documentElement.scrollHeight,document.body.scrollHeight),
      viewport:window.innerHeight
    };
  });
  if(start.viewport < 300) throw new Error('Viewport too small for page walk-through');
  await browser.pause(800); // Opening view, visible in recording.
  let current = 0;
  let steps = 0;
  let completed = false;
  let reason = null;
  const stepSize = Math.max(120,Math.floor(start.viewport * .8));
  for(;steps < maxSteps;steps++) {
    const state = await browser.execute(y => {
      const doc = document.documentElement;
      const bottom = Math.max(document.body.scrollHeight,doc.scrollHeight);
      const max = Math.max(0,bottom-window.innerHeight);
      window.scrollTo({top:Math.min(max,y),left:0,behavior:'instant'});
      return {max,bottom,viewport:window.innerHeight};
    },current);
    await browser.pause(intervalMs);
    const actual = await browser.execute(() => ({
      y:Math.round(window.scrollY),
      height:Math.max(document.documentElement.scrollHeight,document.body.scrollHeight),
      viewport:window.innerHeight,
      loadingImages:[...document.images].filter(img=>{
        const rect=img.getBoundingClientRect();
        return rect.bottom>=0 && rect.top<=innerHeight && !img.complete;
      }).length
    }));
    if(actual.loadingImages) await browser.pause(pauseMs);
    const bottomReached = actual.y + actual.viewport >= actual.height - 3;
    if(bottomReached) {
      completed=true;
      // Avoid issuing an additional remote command after completing the walk-through.
      break;
    }
    // Scroll according to actual position in case the page expanded.
    const next = actual.y + stepSize;
    if(next <= actual.y || (steps > 0 && actual.y <= current-stepSize &&
       actual.height <= state.bottom && actual.y < state.max)) {
      reason='Scrolling did not advance';
      break;
    }
    current=next;
  }
  if(!completed && !reason) reason='Maximum scroll steps reached';
  return {method:'sauce-video-scroll',complete:completed,
    steps:steps+1,reason,recordingAvailable:'NOT_VERIFIED'};
}
module.exports={recordPageWalkthrough};
