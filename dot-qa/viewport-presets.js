'use strict';

// Intentionally use desktop Sauce browser capabilities. A narrow CSS
// viewport here is NOT a real device or mobile browser validation.
// Mobile widths run on virtual iOS/Android browsers, not desktop resizing.
const PRESETS=Object.freeze({
  quick:Object.freeze(['1366x768','768x1024']),
  standard:Object.freeze(['1366x768','1024x768','768x1024']),
  expanded:Object.freeze(['1920x1080','1440x900','1366x768','1280x720','1024x768','768x1024'])
});
function resolveViewports({preset='quick',viewports}={}) {
  if(!Object.hasOwn(PRESETS,preset))
    throw new Error('Unknown QA preset. Use quick, standard or expanded');
  const list=viewports===undefined ? [...PRESETS[preset]] :
    String(viewports).split(',').map(v=>v.trim());
  if(!list.length||list.length>8||new Set(list).size!==list.length)
    throw new Error('Provide 1 to 8 unique viewport sizes');
  for(const value of list){
    if(!/^\d{3,4}x\d{3,4}$/.test(value))
      throw new Error('Invalid viewport: '+value);
    const [w,h]=value.split('x').map(Number);
    if(w<320||w>1920||h<480||h>1080)
      throw new Error('Unsupported viewport: '+value);
  }
  return list;
}
function sessionCount(viewports,browserCount=4){
  return viewports.length * browserCount * 2;
}
module.exports={PRESETS,resolveViewports,sessionCount};
