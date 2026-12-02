'use strict';
const {requireSupportedUsaaUrl}=require('./url');
const platforms={
  ios:{platformName:'iOS',browserName:'Safari',automationName:'XCUITest'},
  android:{platformName:'Android',browserName:'Chrome',automationName:'UiAutomator2'}
};
function buildMobileCapabilities({platform,deviceName,platformVersion,appiumVersion,armRequired=false,url,sauceOptions={}}) {
  const p=platforms[platform];
  if(!p)throw new Error('Mobile platform must be ios or android');
  if(typeof deviceName!=='string'||!deviceName.trim()||deviceName.length>120)
    throw new Error('Use an exact virtual device name from Sauce Labs Platform Configurator');
  if(typeof platformVersion!=='string'||(!/^[0-9]+(?:\.[0-9]+){0,2}$/.test(platformVersion)&&platformVersion!=='current_major'))
    throw new Error('Use a specific mobile OS version from Sauce Labs Platform Configurator');
  if(!(platformVersion==='current_major'&&!appiumVersion)&&(typeof appiumVersion!=='string'||!/^\d+(?:\.\d+){0,2}$/.test(appiumVersion)))
    throw new Error('Appium version must come from the selected mobile device profile');
  const target=requireSupportedUsaaUrl(url);
  const options={...sauceOptions,recordVideo:true,
    name:'DOT mobile responsive pilot: '+platform};
  delete options.appiumVersion;
  if(appiumVersion) options.appiumVersion=appiumVersion;
  options.deviceOrientation='PORTRAIT';
  if(platform==='ios' && armRequired) options.armRequired=true;
  delete options.tunnelName;
  delete options.tunnelOwner;
  if(target.hostname==='rwww.usaa.com'){
    options.tunnelName='usaa-stage-tunnel';
    options.tunnelOwner='usaa_admin';
  }
  return {
    browserName:p.browserName,platformName:p.platformName,
    'appium:automationName':p.automationName,
    'appium:deviceName':deviceName.trim(),
    'appium:platformVersion':platformVersion,
    'sauce:options':options
  };
}
module.exports={buildMobileCapabilities};
