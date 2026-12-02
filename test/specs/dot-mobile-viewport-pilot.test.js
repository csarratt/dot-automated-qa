'use strict';
const {requirePublicUsaaUrl,createBaselineUrl}=require('../../dot-qa/url');
const mode=process.env.DOT_QA_MODE;
describe('DOT mobile virtual browser responsive viewport pilot',()=>{
  it('loads the experiment and measures its actual mobile CSS viewport',async()=>{
    if(!['baseline','variation'].includes(mode))
      throw new Error('Pilot mode must be baseline or variation');
    const preview=requirePublicUsaaUrl(process.env.DOT_QA_URL).toString();
    const deviceType=process.env.DOT_QA_DEVICE_TYPE||'phone';
    async function rotate(orientation){
      if(typeof browser.setOrientation!=='function')
        throw new Error('ORIENTATION_UNSUPPORTED: remote Appium command unavailable');
      const inverted=process.env.DOT_QA_MOBILE_PLATFORM==='android'&&deviceType==='tablet';
      const command=inverted?(orientation==='PORTRAIT'?'LANDSCAPE':'PORTRAIT'):orientation;
      console.log('Orientation request '+JSON.stringify({mode,deviceType,requested:orientation,command}));
      try{await browser.setOrientation(command);}
      catch(error){throw new Error('ORIENTATION_UNSUPPORTED: remote rotation to '+orientation+' failed',{cause:error});}
    }
    if(deviceType==='tablet') await rotate('PORTRAIT');
    await browser.url(mode==='baseline'?createBaselineUrl(preview):preview);
    await browser.waitUntil(async()=>browser.execute(()=>
      document.readyState!=='loading'&&!!document.body),{
      timeout:45000,interval:700,
      timeoutMsg:'Mobile browser did not expose a document body'
    });
    async function collect(orientation){
      if(deviceType==='tablet'){
        let previous='';let stable=0;let last=null;
        try{
        await browser.waitUntil(async()=>{
          const v=await browser.execute(()=>({width:window.innerWidth,height:window.innerHeight}));
          last=v;
          const matches=orientation==='PORTRAIT'?v.height>v.width:v.width>v.height;
          const key=v.width+'x'+v.height;
          stable=matches?(key===previous?stable+1:1):0;previous=key;
          return stable>=3;
        },{timeout:20000,interval:500,timeoutMsg:'ORIENTATION_NOT_VERIFIED: '+orientation+' CSS viewport did not stabilize'});
        }catch(error){
          console.error('Orientation diagnostic '+JSON.stringify({mode,deviceType,orientation,lastViewport:last}));
          throw error;
        }
      }
    const readEvidence=()=>browser.execute(()=>{
      const headings=[...document.querySelectorAll('h1, main h2')]
        .filter(el=>{
          const rect=el.getBoundingClientRect();
          return rect.width>0&&rect.height>0;
        });
      const doc=document.documentElement;
      return {
        viewport:{width:window.innerWidth,height:window.innerHeight},
        documentWidth:doc.scrollWidth,
        horizontalOverflow:Math.max(0,doc.scrollWidth-doc.clientWidth),
        hasVisibleHeading:headings.length>0,
        hasBodyText:(document.body?.innerText||'').trim().length>120
      };
    });
    let evidence;
    try{
      await browser.waitUntil(async()=>{
        evidence=await readEvidence();
        const {width,height}=evidence.viewport;
        const matches=deviceType!=='tablet'||(orientation==='PORTRAIT'?height>width:width>height);
        return width>0&&height>0&&matches&&evidence.hasVisibleHeading&&evidence.hasBodyText;
      },{timeout:45000,interval:1000,timeoutMsg:'MOBILE_CONTENT_NOT_VERIFIED: expected content or orientation not ready'});
    }catch(error){
      console.error('Mobile content diagnostic '+JSON.stringify({mode,deviceType,orientation,evidence}));
      throw error;
    }
    console.log('Mobile viewport evidence '+JSON.stringify({
      mode,platform:process.env.DOT_QA_MOBILE_PLATFORM,deviceType,orientation,...evidence
    }));
    if(!evidence.viewport.width||!evidence.viewport.height||
        !evidence.hasVisibleHeading||!evidence.hasBodyText)
      throw new Error('MOBILE_CONTENT_NOT_VERIFIED: mobile page not visibly ready');
    // Record overflow but do not claim a website defect solely from one pilot.
    }
    await collect(deviceType==='tablet'?'PORTRAIT':'PORTRAIT_REQUESTED');
    if(deviceType==='tablet'){
      await rotate('LANDSCAPE');
      await collect('LANDSCAPE');
    }
  });
});
