'use strict';
const {parseViewport,assertViewport}=require('./viewport-check.cjs');
const {requirePublicUsaaUrl,createBaselineUrl}=require('../../dot-qa/url.js');
const requested=parseViewport(process.env.DOT_QA_VIEWPORT||'390x844');
const mode=process.env.DOT_QA_MODE;
describe('WDIO 9 isolated viewport compatibility',()=>{
  it('renders an exact responsive CSS viewport without full QA coverage',async()=>{
    if(typeof browser.setViewport!=='function')
      throw new Error('VIEWPORT_UNSUPPORTED: WDIO 9 setViewport command unavailable');
    const url=requirePublicUsaaUrl(process.env.DOT_QA_URL).toString();
    await browser.url(mode==='baseline'?createBaselineUrl(url):url);
    try{
      await browser.setViewport(requested);
    }catch(error){
      throw new Error('VIEWPORT_UNSUPPORTED: WebDriver BiDi setViewport rejected ('+
        String(error.name||'unknown error').slice(0,60)+')');
    }
    const measured=await browser.execute(()=>({
      width:window.innerWidth,height:window.innerHeight
    }));
    const result=assertViewport(measured,requested);
    console.log('Viewport pilot '+mode+': '+result.status+' '+result.width+'x'+result.height);
  });
});
