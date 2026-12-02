const payload=JSON.parse(document.getElementById('payload').textContent),scene=payload.scene;
const el=id=>document.getElementById(id), dataUri=(type,data)=>'data:'+type+';base64,'+data;
const defaultCam={azimuth:45,elevation:32,...scene.camera},initial={camera:defaultCam,mode:'orbit',zoneMode:'function',zoom:1,pan:[0,0]};
let view={...initial,...payload.view,camera:{...defaultCam,...payload.view?.camera}},kind=payload.kind??'',hidden=new Set(),query='',zoneFilter='',report,matched=[],visible=[],drag,filters={};
const dims={category:'建筑类别',space:'空间构成',design:'主设计取向',designDetail:'主取向细分',secondary:'辅助设计取向',secondaryDetail:'辅助取向细分',influence:'影响元素',priority:'优先级',publicUse:'公共用途',landscape:'景观',verification:'核验'};
function tags(p,k){
  const c=p.classification;
  const values=k==='secondary'?(c.secondary??[]).map(v=>v.value):k==='secondaryDetail'?(c.secondary??[]).map(v=>v.detail):
    k==='influence'?(c.influences??[]).map(v=>v.value):k==='verification'?[p.gaps?.length?'待补':'已编制']:[c[k]??p[k]];
  return values.filter(v=>v!=null).map(String);
}
for(const [k,label] of Object.entries(dims)){
  const values=[...new Set(scene.parcels.flatMap(p=>tags(p,k)))].sort();if(!values.length)continue;
  const l=document.createElement('label');l.textContent=label;const s=document.createElement('select');s.multiple=true;s.size=Math.min(4,values.length);s.dataset.axis=k;
  for(const v of values)s.add(new Option(v,v));s.onchange=()=>{filters[k]=[...s.selectedOptions].map(o=>o.value);refresh();};l.append(s);el('axes').append(l);
}
function download(filename,data,type='application/json'){const a=document.createElement('a'),url=URL.createObjectURL(new Blob([data],{type}));a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function state(){return {mapId:scene.mapId,revision:scene.revision,view:{...view,visible:visible.map(p=>p.id)},kind,query,filters,hidden:[...hidden],zoneFilter};}
function select(id){view.selected=id;refresh();}
function section(){
  const ps=visible.filter(p=>p.rect);if(!ps.length){el('profile').textContent='无可见地块';return;}
  const k=el('axis').value==='EW'?0:1,t=1-k, lo=[0,1].map(n=>Math.min(...ps.map(p=>p.rect[n]))),hi=[0,1].map(n=>Math.max(...ps.map(p=>p.rect[n]+p.rect[n+2])));
  const at=lo[t]+(hi[t]-lo[t])*Number(el('cut').value)/100;
  const poly=[];for(const p of ps)for(const m of p.members)for(const f of faces(m.rings)){for(let j=1;j+1<f.length;j++){const tri=[f[0],f[j],f[j+1]],cuts=[];
    for(let i=0;i<3;i++){const a=tri[i],b=tri[(i+1)%3];if((a[t]<=at&&b[t]>at)||(b[t]<=at&&a[t]>at)){const u=(at-a[t])/(b[t]-a[t]);cuts.push([a[k]+(b[k]-a[k])*u,a[2]+(b[2]-a[2])*u]);}}
    if(cuts.length===2)poly.push(cuts);}}
  const peak=Math.max(1,...scene.parcels.flatMap(p=>p.members.flatMap(m=>m.rings.flat().map(v=>v[2]))));
  el('profile').innerHTML='<svg viewBox="0 0 900 76" class="section-chart">'+poly.map(s=>'<line stroke="#47796a" x1="'+((s[0][0]-lo[k])*890/(hi[k]-lo[k]))+'" x2="'+((s[1][0]-lo[k])*890/(hi[k]-lo[k]))+'" y1="'+(70-s[0][1]*65/peak)+'" y2="'+(70-s[1][1]*65/peak)+'"/>').join('')+'</svg><small>'+el('axis').value+' · '+at.toFixed(2)+' '+esc(scene.units.horizontal)+' · 纵轴 0–'+peak+' '+esc(scene.units.vertical)+'</small>';
}
function informationFor(p){return [...(p.skillNotes??[]),...(payload.previewNotes??[]).filter(n=>n.parcelId===p.id)];}
function noteText(n){return n.label+' · '+(typeof n.value==='object'?JSON.stringify(n.value):n.value)+(n.unit?' '+n.unit:'')+' — '+n.reason+'（'+n.source+'，'+n.skillId+' '+n.version+'）';}
function classificationDetail(p){
  const c=p.classification;
  const line=(label,value)=>'<div><strong>'+esc(label)+'</strong> '+esc(value)+'</div>';
  const relations=rows=>rows.map(v=>[v.value,v.detail].filter(Boolean).join(' › ')+'（'+v.part+'）').join('、');
  return line('建筑类别',c.category)+line('空间构成',c.space)+line('主设计取向',[c.design,c.designDetail].filter(Boolean).join(' › '))+
    (c.secondary?.length?line('辅助设计取向',relations(c.secondary)):'')+(c.influences?.length?line('影响元素',relations(c.influences)):'')+informationFor(p).map(n=>line('Skill 补充',noteText(n))).join('');
}
if(payload.board)mountClassification(payload.board,el('classReview'));
if(scene.description){el('schematicNote').hidden=false;el('schematicNote').textContent=scene.description;}
let lastReportKey='';
function refresh(){
  matched=scene.parcels.filter(p=>[p.id,p.no,p.name,...p.members.map(m=>m.name)].join(' ').toLowerCase().includes(query.toLowerCase())&&Object.entries(filters).every(([k,values])=>!values?.length||tags(p,k).some(v=>values.includes(v))));
  if(zoneFilter)matched=matched.filter(p=>zones([p],view.zoneMode).rows.some(r=>r.label===zoneFilter));
  visible=matched.filter(p=>!hidden.has(p.id));view.visible=visible.map(p=>p.id);
  if(!visible.some(p=>p.id===view.selected))view.selected=visible[0]?.id;
  const reportKey=JSON.stringify([kind,view.visible,kind==='functionalZones'&&view.zoneMode,kind==='streetConnectivity'&&view.selected,kind==='occlusion'&&[view.camera,view.roads,view.buildings]]);
  if(reportKey!==lastReportKey){report=kind?analyze(kind,scene,view):null;lastReportKey=reportKey;}
  el('map').innerHTML=drawing(scene,view,report);
  el('plan').setAttribute('aria-pressed',view.mode==='plan');el('orbit').setAttribute('aria-pressed',view.mode!=='plan');
  el('az').value=view.camera.azimuth;el('el').value=view.camera.elevation;el('theme').value=kind;el('zone').value=view.zoneMode;
  for(const k of ['roads','buildings'])el(k).checked=view[k]!==false;el('labels').checked=!!view.labels;el('nearby').checked=!!view.nearby;
  el('count').textContent=visible.length+' / '+scene.parcels.length+' 地块可见';
  el('list').innerHTML=matched.map(p=>'<div class="row"><input type="checkbox" data-toggle="'+esc(p.id)+'" aria-label="显隐 '+esc(p.name)+'" '+(!hidden.has(p.id)?'checked':'')+'><button data-select="'+esc(p.id)+'" aria-current="'+(p.id===view.selected)+'">'+esc([p.no,p.name].filter(Boolean).join(' · '))+'</button></div>').join('');
  const p=visible.find(p=>p.id===view.selected),rows=report?.rows.filter(r=>r.from===p?.id||r.to===p?.id||r.frontParcel===p?.id||r.backParcel===p?.id||r.parcels?.includes(p?.id)||(kind==='roofElevation'&&[r.from,r.to].some(i=>report.peaks[i]?.parcelId===p?.id)))??[];
  el('detail').innerHTML=p?'<h2>'+esc(p.name)+'</h2><div>'+classificationDetail(p)+'</div><p>'+esc(p.use??'')+'</p><details open><summary>制作单 · '+p.members.length+' 构件</summary><pre>'+esc(JSON.stringify({...p,members:p.members.map(({rings,...m})=>m)},null,2))+'</pre></details>'+(report?'<details open><summary>本图关系</summary><pre>'+esc(JSON.stringify({gate:report.gates?.find(g=>g.parcelId===p.id),isolated:report.isolated?.includes(p.id),nearby:report.nearby,roof:report.peaks?.filter(r=>r.parcelId===p.id),rows,roads:report.roads?.filter(r=>r.frontParcel===p.id)},null,2))+'</pre></details>':''):'没有匹配地块';
  if(el('cut').closest('details').open)section();
  document.dispatchEvent(new CustomEvent('map-view-updated',{detail:view.selected}));
}
el('title').textContent=scene.title??scene.mapId;el('units').textContent='XY '+scene.units.horizontal+' / Z '+scene.units.vertical;
el('model').href=dataUri('model/gltf-binary',payload.model);if(view.visible){const active=new Set(view.visible);hidden=new Set(scene.parcels.filter(p=>!active.has(p.id)).map(p=>p.id));}
el('list').onclick=e=>{const b=e.target;if(b.dataset.select)select(b.dataset.select);if(b.dataset.toggle){b.checked?hidden.delete(b.dataset.toggle):hidden.add(b.dataset.toggle);refresh();}};
for(const mode of ['plan','orbit'])el(mode).onclick=()=>{view.mode=mode;refresh();};
el('search').oninput=e=>{query=e.target.value;refresh();};el('theme').onchange=e=>{kind=e.target.value;zoneFilter='';refresh();};
el('zone').onchange=e=>{view.zoneMode=e.target.value;zoneFilter='';refresh();};el('allZones').onclick=()=>{zoneFilter='';refresh();};
for(const id of ['labels','roads','buildings','nearby'])el(id).onchange=e=>{view[id]=e.target.checked;refresh();};
for(const [id,k] of [['az','azimuth'],['el','elevation']])el(id).oninput=e=>{view.camera={...view.camera,[k]:+e.target.value};refresh();};
el('axis').onchange=el('cut').oninput=section;el('cut').closest('details').ontoggle=e=>{if(e.target.open)section();};
for(const [id,ratio] of [['minus',.83],['plus',1.2]])el(id).onclick=()=>{view.zoom=Math.max(.15,Math.min(8,view.zoom*ratio));refresh();};
el('reset').onclick=()=>{Object.assign(view,{camera:{...defaultCam},pan:[0,0],zoom:1});refresh();};
el('hideAll').onclick=()=>{matched.forEach(p=>hidden.add(p.id));refresh();};el('showAll').onclick=()=>{matched.forEach(p=>hidden.delete(p.id));refresh();};
el('clear').onclick=()=>{filters={};hidden.clear();zoneFilter='';query=el('search').value='';for(const o of el('axes').querySelectorAll('option'))o.selected=false;refresh();};
const map=el('map');map.onpointerdown=e=>{drag={x:e.clientX,y:e.clientY,target:e.target.closest('[data-id]')?.dataset.id,legend:e.target.closest('[data-legend]')?.dataset.legend};map.setPointerCapture(e.pointerId);};
map.onpointerup=e=>{if(!drag)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
  if(Math.hypot(dx,dy)<4){if(kind==='functionalZones'&&drag.legend)zoneFilter=drag.legend;else if(drag.target)view.selected=drag.target;}
  else if(view.mode==='plan'||e.shiftKey)view.pan=[view.pan[0]+dx*1040/map.clientWidth,view.pan[1]+dy*1040/map.clientWidth];
  else view.camera={azimuth:((view.camera.azimuth+dx*.5+540)%360)-180,elevation:Math.max(5,Math.min(85,view.camera.elevation-dy*.35))};
  drag=null;refresh();};
map.onwheel=e=>{e.preventDefault();view.zoom=Math.max(.15,Math.min(8,view.zoom*(e.deltaY<0?1.1:.91)));refresh();};
map.onkeydown=e=>{if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;e.preventDefault();view.camera={azimuth:((view.camera.azimuth+(e.key==='ArrowLeft'?-5:e.key==='ArrowRight'?5:0)+540)%360)-180,elevation:Math.max(5,Math.min(85,view.camera.elevation+(e.key==='ArrowUp'?5:e.key==='ArrowDown'?-5:0)))};refresh();};
el('tasks').onclick=()=>download('inventory.json',JSON.stringify(payload.inventory??scene.parcels,null,2));
el('sources').onclick=()=>download('sources.json',JSON.stringify(scene.parcels.map(p=>({id:p.id,classification:p.classificationEvidence,facts:p.facts})),null,2));
el('saveView').onclick=()=>download('view.json',JSON.stringify(state(),null,2));
el('loadView').onchange=async e=>{try{const saved=JSON.parse(await e.target.files[0].text());if(saved.mapId!==scene.mapId||saved.revision!==scene.revision)throw Error('地图版本不匹配');
    view={...initial,...saved.view};kind=saved.kind;query=el('search').value=saved.query??'';filters=saved.filters??{};hidden=new Set(saved.hidden??[]);zoneFilter=saved.zoneFilter??'';
    for(const s of el('axes').querySelectorAll('select'))for(const o of s.options)o.selected=filters[s.dataset.axis]?.includes(o.value)??false;refresh();
  }catch(err){alert(err.message);}};
el('relations').onclick=()=>download('relations.json',JSON.stringify({state:state(),report},null,2));
el('png').onclick=()=>{const svg=map.querySelector('svg'),im=new Image();im.onload=()=>{const c=document.createElement('canvas');c.width=im.width;c.height=im.height;c.getContext('2d').drawImage(im,0,0);c.toBlob(b=>download((kind||'map')+'.png',b,'image/png'));URL.revokeObjectURL(im.src);};im.src=URL.createObjectURL(new Blob([svg.outerHTML],{type:'image/svg+xml'}));};
refresh();
