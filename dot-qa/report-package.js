'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { makeMatrix, aggregate, validateContract } = require('./result-engine');

function esc(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, c =>
    ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function verifyPath(base, rel) {
  if (typeof rel !== 'string' || !/^screenshots\/[a-z0-9-]+\.png$/i.test(rel))
    return null;
  const full = path.resolve(base, rel);
  if (!full.startsWith(path.resolve(base) + path.sep)) return null;
  return fs.existsSync(full) && fs.statSync(full).isFile() ? full : null;
}
function sha256(full) {
  return crypto.createHash('sha256').update(fs.readFileSync(full)).digest('hex');
}
function makePackage(runRoot, records, runId, opts = {}) {
  const cases = makeMatrix(records, opts.profile || {});
  const summary = aggregate(cases);
  validateContract(cases, summary);

  const out = path.join(runRoot, 'package');
  const captures = path.join(out, 'screenshots');
  fs.mkdirSync(captures, {recursive:true,mode:0o700});
  const copied = new Map();
  const screenshotEvidence = [];

  for (const record of records) {
    for (const mode of ['baseline','variation']) {
      const snap = record[mode] || {};
      for (const [label, rel] of Object.entries(snap.screenshots || {})) {
        const source = verifyPath(runRoot, rel);
        if (!source) continue;
        const filename = path.basename(rel);
        const destination = path.join(captures, filename);
        if (!copied.has(filename)) {
          fs.copyFileSync(source,destination);
          copied.set(filename,'screenshots/'+filename);
        }
        screenshotEvidence.push({
          browser:record.browser,viewport:record.viewport,mode,
          type:label,path:copied.get(filename)
        });
      }

    }
  }
  // Fast operational summary: execution health is independent of whether
  // the complete mandatory QA contract is satisfied.
  const executionRows=records.map(r=>{
    const byMode=mode=>{
      const snap=r[mode]||{};
      return !snap.page||snap.status==='Blocked'||snap.status==='Not executed'
        ? 'BLOCKED' : snap.status==='Failed'?'FAIL':'COMPLETED';
    };
    const cmp=r.imageComparison||{};
    return {
      browser:r.browser,viewport:r.viewport,
      baseline:byMode('baseline'),variation:byMode('variation'),
      newBrokenImages:(cmp.variationOnly||[]).length,
      assignmentVerified:r.assignmentVerified??null,
      imageComparison:cmp.status||'NOT_TESTED',
      domComparison:r.domComparison?.status||'NOT_TESTED',
      videoEvidence:['baseline','variation'].every(mode=>
        r[mode]?.videoWalkthrough?.complete===true)
        ? 'SCROLL_COMPLETED':'NOT_VERIFIED',
      viewportUnsupported:['baseline','variation'].some(mode=>
        r[mode]?.executionErrorKind==='VIEWPORT_UNSUPPORTED')
    };
  });
  const executionComplete=executionRows.every(x=>
    x.baseline==='COMPLETED'&&x.variation==='COMPLETED');
  const newBrokenImageRegressions=executionRows.reduce((n,x)=>n+x.newBrokenImages,0);
  const operational={
    executionComplete,
    experiencesCompleted:executionRows.reduce((n,x)=>
      n+Number(x.baseline==='COMPLETED')+Number(x.variation==='COMPLETED'),0),
    experiencesExpected:executionRows.length*2,
    browserViewportPairs:executionRows.length,
    newBrokenImageRegressions,
    rows:executionRows,
    coverageComplete:summary.passed,
    verdict:summary.status
  };
  const payload = {
    schemaVersion:'2.0',
    runId,
    createdAt:new Date().toISOString(),
    overallStatus:summary.status,
    qaPassed:opts.performance?.scope==='targeted'?false:summary.passed,
    counts:summary.counts,
    operational,
    performance:opts.performance||null,
    environments:records.map(r=>({browser:r.browser,viewport:r.viewport,environmentMatch:r.environmentMatch??null,deviceIdentity:r.deviceIdentity||'NOT_ASSESSED',assignmentVerified:r.assignmentVerified??null,mismatchReasons:r.environmentMismatchReasons||[],experiences:['baseline','variation'].map(mode=>({mode,viewportActual:r[mode]?.page?.viewport||null,device:r[mode]?.resolvedDevice||null,os:r[mode]?.resolvedPlatformVersion||null,browserVersion:r[mode]?.resolvedBrowserVersion||null,renderingFingerprint:r[mode]?.page?.renderingFingerprint||null,optimizelyDiagnostics:r[mode]?.optimizely?Object.fromEntries(['sdkPresent','sdkQueue','sdkAvailable','stateAvailable','experimentStateApi','campaignStateApi','snippetElementPresent','snippetResourceObserved','stateReadError'].map(k=>[k,r[mode].optimizely[k]??null])):null}))})),
    requiredCount:summary.requiredCount,
    requiredPassed:summary.requiredPassed,
    cases,
    findings:summary.findings,
    screenshots:screenshotEvidence,
    imageComparisons:records.map(r=>({browser:r.browser,viewport:r.viewport,
      comparison:r.imageComparison||{status:'NOT_TESTED'}})),
    runtimeEvidence:records.flatMap(r=>['baseline','variation'].map(mode=>({
      browser:r.browser,viewport:r.viewport,mode,
      javascript:r[mode]?.runtimeDiagnostics||null,
      network:r[mode]?.networkDiagnostics||null,
      interactionReadiness:r[mode]?.interactionReadiness||null
    }))),
    domComparisons:records.map(r=>({
      browser:r.browser,viewport:r.viewport,
      comparison:r.domComparison||{status:'NOT_TESTED'}
    })),
    responsiveFindings:records.flatMap(r=>['baseline','variation'].flatMap(mode=>
      (r[mode]?.responsive?.findings||[]).map(issue=>({
        browser:r.browser,viewport:r.viewport,mode,...issue
      })))),
    videoSessions:records.flatMap(r=>['baseline','variation'].map(mode=>({
      browser:r.browser,viewport:r.viewport,mode,
      jobId:r[mode]?.sauceJobId || null,
      scrollComplete:r[mode]?.videoWalkthrough?.complete === true,
      videoAssetVerified:false
    }))),
    warnings:[
      'No external publication or member-data approval is implied by this local package.',
      'Screenshots and Sauce Labs session videos may contain confidential information; review access and handling before publishing.',
      'Expected variation DOM and metric validation, full browser runtime/network coverage, CTA interaction execution, and visual regression are not yet implemented.',
      'PASS means all applicable required checks completed and passed, not authorization to publish.'
    ]
  };
  const sharepoint = {
    schemaVersion:'2.0',
    runId, completedAt:payload.createdAt,
    qaPassed:opts.performance?.scope==='targeted'?false:summary.passed, status:opts.performance?.scope==='targeted'&&summary.passed?'REVIEW_REQUIRED':summary.status,
    scope:opts.performance?.scope||'legacy',
    executionComplete:operational.executionComplete,
    experiencesCompleted:operational.experiencesCompleted,
    experiencesExpected:operational.experiencesExpected,
    browserViewportPairs:operational.browserViewportPairs,
    newBrokenImageRegressions:operational.newBrokenImageRegressions,
    checksPassed:summary.counts.PASS,
    checksFailed:summary.counts.FAIL,
    checksReviewRequired:summary.counts.REVIEW_REQUIRED,
    checksBlocked:summary.counts.BLOCKED,
    checksNotTested:summary.counts.NOT_TESTED,
    mandatoryPassed:summary.requiredPassed,
    mandatoryTotal:summary.requiredCount,
    browserViewportExperiences:summary.caseCount,
    criticalFindings:summary.findings.filter(f=>f.severity==='critical').length,
    reportRelativePath:'index.html',
    packageRelativePath:'package/',
    published:false,
    boxReportUrl:null,
    sharepointWriteStatus:'NOT_ATTEMPTED'
  };
  const write = (filename,value) => fs.writeFileSync(
    path.join(out,filename), JSON.stringify(value,null,2)+'\n', {mode:0o600});
  write('results.json',payload);
  write('sharepoint-result.json',sharepoint);

  const quickRows=executionRows.map(x=>'<tr><td>'+esc(x.browser)+
    '</td><td>'+esc(x.viewport)+'</td><td>'+esc(x.baseline)+
    '</td><td>'+esc(x.variation)+'</td><td>'+esc(x.imageComparison)+
    '</td><td>'+esc(x.videoEvidence)+'</td></tr>').join('');
  const quickSummary='<section class="qa-overview"><h2>Run at a glance</h2>'+
    '<p><strong>Browser execution:</strong> '+operational.experiencesCompleted+
    ' / '+operational.experiencesExpected+' experiences completed'+
    ' · <strong>Candidate new broken image resources in variation:</strong> '+
    operational.newBrokenImageRegressions+
    ' · <strong>Mandatory QA:</strong> '+summary.requiredPassed+
    ' / '+summary.requiredCount+' checks passed</p>'+
    '<p class="muted">Completion means the automated browser session finished, not that all QA checks passed. VIEWPORT UNSUPPORTED means desktop window resizing could not achieve the requested CSS size; it is not a website defect. This test does not yet certify initial-load errors, all network failures, actual CTA behavior, or Optimizely metrics. Review status remains conservative.</p>'+
    '<details><summary>Browser and viewport execution overview</summary>'+
    '<table><thead><tr><th>Browser</th><th>Viewport</th><th>Baseline</th>'+
    '<th>Variation</th><th>Image comparison</th><th>Video scroll</th>'+
    
    '</tr></thead><tbody>'+quickRows+'</tbody></table></details></section>';
  const checkById=new Map(cases.flatMap(c=>c.checks).map(c=>[c.id,c]));
  const deferred=summary.findings.filter(x=>x.status==='NOT_TESTED'&&checkById.get(x.id)?.implementation==='planned');
  const actionable=summary.findings.filter(x=>!deferred.includes(x));
  const decisionSummary='<section><h2>What needs attention</h2><p><strong>Failed checks:</strong> '+summary.counts.FAIL+' · <strong>Blocked:</strong> '+summary.counts.BLOCKED+' · <strong>Review required:</strong> '+summary.counts.REVIEW_REQUIRED+' · <strong>Not tested:</strong> '+summary.counts.NOT_TESTED+'</p><p>Execution completion is not approval to publish. Planned mandatory coverage remains outstanding; existing DOT manual review and publication controls still apply.</p></section>';
  const byKey=(rows)=>[...rows.reduce((map,x)=>{
    const key=x.id+'|'+x.status+'|'+x.severity;
    const existing=map.get(key);
    if(existing) {existing.count++;if(existing.examples.length<4)
      existing.examples.push(x.browser+' / '+x.viewport+' / '+x.mode);}
    else map.set(key,{id:x.id,title:x.title,status:x.status,
      severity:x.severity,count:1,examples:[x.browser+' / '+x.viewport+' / '+x.mode]});
    return map;
  },new Map()).values()];
  const activeGroups=byKey(actionable);
  const gapGroups=byKey(deferred);
  const groupRows=groups=>groups.map(x=>
    '<tr><td>'+esc(x.status)+'</td><td>'+esc(x.severity)+
    '</td><td>'+esc(x.title)+'</td><td>'+x.count+
    '</td><td>'+esc(x.examples.join('; '))+(x.count>x.examples.length?' ...':'')+
    '</td></tr>').join('');
  const groupedTable=(groups,empty)=>'<table><thead><tr><th>Status</th>'+
    '<th>Severity</th><th>Check</th><th>Occurrences</th><th>Examples</th></tr>'+
    '</thead><tbody>'+(groupRows(groups)||'<tr><td colspan="5">'+esc(empty)+
    '</td></tr>')+'</tbody></table>';
  const runtimeRows=records.flatMap(r=>['baseline','variation'].map(mode=>{
    const snap=r[mode]||{};
    const js=snap.runtimeDiagnostics||{};
    const net=snap.networkDiagnostics||{};
    const ctrl=snap.interactionReadiness||{};
    return '<tr><td>'+esc(r.browser)+'</td><td>'+esc(r.viewport)+'</td>'+
      '<td>'+esc(mode)+'</td>'+
      '<td>'+esc((js.javascriptErrors||[]).length+(js.unhandledRejections||[]).length)+
      ' observed (post-load only)</td>'+
      '<td>'+esc(net.failedStatuses??'Not observed')+' reported failures / '+
      esc(net.unobservableStatuses??'unknown')+' unknown statuses</td>'+
      '<td>'+esc(ctrl.needsReview??'unknown')+' candidates</td></tr>';
  })).join('');
  const runtimeSummary='<table><thead><tr><th>Browser</th><th>Viewport</th>'+
    '<th>Experience</th><th>JS errors</th><th>Network status</th>'+
    '<th>Control review candidates</th></tr></thead><tbody>'+runtimeRows+'</tbody></table>'+
    '<p class="muted">This evidence is partial: JS listeners begin after initial navigation, network status visibility varies by browser and origin, and controls are not clicked. Zero observed errors does not establish error-free behavior.</p>';
  const imageRows=records.map(r=>{
    const cmp=r.imageComparison||{};
    const issues=[...(cmp.variationOnly||[]).map(x=>({...x,category:'NEW IN VARIATION'})),
      ...(cmp.shared||[]).map(x=>({...x,category:'SHARED WITH BASELINE'})),
      ...(cmp.baselineOnly||[]).map(x=>({...x,category:'BASELINE ONLY'}))];
    const detail=issues.slice(0,60).map(x=>'<tr><td>'+esc(x.category)+
      '</td><td>'+esc(x.fingerprint)+'</td><td>'+
      esc(x.visible?'Visible':'Not visibly rendered')+'</td><td>'+
      esc(x.width)+' × '+esc(x.height)+'</td></tr>').join('');
    return '<details><summary>'+esc(r.browser)+' · '+esc(r.viewport)+' · '+
      esc(cmp.status||'NOT_TESTED')+' · '+esc(cmp.message||'No comparison available')+' · '+esc(cmp.attribution||'Attribution not assessed')+
      '</summary><p>Shared: '+(cmp.shared||[]).length+
      ' · New in variation: '+(cmp.variationOnly||[]).length+
      ' · Baseline only: '+(cmp.baselineOnly||[]).length+'</p>'+
      '<p>Empty-source placeholders: baseline '+esc(cmp.placeholders?.baseline??'unknown')+
      ', variation '+esc(cmp.placeholders?.variation??'unknown')+
      ' · Pending image loads: baseline '+esc(cmp.pending?.baseline??'unknown')+
      ', variation '+esc(cmp.pending?.variation??'unknown')+'</p>'+
      '<p class="muted">Fingerprints identify image resource paths without including URLs or preview tokens. Empty-source placeholders are not classified as failed image requests. Shared errors require review but are not proof the experiment caused them.</p>'+
      (detail?'<table><thead><tr><th>Classification</th><th>Image fingerprint</th>'+
      '<th>Visibility</th><th>Dimensions</th></tr></thead><tbody>'+
      detail+'</tbody></table>':'')+'</details>';
  }).join('');
  const comparisons=records.map(r=>{
    const result=r.domComparison||{};
    const counts=result.counts||{};
    const shifts=result.structuralShifts||[];
    const shiftsHtml=shifts.map(s=>'<p><strong>Structural shift:</strong> '+
      esc(s.elementCount)+' downstream elements moved '+
      esc(Math.abs(s.displacementY))+' pixels '+
      (s.displacementY<0?'upward':'downward')+
      ' (approximately). Examples: '+esc(s.examples.join('; '))+
      '. Confirm intended change before approving.</p>').join('');
    const changes=(result.changes||[]).slice(0,70);
    const items=changes.map(x=>'<tr><td>'+esc(x.type)+'</td><td>'+
      esc(x.kind)+'</td><td>'+esc(x.label)+'</td><td>'+
      esc(x.count||([x.dx,x.dy,x.dw,x.dh].join('/')))+
      '</td></tr>').join('');
    const responsive=['baseline','variation'].flatMap(mode=>
      (r[mode]?.responsive?.findings||[]).map(x=>({mode,...x})));
    return '<details><summary>'+esc(r.browser)+' · '+esc(r.viewport)+
      ' · '+esc(result.status||'NOT_TESTED')+'</summary>'+
      '<p>Added '+(counts.added||0)+' · Removed '+(counts.removed||0)+
      ' · Repositioned '+(counts.repositioned||0)+
      ' (grouped into '+shifts.length+' shared shifts where applicable)'+
      ' · Responsive candidates '+responsive.length+'</p>'+shiftsHtml+
      '<p class="muted">Changes require interpretation; they are not automatically defects. Dynamic content may change independently of Optimizely.</p>'+
      (items?'<table><thead><tr><th>Change</th><th>Type</th><th>Label</th><th>Count / position delta</th></tr></thead><tbody>'+
        items+'</tbody></table>':'<p>No semantic/geometry changes in collected elements.</p>')+
      (responsive.length?'<h4>Responsive layout candidates</h4><table><thead><tr>'+
        '<th>Experience</th><th>Issue</th><th>Element</th><th>Position</th></tr></thead><tbody>'+
        responsive.slice(0,40).map(x=>'<tr><td>'+esc(x.mode)+'</td><td>'+
        esc(x.code)+'</td><td>'+esc(x.label)+'</td><td>'+
        esc(x.x)+', '+esc(x.y)+'</td></tr>').join('')+
        '</tbody></table>':'')+'</details>';
  }).join('');
  const matrix = cases.map(c =>
    '<details><summary>'+esc(c.browser)+' · '+esc(c.viewport)+' · '+
    esc(c.mode)+' ('+esc(c.executionStatus)+')</summary><table><thead><tr>'+
    '<th>Check</th><th>Severity</th><th>Result</th><th>Detail</th></tr></thead><tbody>'+
    c.checks.map(x=>'<tr><td>'+esc(x.title)+'</td><td>'+esc(x.severity)+
      '</td><td>'+esc(x.status)+'</td><td>'+esc(x.detail)+'</td></tr>').join('')+
    '</tbody></table></details>').join('');
  const gallery = records.map(r => {
    const one = mode => {
      const snap = r[mode] || {};
      const id = snap.sauceJobId;
      const safeId = typeof id === 'string' && /^[a-f0-9-]{12,128}$/i.test(id) ? id : null;
      const jobUrl = safeId ? 'https://app.saucelabs.com/tests/'+safeId : null;
      const status = snap.videoWalkthrough?.complete ? 'Scroll completed' :
        'Scroll incomplete / not verified';
      return '<div class="gallery-column"><h4>'+esc(mode)+'</h4>'+
        '<p>'+esc(status)+'</p>'+
        (jobUrl ? '<p><a href="'+esc(jobUrl)+'" target="_blank" rel="noopener noreferrer">Watch or download recording in Sauce Labs</a></p>'
          : '<p>Session link unavailable</p>')+
        '<p class="muted">Recording availability not verified; Sauce Labs access required. Assets expire under the Sauce Labs retention policy.</p>'+
        (snap.screenshots?.top ?
          '<p><a href="'+esc(snap.screenshots.top)+'">Top screenshot</a></p>' : '')+
        '</div>';
    };
    return '<details><summary>'+esc(r.browser)+' · '+esc(r.viewport)+
      ' — recorded walkthrough</summary><div class="compare-grid">'+
      one('baseline')+one('variation')+'</div></details>';
  }).join('');
  const html = '<!doctype html><html lang="en"><head><meta charset="utf-8">'+
    '<meta name="viewport" content="width=device-width,initial-scale=1">'+
    '<title>DOT QA · '+esc(runId)+'</title><style>'+
    'body{font:15px system-ui,sans-serif;max-width:1200px;margin:24px auto;padding:0 20px;color:#252a30}'+
    'table{border-collapse:collapse;width:100%;margin-bottom:20px}th,td{padding:9px;text-align:left;border-bottom:1px solid #ddd;vertical-align:top}'+
    'th{background:#f2f4f6}td{overflow-wrap:anywhere}details{margin:10px 0;padding:10px;border:1px solid #ddd;border-radius:6px}'+
    'summary{cursor:pointer;font-weight:600}h1,h2{line-height:1.3}.muted{color:#555}a{color:#18538a}'+
    '.compare-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:15px}'+
    '.gallery-column{min-width:0}.gallery-column img{width:100%;display:block}'+
    '.gallery-column figure{margin:0 0 10px;border:1px solid #ccc}'+
    '.gallery-column figcaption{padding:4px 8px;font-size:12px;background:#f2f4f6}'+
    '@media(max-width:720px){.compare-grid{grid-template-columns:1fr}}</style></head><body>'+
    '<h1>DOT Automated Experiment QA</h1><p><strong>Overall status: '+
    esc(summary.status)+'</strong> · QA passed: '+(summary.passed?'Yes':'No')+'</p>'+
    '<p class="muted">Execution '+esc(runId)+' · '+esc(payload.createdAt)+
    ' · '+summary.requiredPassed+' / '+summary.requiredCount+' mandatory checks passed</p>'+
    (opts.performance?.scope==='targeted'?'<p><strong>Targeted retest:</strong> This report covers only selected environments and does not certify the full testing matrix.</p>':'')+
    '<p><strong>Decision rule:</strong> FAIL overrides BLOCKED; BLOCKED overrides REVIEW REQUIRED; only a fully complete mandatory suite can PASS. NOT TESTED is never a pass.</p>'+
    decisionSummary+quickSummary+
    (opts.performance?'<p><strong>Execution time:</strong> '+Math.round(opts.performance.elapsedMs/1000)+' seconds · concurrency '+esc(opts.performance.concurrency)+' · '+opts.performance.sessions.reduce((n,s)=>n+(s.attempts?.length||1),0)+' session launches</p>':'')+
    (opts.performance?'<h2>Session recovery</h2><table><thead><tr><th>Environment</th><th>Experience</th><th>Initial outcome</th><th>Final outcome</th><th>Attempts</th></tr></thead><tbody>'+opts.performance.sessions.map(s=>'<tr><td>'+esc(s.key)+'</td><td>'+esc(s.mode)+'</td><td>'+esc(s.attempts?.[0]?.kind||'Not recorded')+'</td><td>'+esc(s.kind||'Not recorded')+'</td><td>'+esc(s.attempts?.length||1)+'</td></tr>').join('')+'</tbody></table>':'')+
    (opts.performance?'<h2>Resolved environments</h2><table><thead><tr><th>Browser / device</th><th>Layout</th><th>Baseline</th><th>Variation</th><th>Comparable</th></tr></thead><tbody>'+payload.environments.map(e=>'<tr><td>'+esc(e.browser)+'</td><td>'+esc(e.viewport)+'</td>'+e.experiences.map(x=>'<td>'+esc([x.device,x.os,x.browserVersion,x.viewportActual?x.viewportActual.width+"x"+x.viewportActual.height:null].filter(Boolean).join(" / ")||"Unavailable")+'</td>').join('')+'<td>'+esc(e.environmentMatch===true?'Yes':e.environmentMatch===false?'Unverified: '+e.mismatchReasons.join('; '):'Not assessed')+'</td></tr>').join('')+'</tbody></table>':'')+
    (opts.performance?'<details><summary>Rendering and Optimizely diagnostics</summary><p class="muted">Rendering equivalence does not establish exact device identity. Resource observations do not prove snippet execution.</p>'+payload.environments.map(e=>'<h4>'+esc(e.browser+' / '+e.viewport)+'</h4><p>Device identity: '+esc(e.deviceIdentity)+' · Expected variation verified: '+esc(e.assignmentVerified===true?'Yes':'No')+'</p><pre style="white-space:pre-wrap">'+esc(JSON.stringify(e.experiences,null,2))+'</pre>').join('')+'</details>':'')+
    '<h2>Actionable findings ('+actionable.length+')</h2>'+
    groupedTable(activeGroups,'No actionable findings detected by the implemented checks')+
    '<h2>Video walkthroughs</h2>'+gallery+
    '<h2>Broken-image comparison</h2>'+imageRows+
    '<h2>Runtime, network and interaction observations</h2>'+runtimeSummary+
    '<h2>DOM and responsive comparisons</h2>'+comparisons+
    '<details><summary>Coverage not implemented ('+deferred.length+' results)</summary>'+
    '<p class="muted">These are required checks awaiting future implementation, not newly discovered website defects. They prevent an overall PASS.</p>'+
    groupedTable(gapGroups,'No missing mandatory coverage')+'</details>'+
    '<h2>Browser and viewport matrix</h2>'+matrix+
    '<p class="muted">Sauce Labs videos are not included in this package. Remote links require appropriate account access and are subject to asset retention. No Box or SharePoint upload was performed. Legacy report.html is available for desktop-only runs.</p>'+
    '</body></html>';
  fs.writeFileSync(path.join(out,'index.html'),html,{mode:0o600});

  const names = ['index.html','results.json','sharepoint-result.json',
    ...[...copied.values()].sort()];
  const manifest = {
    schemaVersion:'2.0',runId,
    entrypoint:'index.html',
    sharepointPayload:'sharepoint-result.json',
    publicationStatus:'NOT_PUBLISHED',
    files:names.map(name=>({
      path:name,bytes:fs.statSync(path.join(out,name)).size,
      sha256:sha256(path.join(out,name))
    }))
  };
  write('manifest.json',manifest);
  return {root:out,summary,sharepoint,manifest};
}
module.exports = { makePackage };
