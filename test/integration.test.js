import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {assemble} from '../src/assemble.js';
import {run,exportJob} from '../src/workflow.js';
import {sha} from '../src/files.js';
const projectUrl=new URL('../examples/batch/project.json',import.meta.url);
const project=JSON.parse(fs.readFileSync(projectUrl));
function fixture(t){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'map-assembly-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const write=(name,v)=>{const f=path.join(root,name);fs.writeFileSync(f,JSON.stringify(v));return f;};
  const opt={project:write('project.json',project),out:path.join(root,'input.json')};
  return {root,write,opt,read:()=>JSON.parse(fs.readFileSync(opt.out))};
}
test('split tables keep distinct identity, report missing geometry, grid is explicit and repeatable',t=>{
  const f=fixture(t);const rows=[{id:'b',name:'同名',heightM:8},{id:'a',name:'同名',heightM:4}];
  const draft=path.join(f.root,'draft.html');const o={...f.opt,inventory:f.write('rows',rows),draft};
  assert.deepEqual(assemble(o).unplaced,['b','a']);assert.ok(fs.readFileSync(draft,'utf8').includes('待落位'));
  assert.equal(assemble(o).sha256,assemble(o).sha256);
  assert.throws(()=>assemble({...o,layout:'grid'}),/exists/);
  const target=path.join(f.root,'grid');const g=assemble({...o,draft:undefined,out:target,layout:'grid'});
  assert.deepEqual(g.schematic,['a','b']);const m=JSON.parse(fs.readFileSync(target));assert.equal(m.parcels[0].members[0].heightM,8);
  assert.notDeepEqual(m.parcels[0].rect,m.parcels[1].rect);
  assert.throws(()=>assemble({...o,inventory:f.write('dup',[rows[0],rows[0]])}),/duplicate/);
});
test('multiple input files retain provider locations, source digests and conflict checks',t=>{
  const f=fixture(t),one=f.write('one.json',[{id:'a',name:'重复名称',providers:[{file:'notes.json'}]}]),two=f.write('two.json',{rows:[{id:'b',name:'重复名称'}]});
  const o={...f.opt,inventory:[one,two],out:path.join(f.root,'nested','map.json')};const result=assemble(o);
  assert.equal(result.parcels,2);assert.equal(result.sources.inventories.length,2);
  assert.equal(JSON.parse(fs.readFileSync(result.out)).parcels[0].providers[0].file,'../notes.json');
  assert.throws(()=>assemble({...o,inventory:[one,one]}),/duplicate/);
});
test('production rows and source scene join by stable IDs, preserve exact rings, game and metric dimensions',t=>{
  const f=fixture(t);const plan=f.write('plan',{format:'review-grid-map',blocks:[{id:'p',x:0,y:0,w:5,h:5},{id:'r',type:'road',roadSurface:true,x:0,y:5,w:5,h:1},{id:'walk',type:'road',roadSurface:false,x:5,y:5,w:1,h:1}]});
  const task={componentId:'t',name:'塔',centerXY:[2,2],envelopeU:[2,2,3],baselineU:1,topU:4,physicalM:20};
  const inv={schema:'qianyu.city-production/2',planSha256:sha(fs.readFileSync(plan)),rows:[{id:'p',name:'测试',class:'地标建筑',massingTasks:[task]}]};
  const o={...f.opt,inventory:f.write('inv',inv),plan};
  assert.throws(()=>assemble(o),/requires U\/U/);o.project=f.write('up',{...project,units:{horizontal:'U',vertical:'U'}});
  assemble(o);const scene=f.read();assert.deepEqual(scene.parcels[0].members[0].rect,[1,1,2,2]);assert.equal(scene.parcels[0].members[0].heightM,20);assert.equal(scene.parcels[0].members[0].height,3);assert.equal(scene.roads.length,1);assert.equal(scene.sites.length,1);
  const rings=[[[1,1,0],[3,1,0],[3,3,0]],[[1,1,3],[3,1,3],[3,3,3]]];
  const mesh=f.write('mesh',{scene:{objects:[{id:'p',rect:[0,0,5,5],parts:[{n:'测试实体',m:'white',r:rings}]}]}});
  const real=assemble({...o,scene:mesh,out:path.join(f.root,'meshed')});const p=JSON.parse(fs.readFileSync(real.out)).parcels[0];
  assert.deepEqual(p.members[0].rings,rings);assert.equal(p.productionTasks[0].physicalM,20);
  assert.throws(()=>assemble({...o,inventory:f.write('stale',{...inv,planSha256:'wrong'})}),/planSha256/);
});
test('host catalog pins the original plan digest and city-data separates motor and pedestrian surfaces',t=>{
  const f=fixture(t),hash='c'.repeat(64),r=[0,0,2,2];
  const inv={planSha256:hash,rows:[{id:'p',name:'馆',rect:r}]};
  const plan=f.write('catalog',{revision:hash,parcels:[{id:'p',name:'馆',rect:r}]});
  const scene=f.write('city',{objects:[{id:'p',rect:r,parts:[]},{id:'drive',rect:[0,2,2,1],kind:'road',parts:[]},{id:'walk',rect:[2,2,2,1],kind:'road',parts:[]}],motorRoadIds:['drive']});
  const result=assemble({...f.opt,inventory:f.write('rows',inv),plan,scene});assert.equal(result.roads,1);assert.equal(result.sites,1);
  assert.equal(f.read().sourcePlanHash,hash);assert.equal(f.read().sites[0].id,'walk');
});
test('flat edit uses world bounds and inverse projection, joins instance IDs from template needs',t=>{
  const f=fixture(t),hash='a'.repeat(64);const model={...project,units:{horizontal:'U',vertical:'U'}};
  const packet={schema:'qianyu.map-building-needs/1',source:{sha256:hash},needs:[{templateId:'shop',name:'同店型',instances:[{id:'a',bounds:{x:1,y:2,w:2,h:2}},{id:'b',bounds:{x:5,y:4,w:1,h:1}}]}]};
  const projection=[[2,0,0,10],[0,2,0,20]];
  const doc={schema:'qianyu.map-flat-edit/2',source_sha256:hash,grid:{projection},items:[{id:'a',polygon:[[12,24],[16,24],[16,28],[12,28]]},{id:'b',point:[21,29],details:{'尺寸':[1,1]}},{id:'old',_deleted:true}],roads:['0,0',[1,0]]};
  const result=assemble({...f.opt,project:f.write('u',model),inventory:f.write('needs',packet),plan:f.write('layout',{id:'L',hash:'b'.repeat(64),document:doc})});
  assert.equal(result.parcels,2);const map=f.read();assert.equal(map.sourcePlanHash,'b'.repeat(64));assert.equal(map.sourceDigests.layoutBaseline,hash);
  assert.deepEqual(map.parcels.map(p=>[p.templateId,p.rect]),[['shop',[1,2,2,2]],['shop',[5,4,1,1]]]);assert.equal(map.roads.length,2);
});
test('web bundle checks the classification gate and exports versioned assets and the host catalog',async t=>{
  const f=fixture(t);const unknown=f.write('unknown',{...project,parcels:[{id:'x',name:'待核'}]});
  const job=path.join(f.root,'job'),out=path.join(f.root,'bundle');
  const held=await run({input:unknown,job,mode:'rules'});assert.equal(held.classificationReview.state,'awaiting_research');
  assert.throws(()=>exportJob({job,out,target:'web'}),/preview/);
  const inv=JSON.parse(fs.readFileSync(new URL('../examples/batch/buildings.json',import.meta.url)));
  const plan=JSON.parse(fs.readFileSync(new URL('../examples/batch/plan.json',import.meta.url)));
  assemble({...f.opt,inventory:f.write('inv',inv),plan:f.write('plan',plan)});
  const next=path.join(f.root,'ready');await run({input:f.opt.out,job:next,mode:'rules'});
  const opt={job:next,out,target:'web',catalogBase:f.write('base',{skills:[],skillRevision:'host-specific',parcels:[{id:'old'}]})};
  const built=exportJob(opt);assert.equal(built.files,23);assert.equal(exportJob(opt).reused,true);
  const load=file=>JSON.parse(fs.readFileSync(path.join(out,file)));
  const d=load('map.json'),catalog=load(d.catalog),manifest=load(d.manifest);
  assert.equal(d.schema,'map-edit-assist.web/1');assert.equal(d.analysis,undefined);assert.equal(d.analyses.length,4);
  assert.deepEqual(catalog.parcels.map(p=>p.id),['N3','N4']);assert.equal(catalog.skillRevision,'host-specific');
  assert.equal(d.sceneHash,sha(fs.readFileSync(path.join(out,d.scene))));assert.equal(catalog.sceneHash,d.sceneHash);
  assert.equal(catalog.revision,d.planSha256);for(const f of manifest.files)assert.equal(sha(fs.readFileSync(path.join(out,f.file))),f.sha256);
});
