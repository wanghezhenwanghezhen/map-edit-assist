import fs from 'node:fs';
import {sha,stable} from './files.js';

const hooks=['selection','layout','classify','research','inventory','massing','preview','analyze'];
const reads=['selection','placement','classification','facts','members','skillNotes'];
const types=['text','number','boolean','json'];
const nonempty=v=>typeof v==='string'&&v.trim().length>0;
const named=v=>nonempty(v)&&/^[a-z][a-z0-9._-]*$/i.test(v);
const hash=v=>sha(stable(v));
function manifestHash({enabled,...spec}){return hash(spec);}
const unique=list=>new Set(list).size===list.length;
function check(ok,msg){if(!ok)throw Error(msg);}
export const candidateSchema='map-edit-assist.candidates/1';
export function candidateState(row){
  const d=row.selection;check(d&&['studying','shortlisted','selected','excluded'].includes(d.status),'Invalid selection for '+row.id);
  check(d.placement==null||['unplaced','trial','placed'].includes(d.placement),'Invalid placement decision for '+row.id);
  if(['selected','excluded'].includes(d.status))check(nonempty(d.reason)&&nonempty(d.decidedBy),'Name the selection decision maker and reason for '+row.id);
  return d.status;
}
export function skillRegistry(entries=[]){
  check(Array.isArray(entries)&&entries.every(s=>s&&typeof s==='object')&&unique(entries.map(s=>s.id)),'Duplicate or invalid information Skills');
  for(const s of entries){
    check(named(s.id)&&nonempty(s.version)&&nonempty(s.title)&&hooks.includes(s.stage),'Invalid Skill manifest');
    check(s.enabled==null||typeof s.enabled==='boolean','Invalid enabled flag');
    check(Array.isArray(s.reads)&&unique(s.reads)&&s.reads.every(r=>reads.includes(r)),'Invalid declared inputs for '+s.id);
    check(Array.isArray(s.fields)&&s.fields.length&&unique(s.fields.map(f=>f.key))&&s.fields.every(f=>named(f.key)&&nonempty(f.label)&&types.includes(f.type)),'Invalid declared outputs for '+s.id);
  }
  return entries;
}
function validValue(value,type){
  if(type==='text')return nonempty(value);
  if(type==='number')return Number.isFinite(value);
  if(type==='boolean')return typeof value==='boolean';
  if(value===null||typeof value!=='object')return false;
  try{return JSON.stringify(value)!=null;}catch{return false;}
}
export function notesThrough(row,registry,stage){
  if(!row.skillNotes?.length)return [];
  return row.skillNotes.filter(n=>{
    const s=registry.find(s=>s.id===n.skillId&&s.version===n.version&&s.enabled!==false&&s.stage===n.stage);
    const f=s?.fields.find(f=>f.key===n.key);
    return f&&manifestHash(s)===n.manifestHash&&hooks.indexOf(s.stage)<=hooks.indexOf(stage)&&validValue(n.value,f.type);
  });
}
function snapshotRows(snapshot){
  check(nonempty(snapshot?.mapId)&&nonempty(snapshot.revision),'Supply a versioned map or candidate snapshot');
  const candidates=snapshot.schema===candidateSchema,rows=candidates?snapshot.rows:snapshot.parcels;
  check(Array.isArray(rows)&&rows.every(r=>nonempty(r?.id)&&nonempty(r.name))&&unique(rows.map(r=>r.id)),'Missing or duplicate snapshot object IDs');
  if(candidates)rows.forEach(candidateState);
  return rows;
}
function context(snapshot,skillId,ids){
  const rows=snapshotRows(snapshot),registry=skillRegistry(snapshot.informationSkills);
  const skill=registry.find(s=>s.id===skillId&&s.enabled!==false);check(skill,'Unknown or disabled Skill: '+skillId);
  const wanted=ids??rows.map(p=>p.id);check(Array.isArray(wanted)&&wanted.length&&unique(wanted),'Select at least one unique object ID');
  const byId=new Map(rows.map(r=>[r.id,r]));
  const objects=wanted.map(id=>{
    const p=byId.get(id);check(p,'Object outside this snapshot: '+id);
    const fields={selection:p.selection,placement:{rect:p.rect,placement:p.placement,entrance:p.entrance},classification:p.classificationStudy??p.classification,
      members:p.members,facts:p.facts,skillNotes:notesThrough(p,registry,skill.stage)};
    return {id,name:p.name,...Object.fromEntries(skill.reads.filter(k=>fields[k]!==undefined).map(k=>[k,fields[k]]))};
  });
  const binding={schema:'map-edit-assist.skill-context/1',mapId:snapshot.mapId,revision:snapshot.revision,snapshotHash:hash(snapshot),skillId:skill.id,version:skill.version,stage:skill.stage,parcelIds:[...wanted].sort()};
  binding.manifestHash=manifestHash(skill);
  return {binding:{...binding,contextHash:hash(binding)},outputs:skill.fields,units:snapshot.units,objects};
}
function propose(snapshot,packet,nextRevision){
  check(packet?.schema==='map-edit-assist.skill-result/1'&&nonempty(packet.runId)&&nonempty(packet.actor),'Supply a versioned result, run ID and actor');
  const b=packet.binding;check(b&&nonempty(b.skillId),'Missing context binding');
  snapshotRows(snapshot);
  check(snapshot.skillReceipts===undefined||Array.isArray(snapshot.skillReceipts),'Invalid Skill receipt history');
  check(Object.keys(packet).every(k=>['schema','runId','actor','binding','records'].includes(k)),'Undeclared result property');
  const packetHash=hash(packet);
  const previous=snapshot.skillReceipts?.find(r=>r.skillId===b.skillId&&r.runId===packet.runId);
  if(previous){check(previous.packetHash===packetHash,'Run ID already used with different contents');return {state:'already-applied',receipt:previous};}
  const current=context(snapshot,b.skillId,b.parcelIds);
  check(stable(b)===stable(current.binding),'Stale or mismatched Skill context; request a fresh context');
  check(nonempty(nextRevision)&&nextRevision!==snapshot.revision,'Supply a distinct nextRevision for the proposed draft');
  check(Array.isArray(packet.records)&&packet.records.length,'Empty Skill result');
  const wanted=new Set(b.parcelIds),slots=new Set(),changes=new Map();
  for(const item of packet.records){
    check(item&&Object.keys(item).every(k=>['parcelId','key','value','source','reason'].includes(k)),'Undeclared observation property');
    const f=current.outputs.find(f=>f.key===item.key),slot=stable([item.parcelId,item.key]);
    check(wanted.has(item.parcelId)&&f&&validValue(item.value,f.type),'Undeclared object, field or value type');
    check(nonempty(item.reason)&&nonempty(item.source),'Each observation needs a reason and traceable source');
    check(!slots.has(slot),'Duplicate field for one object');slots.add(slot);
    const note={skillId:b.skillId,version:b.version,stage:b.stage,key:f.key,label:f.label,unit:f.unit,value:item.value,
      reason:item.reason,source:item.source,runId:packet.runId,actor:packet.actor,baseRevision:b.revision,contextHash:b.contextHash,manifestHash:b.manifestHash};
    const list=changes.get(item.parcelId)??[];list.push(note);changes.set(item.parcelId,list);
  }
  const property=snapshot.schema===candidateSchema?'rows':'parcels';
  const rows=snapshot[property].map(p=>{
    const notes=changes.get(p.id);if(!notes)return p;
    const replace=new Set(notes.map(n=>n.key));
    return {...p,skillNotes:[...(p.skillNotes??[]).filter(n=>n.skillId!==b.skillId||n.version!==b.version||!replace.has(n.key)),...notes]};
  });
  const receipt={runId:packet.runId,actor:packet.actor,skillId:b.skillId,version:b.version,stage:b.stage,mapId:b.mapId,baseRevision:b.revision,
    baseHash:b.snapshotHash,revision:nextRevision,contextHash:b.contextHash,packetHash,records:packet.records.length};
  return {state:'proposed',expectedRevision:b.revision,expectedHash:b.snapshotHash,receipt,draft:{...snapshot,revision:nextRevision,[property]:rows,skillReceipts:[...(snapshot.skillReceipts??[]),receipt]}};
}
export function platformSkill(opt){
  if(opt.action==='describe')return JSON.parse(fs.readFileSync(new URL('../skills/map-edit-assist/platform.json',import.meta.url),'utf8'));
  const snapshot=opt.snapshot??(opt.input&&JSON.parse(fs.readFileSync(opt.input,'utf8').replace(/^\uFEFF/,'')));
  if(opt.action==='context')return structuredClone(context(snapshot,opt.skillId,opt.parcels));
  if(opt.action==='propose')return structuredClone(propose(snapshot,opt.result,opt.nextRevision));
  throw Error('Use describe, context or propose');
}
