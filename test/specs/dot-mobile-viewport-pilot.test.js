'use strict';
const {requirePublicUsaaUrl,createBaselineUrl}=require('../../dot-qa/url');
const mode=process.env.DOT_QA_MODE;
const fs=require('node:fs');
const path=require('node:path');
const {validatePage}=require('../../dot-qa/shared-page-validation');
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
    const destination=mode==='baseline'?createBaselineUrl(preview):preview;
    async function navigate(){
      await browser.url(destination);
      await browser.waitUntil(async()=>browser.execute(()=>
        document.readyState!=='loading'&&!!document.body),{
        timeout:45000,interval:700,
        timeoutMsg:'Mobile browser did not expose a document body'
      });
    }
    try{await navigate();}
    catch(error){
      if(!/did not expose a document body/i.test(String(error.message)))throw error;
      console.log('QA_NAVIGATION_RECOVERY: retrying document initialization once');
      await navigate();
    }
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
    // The lightweight pilot remains available; full QA uses the desktop checks.
    if(process.env.DOT_QA_MOBILE_FULL_QA==='true'){
      const output=process.env.DOT_QA_OUTPUT;
      if(!output||!path.isAbsolute(output)) throw new Error('Missing mobile evidence output');
      const platform=process.env.DOT_QA_MOBILE_PLATFORM;
      const prefix=[platform,deviceType,orientation.toLowerCase().replace(/_/g,'-'),mode].join('-');
      const shots=path.join(output,'screenshots'),snapshots=path.join(output,'snapshots');
      fs.mkdirSync(shots,{recursive:true,mode:0o700});
      fs.mkdirSync(snapshots,{recursive:true,mode:0o700});
      const caps=browser.capabilities||{};
      const browserVersion=await browser.execute(()=>{
        const ua=navigator.userAgent;
        const match=ua.match(/(?:Chrome|CriOS)\/([\d.]+)/)||ua.match(/Version\/([\d.]+)/);
        return match?match[1]:null;
      });
      const safe=value=>typeof value==='string'&&/^[a-zA-Z0-9 ._()-]{1,100}$/.test(value)?value:null;
      const matches=v=>v.width>0&&v.height>0&&
        (orientation==='LANDSCAPE'?v.width>v.height:v.height>v.width);
      const report={browser:platform==='ios'?'safari':'chrome',mode,deviceType,platform,orientation,
        viewportTarget:'native-'+orientation.toLowerCase(),viewportActual:evidence.viewport,
        resolvedPlatformVersion:safe(String(caps.platformVersion||caps['appium:platformVersion']||'')),
        resolvedDevice:safe(caps.deviceName||caps['appium:deviceName']),
        resolvedBrowserVersion:safe(browserVersion)||safe(caps.browserVersion),
        browserVersionSource:browserVersion?'user-agent':'session capability',
        sauceJobId:typeof browser.sessionId==='string'&&/^[a-f0-9-]{12,128}$/i.test(browser.sessionId)?browser.sessionId:null,
        status:'Blocked',checks:{},screenshots:{},notes:[]};
      try{
        await validatePage({browser,report,mode,prefix,shots,viewportMatches:matches,readinessTimeout:45000,
          expectedExperiment:process.env.DOT_QA_EXPECT_EXPERIMENT||null,
          expectedVariation:process.env.DOT_QA_EXPECT_VARIATION||null});
      }catch(error){
        if(report.status!=='Failed')report.status='Blocked';
        report.notes.push('Interrupted during: '+(report.executionStage||'unknown'));
        report.executionErrorKind=report.status==='Failed'?'QA_ASSERTION':'INCOMPLETE_EXECUTION';
        throw error;
      }finally{
        fs.writeFileSync(path.join(snapshots,prefix+'.json'),JSON.stringify(report,null,2),{mode:0o600});
        console.log('Mobile QA snapshot: '+prefix+' ('+report.status+')');
      }
      await browser.execute(()=>window.scrollTo(0,0));
    }
    }
    const failures=[];
    try{await collect(deviceType==='tablet'?'PORTRAIT':'PORTRAIT_REQUESTED');}
    catch(error){failures.push(error);}
    if(deviceType==='tablet'){
      try{await browser.execute(()=>window.scrollTo(0,0));await rotate('LANDSCAPE');await collect('LANDSCAPE');}
      catch(error){failures.push(error);}
    }
    if(failures.length)throw new Error(failures.map(e=>String(e.message).replace(/https?:\/\/[^\s]+/g,'[URL redacted]')).join('; '));
  });
});
