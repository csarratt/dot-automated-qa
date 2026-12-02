'use strict';
const {requirePublicUsaaUrl,createBaselineUrl}=require('../../dot-qa/url');
const mode=process.env.DOT_QA_MODE;
describe('DOT mobile virtual browser responsive viewport pilot',()=>{
  it('loads the experiment and measures its actual mobile CSS viewport',async()=>{
    if(!['baseline','variation'].includes(mode))
      throw new Error('Pilot mode must be baseline or variation');
    const preview=requirePublicUsaaUrl(process.env.DOT_QA_URL).toString();
    await browser.url(mode==='baseline'?createBaselineUrl(preview):preview);
    await browser.waitUntil(async()=>browser.execute(()=>
      document.readyState!=='loading'&&!!document.body),{
      timeout:45000,interval:700,
      timeoutMsg:'Mobile browser did not expose a document body'
    });
    const evidence=await browser.execute(()=>{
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
    console.log('Mobile viewport evidence '+JSON.stringify({
      mode,platform:process.env.DOT_QA_MOBILE_PLATFORM,deviceType:process.env.DOT_QA_DEVICE_TYPE||'phone',...evidence
    }));
    if(!evidence.viewport.width||!evidence.viewport.height||
        !evidence.hasVisibleHeading||!evidence.hasBodyText)
      throw new Error('MOBILE_CONTENT_NOT_VERIFIED: mobile page not visibly ready');
    // Record overflow but do not claim a website defect solely from one pilot.
  });
});
