/** Mount a same-origin, versioned report. The caller owns navigation and data updates. */
export async function mountMap(container,{url,onSelection=()=>{},onReady=()=>{},onError=()=>{}}={}){
  const address=new URL(url,document.baseURI);
  if(!/^https?:$/.test(address.protocol)||address.origin!==location.origin)throw Error('Serve the map and host from the same HTTP(S) origin');
  const response=await fetch(address,{cache:'no-store'});if(!response.ok)throw Error('Map descriptor HTTP '+response.status);
  const data=await response.json();if(data.schema!=='map-edit-assist.web/1'||!Array.isArray(data.parcels)||!data.sceneHash)throw Error('Unsupported map descriptor');
  const report=new URL(data.preview,response.url);
  if(report.origin!==location.origin)throw Error('Report must share the host origin');
  const frame=document.createElement('iframe');frame.title=data.title;frame.style.cssText='width:100%;min-height:65vh;border:0';
  const ids=new Set(data.parcels.map(p=>p.id)),modules=new Set(data.modules);
  const identity={mapId:data.mapId,revision:data.revision,sceneHash:data.sceneHash};
  let ready=false,disposed=false,parcel='',observed,module='city';
  function send(){if(ready&&!disposed)frame.contentWindow.postMessage({kind:'qianyu-map-command',...identity,module,parcel},report.origin);}
  function receive(e){
    const v=e.data;if(disposed||e.origin!==report.origin||e.source!==frame.contentWindow||v?.kind!=='qianyu-map-selection')return;
    if(Object.entries(identity).some(([k,val])=>v[k]!==val)){ready=false;if(v.ready)onError(Error('Report version does not match map.json'));return;}
    if(v.ready){ready=true;send();onReady(data);return;}
    if(modules.has(v.module))module=v.module;
    if(typeof v.parcel==='string'&&(v.parcel===''||ids.has(v.parcel))&&v.parcel!==observed){observed=parcel=v.parcel;onSelection(parcel,data);}
  }
  window.addEventListener('message',receive);frame.src=report.href;container.replaceChildren(frame);
  return {data,frame,select(id){if(!ids.has(id))throw Error('Unknown parcel '+id);parcel=id;send();},
    show(key){if(!modules.has(key))throw Error('Unknown module '+key);module=key;send();},
    destroy(){disposed=true;window.removeEventListener('message',receive);frame.remove();}};
}
