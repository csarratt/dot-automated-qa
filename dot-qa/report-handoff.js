'use strict';
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');

// This is a local handoff, not a Box API uploader or SharePoint publisher.
// Explicit destination approval is required before any file is copied.
function hash(file){
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}
function safeRelative(value){
  return typeof value==='string' &&
    /^(?:index\.html|results\.json|sharepoint-result\.json|screenshots\/[a-z0-9-]+\.png)$/i.test(value);
}
function readPackage(packageDir){
  const root=fs.realpathSync(packageDir);
  if(!fs.statSync(root).isDirectory())throw new Error('Package path is not a directory');
  const manifestFile=path.join(root,'manifest.json');
  if(fs.lstatSync(manifestFile).isSymbolicLink())
    throw new Error('Symlink manifests are not supported');
  const manifest=JSON.parse(fs.readFileSync(manifestFile,'utf8'));
  if(!manifest || typeof manifest.runId!=='string' ||
      !/^[a-z0-9-]{8,100}$/i.test(manifest.runId) ||
      !Array.isArray(manifest.files) || !manifest.files.length)
    throw new Error('Invalid QA package manifest');
  const names=new Set();
  for(const entry of manifest.files){
    if(!entry || !safeRelative(entry.path) || names.has(entry.path) ||
        !/^[a-f0-9]{64}$/i.test(entry.sha256) ||
        !Number.isSafeInteger(entry.bytes) || entry.bytes<0)
      throw new Error('Invalid manifest entry');
    names.add(entry.path);
    const full=path.join(root,entry.path);
    const stat=fs.lstatSync(full);
    if(!stat.isFile() || stat.isSymbolicLink() || stat.size!==entry.bytes ||
        hash(full)!==entry.sha256)
      throw new Error('Package integrity check failed for '+entry.path);
  }
  for(const required of ['index.html','results.json','sharepoint-result.json']){
    if(!names.has(required))throw new Error('Missing required QA package asset: '+required);
  }
  const result=JSON.parse(fs.readFileSync(path.join(root,'sharepoint-result.json'),'utf8'));
  if(result.runId!==manifest.runId || result.published!==false ||
      result.sharepointWriteStatus!=='NOT_ATTEMPTED')
    throw new Error('Handoff requires an unpublished, consistent SharePoint payload');
  return {root,manifest,result};
}
function checkDestination(destination,root,runId){
  const folder=fs.realpathSync(destination);
  if(!fs.statSync(folder).isDirectory())throw new Error('Destination must be a directory');
  // Prevent copying into the package itself or a folder beneath it.
  if(folder===root || folder.startsWith(root+path.sep))
    throw new Error('Destination cannot be inside the source package');
  const final=path.join(folder,'dot-qa-'+runId);
  if(fs.existsSync(final))throw new Error('Destination already contains this run; refusing overwrite');
  return {folder,final};
}
function handoff({packageDir,destination,approved=false,copy=fs.copyFileSync}){
  const pkg=readPackage(packageDir);
  const summary={
    runId:pkg.manifest.runId,
    status:pkg.result.status,qaPassed:pkg.result.qaPassed,
    executionComplete:pkg.result.executionComplete,
    assets:pkg.manifest.files.length,
    bytes:pkg.manifest.files.reduce((n,x)=>n+x.bytes,0),
    sharepointWriteStatus:'NOT_ATTEMPTED',
    destination:null,copyStatus:'DRY_RUN'
  };
  if(!destination)return summary;
  if(!approved)throw new Error('Copy requires --confirm-approved-destination');
  const {folder,final}=checkDestination(destination,pkg.root,pkg.manifest.runId);
  // Never write into an existing run. Stage under a unique temporary name
  // in the same destination; rename once every asset is verified.
  const stage=fs.mkdtempSync(path.join(folder,'.dot-qa-staging-'));
  try{
    for(const entry of pkg.manifest.files){
      const target=path.join(stage,entry.path);
      fs.mkdirSync(path.dirname(target),{recursive:true,mode:0o700});
      copy(path.join(pkg.root,entry.path),target);
      if(hash(target)!==entry.sha256)
        throw new Error('Copied asset checksum mismatch: '+entry.path);
    }
    fs.copyFileSync(path.join(pkg.root,'manifest.json'),path.join(stage,'manifest.json'));
    fs.renameSync(stage,final);
  }catch(error){
    fs.rmSync(stage,{recursive:true,force:true});
    throw error;
  }
  return {...summary,destination:final,copyStatus:'COPIED_LOCAL_ONLY'};
}
function main(argv){
  const value=key=>{
    const index=argv.indexOf(key);
    return index<0?undefined:argv[index+1];
  };
  const packageDir=value('--package');
  if(!packageDir || packageDir.startsWith('--'))
    throw new Error('Usage: node dot-qa/report-handoff.js --package /path/to/run/package [--copy-to /approved/BoxDrive/folder --confirm-approved-destination]');
  const destination=value('--copy-to');
  const approved=argv.includes('--confirm-approved-destination');
  if(approved && !destination)throw new Error('Approval flag supplied without --copy-to');
  const result=handoff({packageDir,destination,approved});
  console.log(JSON.stringify(result,null,2));
  if(result.copyStatus==='COPIED_LOCAL_ONLY')
    console.log('Files copied locally; Box synchronization and SharePoint publication were NOT verified.');
}
if(require.main===module){
  try{main(process.argv.slice(2));}
  catch(error){
    console.error('Report handoff failed: '+error.message);
    process.exitCode=1;
  }
}
module.exports={readPackage,handoff,checkDestination};
