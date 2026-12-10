import {footprint} from './geometry.js';
import {assess,hints,classificationVocabulary} from './classification.js';
import {normalizeDesignClaim,normalizeParcelClassification} from './classification-orientation.js';
import {candidateState,skillRegistry} from './platform-skills.js';
import {validateDesignPacks} from './design-presets.js';
export const VERSION='1.7.0';
export const stages=['classify','research','inventory','massing','preview','analyze'];
export const modes=['manual','ai_managed','rules'];
export function need(ok,message){if(!ok)throw Error(message);}
const number=n=>typeof n==='number'&&Number.isFinite(n);
const isText=x=>typeof x==='string'&&x.trim().length>0;
export function validate(input) {
  for(const key of ['mapId','revision','profileVersion'])need(isText(input[key]),'Missing '+key);
  const u=input.units; need(u&&[u.horizontal,u.vertical].every(x=>['m','U'].includes(x)),'Declare horizontal and vertical units (m or U)');
  if(u.horizontal!==u.vertical||u.verticalToHorizontal!=null)need(number(u.verticalToHorizontal)&&u.verticalToHorizontal>0,'Mixed axes require verticalToHorizontal');
  if(u.heightCurve)need(u.heightCurve.length>=2&&u.heightCurve.every((p,i)=>p.length===2&&p.every(number)&&(!i||(p[0]>u.heightCurve[i-1][0]&&p[1]>=u.heightCurve[i-1][1]))),'Invalid measured-to-game height curve');
  need(Array.isArray(input.parcels)&&input.parcels.length,'Expected parcel inventory');
  skillRegistry(input.informationSkills);
  validateDesignPacks(input.designPresets,input.mapMeta,input.parcels);
  for(const p of input.parcels)if(p.selection!==undefined)need(candidateState(p)==='selected'&&p.selection.placement==='placed'&&p.rect&&p.placement!=='schematic-grid','Candidate not selected and placed: '+p.id);
  const ids=new Set();
  for(const [rows,road] of [[input.parcels,false],[input.roads??[],true],[input.sites??[],true]])for(const p of rows){
    need(isText(p.id)&&!ids.has(p.id),'Missing or duplicate object ID: '+p.id);ids.add(p.id);
    if(road||p.rect)need(p.rect?.length===4&&p.rect.every(number)&&p.rect[2]>0&&p.rect[3]>0,'Invalid rect: '+p.id);
    if(!road)need(isText(p.name),'Missing name: '+p.id);
    for(const v of [p.entrance,p.entryHint].filter(Boolean)) need(v.length===2&&v.every(number),'Invalid entry coordinates: '+p.id);
    const memberIds=new Set();
    for(const m of p.members??[]){
      need(isText(m.id)&&!memberIds.has(m.id),'Duplicate/missing member ID in '+p.id);memberIds.add(m.id);
      if(m.rings)need(m.rings.length>0&&m.rings.every(r=>r.length>=2&&r.length===m.rings[0].length&&r.every(v=>v.length===3&&v.every(number))),'Malformed rings: '+p.id+'/'+m.id);
      if(m.rect)need(m.rect.length===4&&m.rect.every(number)&&Math.min(...m.rect.slice(2))>0,'Invalid member rect');
      for(const n of [m.height,m.heightM,m.base].filter(x=>x!=null))need(number(n),'Invalid member height');
    }
  }
  for(const mode of [input.review?.default,...Object.values(input.review?.stageOverrides??{})].filter(Boolean))need(modes.includes(mode),'Unsupported review mode');
  for(const [k,v] of Object.entries(input.camera??{}))if(['azimuth','elevation'].includes(k))need(number(v),'Invalid camera '+k);
  return input;
}
export function classify(p,profile={},finding){
  const advice=finding??assess({id:p.id,name:p.name,subject:p.realWorldSubject??p.name,study:p.classificationStudy,hints:hints(p,profile),vocabulary:classificationVocabulary(profile.vocabulary)});
  const {subject,axes,sources,searches,researcher}=advice;
  const reviewedAxes=axes?.design?{...axes,design:normalizeDesignClaim(axes.design)}:axes;
  return {id:p.id,name:p.name,no:p.no,raw:p.raw??p.classification??{},classification:normalizeParcelClassification(advice.classification),
    classificationEvidence:{subject,axes:reviewedAxes,sources,searches,researcher},hints:normalizeParcelClassification(advice.hints),
    planningAction:p.planningAction??profile.byUse?.[p.use]?.planningAction??profile.defaults?.planningAction??'building',gaps:advice.gaps};
}
export function research(p,classified,extra=[]) {
  const needs=[...new Set([...(p.needs??[]),...(classified.planningAction==='resolve_use'?['use']:[])])], facts=[];
  for(const f of [...(p.facts??[]),...extra.filter(f=>needs.includes(f.field))]){
    need(isText(f.field)&&['confirmed','design','inferred','unknown'].includes(f.status),'Invalid fact status/field in '+p.id);
    const fact={...f};
    if(f.status==='confirmed'&&!(f.source||f.url))fact.status='unknown';
    if(!facts.some(other=>JSON.stringify(fact)===JSON.stringify(other)))facts.push(fact);
  }
  const conflicts=[],groups=new Map();
  for(const f of facts.filter(f=>f.status==='confirmed')){
    const k=JSON.stringify([f.field,f.part??'']);if(!groups.has(k))groups.set(k,new Set());
    groups.get(k).add(JSON.stringify([f.value,f.unit??'']));
  }
  for(const [k,v] of groups)if(v.size>1)conflicts.push({field:JSON.parse(k)[0],part:JSON.parse(k)[1],alternatives:[...v].map(x=>JSON.parse(x))});
  const gaps=needs.filter(field=>!facts.some(f=>f.field===field&&['confirmed','design'].includes(f.status)));
  return {id:p.id,needs,facts,gaps,conflicts,requiresHuman:[...(p.requiresHuman??[]),...(p.objectIsomorphismRequested?['human prototype selection']:[])]};
}
export function inventory(p,c,r){
  const members=(p.members??[]).map(m=>{
    const item={...m,name:m.name??m.id,role:m.role??'building',quantity:m.quantity??1,group:m.group??m.id};
    const candidates=r.facts.filter(f=>f.field==='height'&&['confirmed','design'].includes(f.status)&&f.unit==='m'&&typeof f.value==='number'&&(f.part===m.id||(!f.part&&p.members.length===1)));
    if(item.heightM==null&&new Set(candidates.map(f=>f.value)).size===1){item.heightM=candidates[0].value;item.dimensionSource=candidates[0];}
    return item;
  });
  return {id:p.id,no:p.no,name:p.name,rect:p.rect,color:p.color,classification:normalizeParcelClassification(c.classification),classificationEvidence:c.classificationEvidence,
    designTags:p.designTags,raw:c.raw,selection:p.selection,placement:p.placement,geometrySource:p.geometrySource,sourceParcelId:p.sourceParcelId,templateId:p.templateId,boundaryRing:p.boundaryRing,productionTasks:p.productionTasks,
    planningAction:c.planningAction,use:p.use,zone:p.zone,priority:p.priority,landscape:p.landscape,publicUse:p.publicUse,
    entrance:p.entrance,entranceStatus:p.entranceStatus,entranceSource:p.entranceSource,entryHint:p.entryHint,host:p.host,neighbors:p.neighbors??[],productionMembers:p.productionMembers,arrangement:p.arrangement,acceptance:p.acceptance,members,facts:r.facts,
    gaps:[...new Set([...c.gaps,...r.gaps,...(p.rect?[]:['rect'])])],checks:p.checks??['Verify boundary, entrance, member roles and dimensions']};
}
function fromMetres(height,units){
  if(height==null)return;
  if(units.vertical==='m')return height;
  const curve=units.heightCurve;if(!curve||height<curve[0][0]||height>curve.at(-1)[0])return;
  for(let i=1;i<curve.length;i++){const [x,y]=curve[i-1],[xx,yy]=curve[i];if(height<=xx)return y+(height-x)*(yy-y)/(xx-x);}
}
export function mass(p,units){
  const gaps=[], members=[];
  if(!p.rect)return {...p,members,gaps:['rect']};
  for(const m of p.members){
    if(m.role==='embedded'||(p.planningAction==='reserve'&&m.role==='building'))continue;
    let rings=m.rings;
    if(!rings){
      const h=m.height??fromMetres(m.heightM,units),base=m.base??0,r=m.rect;
      if(!r||h==null){gaps.push(m.id+': footprint or height');continue;}
      const outline=m.primitive==='cylinder'?Array.from({length:24},(_,i)=>[r[0]+r[2]*(1+Math.cos(i*Math.PI/12))/2,r[1]+r[3]*(1+Math.sin(i*Math.PI/12))/2,base]):footprint(r,base);
      rings=[outline,outline.map(([x,y])=>[x,y,base+h])];
    }
    members.push({...m,rings});
  }
  if(p.planningAction==='building'&&!p.host&&!members.some(m=>m.role==='building'))gaps.push('building geometry');
  return {...p,members,gaps};
}

