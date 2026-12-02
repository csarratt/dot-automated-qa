'use strict';
const fs=require('node:fs');
const path=require('node:path');
const DEFAULT_CONFIG=path.join(__dirname,'mobile-devices.json');
function getProfile({platform,profile='verified',configFile=DEFAULT_CONFIG}={}){
  if(!['ios','android'].includes(platform))
    throw new Error('Platform must be ios or android');
  if(!['verified','current'].includes(profile))
    throw new Error('Profile must be verified or current');
  const doc=JSON.parse(fs.readFileSync(configFile,'utf8'));
  if(doc.schemaVersion!==1||!doc.profiles||typeof doc.profiles!=='object')
    throw new Error('Invalid mobile device profile schema');
  const candidate=doc.profiles[profile]?.[platform];
  if(!candidate)
    throw new Error('No verified '+platform+' device in '+profile+
      ' profile; select an available simulator/emulator from Sauce Platform Configurator first');
  if(typeof candidate.deviceName!=='string'||!candidate.deviceName.trim()||
    typeof candidate.platformVersion!=='string'||
    (!/^\d+(?:\.\d+){0,2}$/.test(candidate.platformVersion)&&!(profile==='current'&&candidate.platformVersion==='current_major'))||
    (!(profile==='current'&&candidate.appiumVersion===undefined)&&
    (typeof candidate.appiumVersion!=='string'||!/^\d+(?:\.\d+){0,2}$/.test(candidate.appiumVersion))))
      throw new Error('Invalid '+platform+' device entry in '+profile+' profile');
  return {platform,profile,
    deviceName:candidate.deviceName,
    platformVersion:candidate.platformVersion,
    appiumVersion:candidate.appiumVersion,
    armRequired:candidate.armRequired===true};
}
module.exports={getProfile,DEFAULT_CONFIG};
