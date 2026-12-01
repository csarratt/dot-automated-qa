'use strict';
function assertViewport(actual,requested){
  if(!actual || !Number.isInteger(actual.width) || !Number.isInteger(actual.height))
    throw new Error('VIEWPORT_UNSUPPORTED: missing actual CSS viewport');
  if(actual.width!==requested.width||actual.height!==requested.height)
    throw new Error('VIEWPORT_UNSUPPORTED: expected '+requested.width+'x'+requested.height+
      ', measured '+actual.width+'x'+actual.height);
  return {status:'PASS',width:actual.width,height:actual.height};
}
function parseViewport(input){
  const matched=/^(\d{3,4})x(\d{3,4})$/.exec(input||'');
  if(!matched)throw new Error('Expected viewport formatted as 390x844');
  const width=Number(matched[1]),height=Number(matched[2]);
  if(width<320||width>1920||height<480||height>1080)
    throw new Error('Viewport outside current QA limits');
  return {width,height};
}
module.exports={assertViewport,parseViewport};
