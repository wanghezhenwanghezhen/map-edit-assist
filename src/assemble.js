import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {validate,need} from './model.js';
import {sha,stable} from './files.js';
import {intakePlan} from './intake-plan.js';
import {candidateState,candidateSchema,skillRegistry} from './platform-skills.js';

const numeric=Number.isFinite;
function read(file){
  const bytes=fs.readFileSync(file);
  return {value:JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/,'')),digest:sha(bytes)};
}
function index(rows,label){
  need(Array.isArray(rows),label+' must be an array');
  const result=new Map();
  for(const row of rows){
    need(typeof row?.id==='string'&&row.id.trim()&&!result.has(row.id),'Missing or duplicate '+label+' ID: '+row?.id);
    result.set(row.id,row);
  }
  return result;
}
function sameRect(a,b,id){
  if(a&&b)need(a.length===b.length&&a.every((v,i)=>Math.abs(v-b[i])<1e-7),'Conflicting bounds for '+id);
  return a??b;
}
function bounds(points){
  if(!points.length)return;
  const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
  const x=Math.min(...xs),y=Math.min(...ys),w=Math.max(...xs)-x,h=Math.max(...ys)-y;
  if(w>0&&h>0)return [x,y,w,h];
}
function rectOf(b){return b.rect??[b.x,b.y,b.w,b.h];}
function layoutPlan(input){
  if(!input)return {lots:[],roads:[],sites:[]};
  const doc=input.document??input;
  if(doc.schema==='qianyu.map-flat-edit/2'){
    const bindings=new Map([...(doc.parcels??[]),...(doc.bound_parcels??[])].map(v=>[v.owner,v]));
    function world(point){
      const [a,b]=doc.grid?.projection??[];
      need(a&&b&&point?.length>=2,'Missing flat-edit projection/point');
      const det=a[0]*b[1]-a[1]*b[0];need(numeric(det)&&det!==0,'Invalid flat-edit projection');
      const u=point[0]-a[3],v=point[1]-b[3];return [(u*b[1]-v*a[1])/det,(v*a[0]-u*b[0])/det];
    }
    const lots=doc.items.filter(i=>!i._deleted).map(i=>{
      const b=bindings.get(i.id);let rect=b?.boundary&&rectOf(b.boundary);
      const ring=i.polygon?.map(world);rect??=bounds(ring??[]);
      if(!rect){const [x,y]=world(i.point),[w,h]=i.details?.['尺寸']??[1,1];rect=[x-w/2,y-h/2,w,h];}
      return {id:i.id,sourceParcel:b?.sourceParcel,name:i.name,rect,boundaryRing:ring};
    });
    const roads=(doc.roads??[]).map(cell=>{
      const [x,y]=typeof cell==='string'?cell.split(',').map(Number):cell;
      need(Number.isInteger(x)&&Number.isInteger(y),'Invalid road grid cell');
      return {id:'road/'+x+'/'+y,rect:[x,y,1,1]};
    });
    const deleted=new Set(doc.items.filter(i=>i._deleted).map(i=>i.id));
    return {lots,roads,sites:[],sourceHash:doc.source_sha256,flat:true,deleted};
  }
  const lots=[],roads=[...(doc.roads??[])],sites=[...(doc.sites??[])];
  for(const b of doc.blocks??doc.parcels??[]){
    const row={...b,rect:rectOf(b)};
    if(b.type==='road')(b.roadSurface===false?sites:roads).push(row);else lots.push(row);
  }
  const catalogHash=Array.isArray(doc.parcels)&&/^[a-f0-9]{64}$/i.test(doc.revision??'')?doc.revision:undefined;
  return {lots,roads,sites,sourceHash:catalogHash,catalog:!!catalogHash};
}
function envelope(task){
  const [w,h,z]=task.envelopeU??[],[x,y]=task.centerXY??[];
  const valid=[w,h,x,y].every(numeric)&&w>0&&h>0;
  return {id:task.componentId,name:task.name,group:task.group??task.componentId,role:task.role??'building',
    primitive:task.primitive==='cylinder'?'cylinder':'box',rect:valid?[x-w/2,y-h/2,w,h]:undefined,
    base:task.baselineU,height:numeric(task.topU)&&numeric(task.baselineU)?task.topU-task.baselineU:z,heightM:task.physicalM??undefined};
}
function fromParts(obj,scene,kind){
  return (obj.parts??[]).map((part,i)=>{
    const role=part.role??({water:'water',bed:'terrain',bank:'terrain',hill:'terrain',blank:'ground',road:'site'}[part.m]??(kind==='parcel'?'building':'site'));
    return {id:part.id??obj.id+'/p'+i,name:part.n,group:part.group??part.id??obj.id+'/p'+i,role,
      rings:part.r,material:part.m,color:scene.palette?.[part.m],sourcePartIndex:i};
  });
}
function shifted(row,from,to){
  const sx=to[2]/from[2],sy=to[3]/from[3],xy=([x,y,...z])=>[to[0]+(x-from[0])*sx,to[1]+(y-from[1])*sy,...z];
  const rect=r=>[...xy([r[0],r[1]]),r[2]*sx,r[3]*sy];
  return {...row,rect:to,entrance:row.entrance&&xy(row.entrance),entryHint:row.entryHint&&xy(row.entryHint),
    members:row.members.map(m=>({...m,rect:m.rect&&rect(m.rect),rings:m.rings?.map(r=>r.map(xy))}))};
}
function copyUnit(p,lot,obj,scene,flat=false){
  const original=sameRect(p.rect,obj?.rect,p.id);
  const rect=flat?(lot?.rect??original):sameRect(original,lot?.rect,p.id);
  const tasks=p.massingTasks??[];
  const members=obj?.parts?fromParts(obj,scene,'parcel'):p.members??tasks.map(envelope);
  let classification=p.classification;
  if(!classification&&p.class)classification={category:p.class,space:p.space,design:p.design,aux:p.designAux??[]};
  const facts=[...(p.facts??[])];
  for(const f of p.research??[])if(f.fact)facts.push({field:'research',value:f.fact,part:f.part,status:f.source?.url?'inferred':'unknown',source:f.source?.title,url:f.source?.url});
  const row={...p,id:lot?.id??p.id,sourceParcelId:p.id,name:p.name??lot?.name,rect,boundaryRing:lot?.boundaryRing??p.boundaryRing,
    classification,raw:p.raw??p.sourceClassification,planningAction:p.planningAction??'building',members,facts,productionTasks:tasks,
    geometrySource:obj?.parts?'scene.parts':p.members?'members':tasks.length?'task-envelopes':'inventory',
    placement:rect?'supplied':'unplaced'};
  return flat&&original&&rect&&original.some((v,i)=>v!==rect[i])?shifted(row,original,rect):row;
}
function placeMissing(rows,roads,sites,policy){
  const fixed=[...rows,...roads,...sites].flatMap(p=>p.rect?[p.rect]:[]);
  // Absolute geometry establishes a map location even without a separate parcel boundary.
  for(const p of rows.filter(p=>!p.rect)){
    const pts=p.members.flatMap(m=>m.rings?m.rings.flat():m.rect?[[m.rect[0],m.rect[1]],[m.rect[0]+m.rect[2],m.rect[1]+m.rect[3]]]:[]);
    const rect=bounds(pts);if(rect){p.rect=rect;p.placement='member-bounds';fixed.push(rect);}
  }
  const pending=rows.filter(p=>!p.rect).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
  if(policy==='grid'&&pending.length){
    const sizes=pending.map(p=>p.footprintSize??[10,10]);need(sizes.every(v=>v.length===2&&v.every(n=>numeric(n)&&n>0)),'Invalid schematic footprintSize');
    const dx=Math.max(...sizes.map(v=>v[0]))+2,dy=Math.max(...sizes.map(v=>v[1]))+2;
    const south=fixed.length?Math.max(...fixed.map(r=>r[1]+r[3]))+2:0,cols=Math.ceil(Math.sqrt(pending.length));
    pending.forEach((p,i)=>{p.rect=[i%cols*dx,south+Math.floor(i/cols)*dy,...sizes[i]];p.placement='schematic-grid';});
  }
  for(const p of rows)if(p.rect&&!p.members.length&&p.planningAction==='building'&&(numeric(p.height)||numeric(p.heightM))){
    p.members=[{id:p.id+'/body',name:p.name,role:'building',rect:p.rect,height:p.height,heightM:p.heightM}];
  }
}
function persist(file,bytes){
  const out=path.resolve(file);fs.mkdirSync(path.dirname(out),{recursive:true});
  const temp=out+'.'+crypto.randomUUID()+'.tmp';fs.writeFileSync(temp,bytes,{flag:'wx'});
  try{try{fs.copyFileSync(temp,out,fs.constants.COPYFILE_EXCL);}catch(e){if(e.code!=='EEXIST')throw e;need(fs.readFileSync(out,'utf8')===bytes,'Output exists with different contents; use a fresh revision/output');}}
  finally{fs.unlinkSync(temp);}
}
function inventoryRows(inv){
  if(inv.schema!=='qianyu.map-building-needs/1')return Array.isArray(inv)?inv:inv.rows??inv.parcels??inv.buildings;
  return inv.needs.flatMap(n=>{
    need(Array.isArray(n.instances)&&n.instances.length,'Needs template has no instances: '+n.templateId);
    return n.instances.map(i=>({id:i.id,templateId:n.templateId,name:n.name??i.id,rect:i.bounds&&rectOf(i.bounds),realWorldSubject:n.realWorldSubject,classificationStudy:n.classificationStudy}));
  });
}
function relocateProviders(row,file,out){
  if(!row.providers?.some(v=>v.file))return row;
  const providers=row.providers.map(v=>{
    if(!v.file)return v;
    const relative=path.relative(path.dirname(path.resolve(out)),path.resolve(path.dirname(file),v.file));
    need(!path.isAbsolute(relative),'Keep local evidence files and the assembled input on the same volume');
    return {...v,file:relative.split(path.sep).join('/')};
  });
  return {...row,providers};
}
export function assemble(opt){
  need(opt.project&&opt.inventory&&opt.out,'assemble requires project, inventory and out');
  const policy=opt.layout??'preserve';need(['grid','preserve'].includes(policy),'layout must be preserve or grid');
  const paths=Array.isArray(opt.inventory)?opt.inventory:[opt.inventory];need(paths.length,'Provide at least one inventory file');
  const project=read(opt.project).value,batches=paths.map(read),plan=opt.plan&&read(opt.plan),sceneFile=opt.scene&&read(opt.scene);
  const docs=batches.map(b=>b.value);
  const layout=layoutPlan(plan?.value),scene=sceneFile?.value?.scene??sceneFile?.value;
  if(layout.catalog&&scene?.objects){
    const motors=Array.isArray(scene.motorRoadIds)?new Set(scene.motorRoadIds):null;
    for(const obj of scene.objects.filter(o=>o.kind==='road')){
      need(motors||typeof obj.roadSurface==='boolean','Catalog scene needs motorRoadIds or explicit roadSurface for road objects; use the original grid plan otherwise');
      const target=(motors?motors.has(obj.id):obj.roadSurface)?layout.roads:layout.sites;
      if(!target.some(p=>p.id===obj.id))target.push({id:obj.id,name:obj.name,rect:obj.rect});
    }
  }
  const game=docs.some(d=>['qianyu.map-building-needs/1','qianyu.city-production/2'].includes(d.schema))||plan?.value?.format==='review-grid-map'||layout.flat;
  if(game)need(project.units?.horizontal==='U'&&project.units?.vertical==='U','Host game geometry requires U/U; physicalM remains metres');
  for(const doc of [...docs,plan?.value,sceneFile?.value].filter(Boolean))if(doc.mapId)need(doc.mapId===project.mapId,'Source mapId mismatch');
  for(const doc of docs)if(doc.units)for(const axis of ['horizontal','vertical'])need(doc.units[axis]===project.units?.[axis],'Inventory units mismatch on '+axis);
  const pins=new Set([...docs.map(d=>d.planSha256??d.source?.sha256),sceneFile?.value?.planSha256,layout.sourceHash??plan?.digest].filter(Boolean));
  need(pins.size<=1,'Source planSha256 mismatch; use one plan revision in each batch');
  const curves=[project.units?.heightCurve,...docs.map(d=>d.heightCurve??d.units?.heightCurve),scene?.profileCurveMtoU].filter(Boolean);
  need(new Set(curves.map(c=>JSON.stringify(c))).size<=1,'Conflicting metre-to-game height curves');
  const list=docs.flatMap((d,i)=>{const values=inventoryRows(d);need(Array.isArray(values),'Expected inventory rows');return values.map(v=>relocateProviders(v,paths[i],opt.out));});
  const candidateMode=docs.some(d=>d.schema===candidateSchema)||list.some(r=>r.selection!==undefined);
  for(const d of docs.filter(d=>d.schema===candidateSchema)){
    need(d.mapId===project.mapId&&typeof d.revision==='string'&&d.revision.trim(),'Candidate list must identify its map and source revision');
    d.rows.forEach(candidateState);
  }
  const registered=project.informationSkills??docs.flatMap(d=>d.informationSkills??[]);
  const definitions=new Map();
  for(const s of registered){need(!definitions.has(s.id)||stable(definitions.get(s.id))===stable(s),'Conflicting Skill manifests: '+s.id);definitions.set(s.id,s);}
  const registry=skillRegistry([...definitions.values()]);
  const rows=index(list,'inventory'),lots=index(layout.lots,'plan'),objects=index(scene?.objects??[],'scene');
  const aliases=new Map();
  for(const lot of lots.values())if(lot.sourceParcel&&lot.sourceParcel!==lot.id){
    aliases.set(lot.sourceParcel,aliases.has(lot.sourceParcel)?null:lot);
  }
  const used=new Set(),parcels=[],skippedDeleted=[],held=[];
  for(const p of rows.values()){
    if(layout.deleted?.has(p.id)){skippedDeleted.push(p.id);continue;}
    if(!lots.has(p.id)&&aliases.get(p.id)===null)throw Error('Ambiguous sourceParcel '+p.id+'; provide current instance IDs');
    const lot=lots.get(p.id)??aliases.get(p.id),id=lot?.id??p.id;
    need(!used.has(id),'Duplicate current parcel mapping: '+id);used.add(id);
    if(p.selection!==undefined){
      const status=candidateState(p);
      const rect=lot?.rect??p.rect;
      const hasBounds=Array.isArray(rect)&&rect.length===4&&rect.every(numeric)&&rect[2]>0&&rect[3]>0;
      if(status!=='selected'||p.selection.placement!=='placed'||!hasBounds||p.placement==='schematic-grid'){
        held.push({id:p.id,instanceId:id,name:p.name,status,placement:p.selection.placement??'unplaced',reason:p.selection.reason??''});continue;
      }
    }
    const object=objects.get(id)??objects.get(p.id);
    parcels.push(copyUnit(p,lot,object,scene,layout.flat));
  }
  const missing=[...lots.values()].filter(l=>!used.has(l.id));
  if(!candidateMode)for(const l of missing)parcels.push(copyUnit({id:l.id,name:l.name??l.id},l,objects.get(l.id),scene));
  const selection=candidateMode?{included:parcels.map(p=>p.id),held,planOnly:missing.map(l=>l.id),sourceRevisions:docs.filter(d=>d.schema===candidateSchema).map(d=>d.revision)}:undefined;
  if(candidateMode&&!parcels.length)return {state:'awaiting_selection',mapId:project.mapId,revision:project.revision,out:null,parcels:0,selection};
  function surfaces(items,kind){
    return items.map(i=>{const obj=objects.get(i.id);return {id:i.id,name:i.name,rect:sameRect(i.rect,obj?.rect,i.id),color:i.color??scene?.palette?.[obj?.kind],members:obj?.parts?fromParts(obj,scene,kind):i.members??[]};});
  }
  const roads=surfaces(plan?layout.roads:project.roads??docs.flatMap(d=>d.roads??[]),'road'),sites=surfaces(plan?layout.sites:project.sites??docs.flatMap(d=>d.sites??[]),'site');
  const mapped=new Set([...(layout.deleted??[]),...parcels.map(p=>p.id),...parcels.map(p=>p.sourceParcelId),...roads.map(p=>p.id),...sites.map(p=>p.id)]);
  if(candidateMode){for(const row of held)mapped.add(row.id);for(const id of lots.keys())mapped.add(id);}
  const orphan=[...objects.keys()].filter(id=>!mapped.has(id));need(!orphan.length,'Scene objects without a plan or inventory ID: '+orphan.slice(0,5).join(', '));
  placeMissing(parcels,roads,sites,policy);
  const schematic=parcels.filter(p=>p.placement==='schematic-grid').map(p=>p.id).sort();
  const designPresets=project.designPresets??docs.find(d=>d.designPresets)?.designPresets;
  if(designPresets)for(const d of docs)if(d.designPresets)need(stable(designPresets)===stable(d.designPresets),'Design preset versions differ between sources');
  const map=validate({...project,mapMeta:project.mapMeta??docs.find(d=>d.mapMeta)?.mapMeta,designPresets,...(registered.length||project.informationSkills?{informationSkills:registry}:{}),units:{...project.units,heightCurve:curves[0]},
    sourcePlanHash:layout.flat&&/^[a-f0-9]{64}$/i.test(plan?.value?.hash??'')?plan.value.hash:layout.catalog?layout.sourceHash:plan?.digest??[...pins][0],
    sourceDigests:{inventories:batches.map(b=>b.digest),plan:plan?.digest,scene:sceneFile?.digest,layoutBaseline:layout.sourceHash},
    description:[project.description,schematic.length?'自动排布的 '+schematic.length+' 个地块采用示意位置。':''].filter(Boolean).join(' '),
    parcels,roads,sites});
  const out=path.resolve(opt.out),draft=opt.draft&&path.resolve(opt.draft);
  need(![opt.project,...paths,opt.plan,opt.scene].filter(Boolean).some(p=>[out,draft].includes(path.resolve(p)))&&out!==draft,'Choose separate output files');
  const bytes=JSON.stringify(map,null,2)+'\n';persist(out,bytes);
  if(draft)persist(draft,intakePlan(map));
  return {mapId:map.mapId,revision:map.revision,out,draft,sha256:sha(bytes),sources:map.sourceDigests,selection,
    parcels:parcels.length,members:parcels.reduce((n,p)=>n+p.members.length,0),roads:roads.length,sites:sites.length,planOnly:missing.map(p=>p.id),
    inventoryOnly:plan?[...rows.keys()].filter(id=>!layout.deleted?.has(id)&&!lots.has(id)&&!aliases.has(id)):[],skippedDeleted,unplaced:parcels.filter(p=>!p.rect).map(p=>p.id),schematic};
}
