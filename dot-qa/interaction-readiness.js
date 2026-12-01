'use strict';

// Read-only assessment. Never click links, submit forms, trigger financial
// actions, or change account/application state.
async function inspectSafeInteractions(browser) {
  return browser.execute(() => {
    const root=document.querySelector('main,[role="main"]')||document.body;
    const candidates=[...root.querySelectorAll('a[href],button,[role="button"]')].slice(0,400);
    const findings=[];
    let visible=0,apparentlyUsable=0,unverified=0;
    for(const el of candidates){
      const rect=el.getBoundingClientRect(),css=getComputedStyle(el);
      if(rect.width<2||rect.height<2||css.display==='none'||css.visibility==='hidden')continue;
      visible++;
      const label=String(el.getAttribute('aria-label')||el.innerText||'')
        .replace(/\s+/g,' ').trim().slice(0,90);
      const disabled=el.disabled===true||el.getAttribute('aria-disabled')==='true';
      const href=el.tagName==='A'?(el.getAttribute('href')||'').trim():'';
      const invalid=el.tagName==='A' && (!href||href==='#'||/^javascript:/i.test(href));
      const pointerBlocked=css.pointerEvents==='none';
      const unlabeled=!label && !el.querySelector('img[alt],svg[aria-label]');
      const issue=disabled?'DISABLED':invalid?'INVALID_DESTINATION':
        pointerBlocked?'POINTER_EVENTS_NONE':unlabeled?'UNLABELED':null;
      if(issue){
        unverified++;
        if(findings.length<30)findings.push({issue,tag:el.tagName.toLowerCase(),
          label,locationY:Math.round(rect.top+scrollY)});
      } else apparentlyUsable++;
    }
    return {
      method:'non-destructive-static-interaction-scan',
      visible,apparentlyUsable,needsReview:unverified,findings,
      truncated:candidates.length>=400,
      note:'Click, navigation, tracking and form behavior are NOT exercised'
    };
  });
}
function classifySafeInteractions(result){
  if(!result||result.truncated||result.visible===0||result.needsReview>0)
    return 'Needs review';
  return 'Passed'; // PASS for structural readiness ONLY, not interactive behavior.
}
module.exports={inspectSafeInteractions,classifySafeInteractions};
