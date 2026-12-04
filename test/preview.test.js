import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {mapHeading,validateDesignPacks} from '../src/design-presets.js';
import {attachPresets} from '../src/preset-intake.js';
import {inspectHit} from '../src/inspection.js';
import {analyze,footprint} from '../src/geometry.js';
const sample=JSON.parse(fs.readFileSync(new URL('../examples/quay.json',import.meta.url)));
test('picking a member keeps its parcel context and excludes siblings’ tags',()=>{
  const garden=structuredClone(sample.parcels.find(p=>p.id==='N2'));
  const [hall,pavilion]=garden.members;
  hall.designTags=[{...garden.designTags[1],reason:'hall evidence'}];
  pavilion.designTags=[{...garden.designTags[0],reason:'pavilion evidence'}];
  const reports={roofElevation:{peaks:[]},occlusion:{rows:[],roads:[]},functionalZones:{rows:[]},streetConnectivity:{gates:[],isolated:[],rows:[],nearby:[]}};
  const inspect=member=>inspectHit({...sample,parcels:[garden]},{id:garden.id,member},'',kind=>reports[kind]).tagLines;
  const parcel=inspect();
  assert.equal(parcel.length,2);
  assert.match(parcel[1],/地块「拙政园」 · 滨水空间/);
  const selected=inspect(hall.id);
  assert.deepEqual(selected.slice(0,2),parcel);
  assert.equal(selected.length,3);
  assert.match(selected[2],/构件「远香堂」 · 滨水空间 · hall evidence/);
  assert.deepEqual(inspect(garden.members[2].id),parcel);
});
test('map title, date and explicit building identity survive grouping and missing metadata',()=>{
  const example=mapHeading(sample);assert.equal(example.title,'地图编辑辅助工具·使用示意·苏州市地图（局部）');
  assert.match(example.subtitle,/4 个地块 · 6 栋建筑 · 2026-12-03/);
  const official=structuredClone(sample);official.mapMeta={city:'南京市',updatedAt:'2026-12-01'};delete official.parcels[0].members[0].buildingId;
  assert.equal(mapHeading(official).title,'地图编辑辅助工具·南京市地图');assert.match(mapHeading(official).subtitle,/待核/);
});
test('external packs are version- and city-bound and object evidence must reference a registered term',()=>{
  const sources=[{id:'s',title:'Fixture',url:'https://example.org/'}];
  const terms=Array.from({length:20},(_,i)=>({id:'term-'+i,label:'Term '+i,definition:'Fixture definition',guidance:'Fixture instruction',sourceIds:['s']}));
  const pack={kind:'city',id:'city-test',version:'1',city:'苏州',title:'test',sources,terms};
  const empty=structuredClone(sample);delete empty.designPresets;
  for(const parcel of empty.parcels){delete parcel.designTags;for(const member of parcel.members??[])delete member.designTags;}
  const opts={expectedRevision:empty.revision,nextRevision:'next',snapshot:empty,packs:[pack]};
  const draft=attachPresets(opts);assert.equal(draft.designPresets.length,1);assert.equal(empty.designPresets,undefined);
  assert.throws(()=>attachPresets({...opts,expectedRevision:'old'}),/revision/i);
  assert.throws(()=>attachPresets({...opts,packs:[{...pack,city:'上海'}]}),/match/);
  assert.throws(()=>validateDesignPacks([{...pack,terms:terms.slice(1)}],sample.mapMeta),/20/);
  draft.parcels[0].designTags=[{ref:'city-test@1/term-0',source:'Fixture object citation',reason:'Object evidence'}];
  validateDesignPacks(draft.designPresets,draft.mapMeta,draft.parcels);
  assert.throws(()=>attachPresets({...opts,snapshot:draft,expectedRevision:draft.revision,nextRevision:'third',packs:[{...pack,version:'2'}]}),/Unknown preset/);
});
test('the selected entrance reports the nearest representative of each distinct destination zone',()=>{
  const zones=['home','shop','shop','work'],uses=['residential','bookshop','food','office'];
  const scene={mapId:'test',units:{horizontal:'U',vertical:'U'},roads:[{id:'road',rect:[0,2,8,1]}],parcels:zones.map((zone,i)=>({id:'p'+i,rect:[2*i,0,2,2],zone,use:uses[i],members:[],classification:{category:'asset'}}))};
  const routes=analyze('streetConnectivity',scene,{selected:'p0'}).nearby;assert.deepEqual(routes.map(r=>[r.to,r.function]),[['p1','shop'],['p3','work']]);
});
test('a hit distinguishes water, building, roof height and the contributing occluder',()=>{
  const rect=[0,0,2,2],parcel={id:'p',name:'Court',rect,classification:{},members:[{id:'pond',name:'Water',role:'water',rings:[footprint(rect)]}]};
  const scene={parcels:[parcel],roads:[],units:{horizontal:'m',vertical:'m'}};
  const reports={roofElevation:{peaks:[]},occlusion:{rows:[],roads:[]},functionalZones:{rows:[]},streetConnectivity:{gates:[],isolated:[],rows:[],nearby:[]}};
  const water=inspectHit(scene,{id:'p',member:'pond'},'',k=>reports[k]);assert.equal(water.title,'Water');assert.match(water.definition,/水体/);assert.equal(water.sections.length,0);
  reports.occlusion.rows=[{frontParcel:'p',backParcel:'q',frontParts:['A'],backParts:['B'],sourceFraction:.1,fraction:.7}];
  const overlay=inspectHit(scene,{pick:'cover:0'},'occlusion',k=>reports[k]);assert.match(overlay.definition,/10%/);assert.doesNotMatch(overlay.definition,/70%/);
});
test('picking a road shows entrance paths using its footprint; corner-only contacts stay out',()=>{
  const road={id:'r',name:'Road',rect:[0,0,2,2]},scene={parcels:[],roads:[road],units:{horizontal:'m',vertical:'m'}};
  const edge=(from,to,path)=>({from,to,path,distance:2});
  const reports={roofElevation:{peaks:[]},occlusion:{rows:[],roads:[]},functionalZones:{rows:[]},
    streetConnectivity:{gates:[],isolated:[],nearby:[],rows:[edge('A','B',[[-1,1],[3,1]]),edge('C','D',[[-1,-1],[0,0]])]}};
  const info=inspectHit(scene,{id:'r'},'',k=>reports[k]);assert.equal(info.sections.length,1);assert.match(info.sections[0].text,/A → B/);assert.doesNotMatch(info.sections[0].text,/C → D/);
});
