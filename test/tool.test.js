import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {run,review,status,exportJob} from '../src/workflow.js';
import {analyze,kinds} from '../src/geometry.js';
import {mass,validate} from '../src/model.js';
const sample=fileURLToPath(new URL('../examples/quay.json',import.meta.url)),load=()=>JSON.parse(fs.readFileSync(sample));
function temporary(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'map-assist-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir;}
const doc=(dir,name,data)=>{const file=path.join(dir,name);fs.writeFileSync(file,JSON.stringify(data));return file;};
function accept(job,s,stage,decision='approve'){
  const g=s.groups[stage];return review({job,revision:s.revision,stage,decision,hash:g.artifactHash,actorType:'human',reviewer:'fixture reviewer',reason:'Checked versioned test material',evidence:[{artifactSha256:g.artifacts[0].sha256,finding:'Fixture checked the current artifact'}]},{attended:true});
}
test('manual restart, managed equivalence, one diagram revision and stale decisions',async t=>{
  const dir=temporary(t),job=path.join(dir,'manual'),auto=path.join(dir,'managed');
  const a=await run({job:auto,input:sample,mode:'rules'});
  let s=await run({job,input:sample});assert.equal(s.groups.classify.state,'awaiting_review');
  for(const stage of ['classify','research','inventory','massing','preview']){
    assert.equal(s.groups[stage].state,'awaiting_review');assert.equal(s.groups[stage].artifactHash,a.groups[stage].artifactHash);
    const cli=fileURLToPath(new URL('../bin/cli.js',import.meta.url));
    const reopened=spawnSync(process.execPath,[cli,'status','--job',job],{encoding:'utf8'});assert.equal(reopened.status,0,reopened.stderr);assert.equal(JSON.parse(reopened.stdout).groups[stage].artifactHash,s.groups[stage].artifactHash);
    accept(job,s,stage);s=await run({job,input:sample});
  }
  for(const kind of kinds){const stage='analyze/'+kind;assert.equal(s.groups[stage].artifactHash,a.groups[stage].artifactHash);accept(job,s,stage);}
  const events=status({job,history:true}).history.length;
  await run({job,input:sample});assert.equal(status({job,history:true}).history.length,events);
  const out=path.join(dir,'export'),result=exportJob({job,out});assert.equal(exportJob({job,out}).reused,true);
  const manifest=JSON.parse(fs.readFileSync(path.join(out,'manifest.json')));assert.equal(result.files,18);assert.equal(manifest.files.length,result.files);assert.equal(manifest.history.length,events);
  const files=new Set(manifest.files.map(f=>f.file));
  for(const name of ['classify/classify.json','classify/classification-review.html','research/research.json','inventory/inventory.json','massing/scene.json','massing/city.glb',
    ...kinds.flatMap(k=>['result.json',k+'.png'].map(name=>'analyze/'+k+'/'+name))])
    assert.ok(files.has(name),'missing '+name);
  const model=fs.readFileSync(path.join(out,'massing','city.glb'));assert.equal(model.toString('ascii',0,4),'glTF');assert.equal(model.readUInt32LE(8),model.length);
  const gltf=JSON.parse(model.toString('utf8',20,20+model.readUInt32LE(12)));
  const modeled=load().parcels.filter(p=>p.members?.some(m=>m.role==='building'));
  assert.ok(modeled.length,'end-to-end example must contain a model');
  const parcelIds=new Set(gltf.nodes.map(n=>n.extras.parcelId));
  for(const p of modeled)assert.ok(parcelIds.has(p.id),'missing GLB node for '+p.id);
  for(const k of kinds)assert.equal(fs.readFileSync(path.join(out,'analyze',k,k+'.png')).readUInt32BE(0),0x89504e47);
  const old=s.groups['analyze/functionalZones'].artifactHash;accept(job,s,'analyze/functionalZones','revise');
  const changed=await run({job,input:sample,view:{zoneMode:'combined'},analyses:['functionalZones']});assert.equal(changed.groups.preview.state,'approved');
  assert.equal(changed.groups['analyze/functionalZones'].state,'awaiting_review');
  assert.equal(changed.groups['analyze/occlusion'].artifactHash,s.groups['analyze/occlusion'].artifactHash);
  assert.notEqual(changed.groups['analyze/functionalZones'].artifactHash,old);
  assert.throws(()=>review({job,revision:s.revision,stage:'analyze/functionalZones',hash:old,decision:'approve',reviewer:'X',reason:'stale'}),/Stale/);
});
test('local edit keeps unrelated parcel approval, baseline guard, held prototype and conflicting sources',async t=>{
  const dir=temporary(t),job=path.join(dir,'job'),p=load(),input=doc(dir,'map.json',p);
  const [changed,untouched]=p.parcels;
  assert.ok(untouched,'two independent parcels are required for a selective revision');
  const first=await run({job,input,until:'inventory',mode:'rules'});
  const artifact=id=>status({job,stage:'inventory',id}).items[0].artifactHash;
  const oldChanged=artifact(changed.id),oldUntouched=artifact(untouched.id);
  // Deliberately contradictory test-only measurements; neither is used as real classification evidence.
  changed.needs=['height'];changed.facts=[10,20].map(v=>({field:'height',value:v,unit:'m',status:'confirmed',source:'test-only measuring team '+v}));
  changed.requiresHuman=['choose prototype'];doc(dir,'map.json',p);
  await assert.rejects(run({job,input}),/Input changed/);p.revision+='/test-edit';doc(dir,'map.json',p);
  await assert.rejects(run({job,input}),/expectedRevision/);
  const next=await run({job,input,expectedRevision:first.revision,mode:'rules',until:'inventory'});assert.equal(next.groups.research.state,'awaiting_review');
  const held=status({job,stage:'research',id:changed.id}).items[0];assert.equal(held.holds.length,2);
  accept(job,next,'research');await run({job,input,until:'inventory',mode:'rules'});
  assert.notEqual(oldChanged,artifact(changed.id));assert.equal(oldUntouched,artifact(untouched.id));
});
test('evidence provider honors gates, parcel binding, offline cache and explicit refresh',async t=>{
  const dir=temporary(t),job=path.join(dir,'job'),p=load();p.parcels=p.parcels.slice(0,1);
  const object=p.parcels[0];object.needs=['height'];object.facts=[];object.providers=[{file:'facts.json'}];
  const input=doc(dir,'input.json',p),provider={parcelId:object.id,facts:[{field:'height',value:6,unit:'m',status:'confirmed',source:'test-only survey'}]};
  doc(dir,'facts.json',provider);const hold=await run({job,input});assert.deepEqual(hold.evidence,[]);accept(job,hold,'classify');
  let s=await run({job,input,until:'research'});assert.equal(s.evidence[0].facts,1);assert.equal(s.groups.research.missing,0);
  provider.parcelId='wrong';doc(dir,'facts.json',provider);s=await run({job,input,until:'research'});assert.equal(s.evidence[0].status,'read');
  s=await run({job,input,until:'research',refreshEvidence:true});assert.equal(s.evidence[0].status,'unavailable');assert.ok(s.groups.research.missing>0);
});
test('names and legacy labels alone require research before massing',async t=>{
  const dir=temporary(t),input=fileURLToPath(new URL('../examples/names-only.json',import.meta.url));
  const names=JSON.parse(fs.readFileSync(input));
  const legacy=structuredClone(names);
  legacy.parcels[0].classification={category:'商店建筑',space:'单体',design:'现代性建筑'};
  legacy.profile={byUse:{retail:legacy.parcels[0].classification}};
  legacy.parcels[0].use='retail';
  for(const [job,file] of [['names',input],['legacy',doc(dir,'legacy.json',legacy)]]){
    const jobDir=path.join(dir,job);
    const result=await run({job:jobDir,input:file,mode:'rules'});
    assert.equal(result.classificationReview.state,'awaiting_research');
    assert.equal(result.groups.inventory.count,0);
    assert.equal(result.groups.massing.count,0);
    assert.throws(()=>exportJob({job:jobDir,stage:'inventory',out:path.join(dir,job+'-inventory')}),/No current artifacts/);
    const out=path.join(dir,job+'-classification');
    exportJob({job:jobDir,stage:'classify',out});
    const [row]=JSON.parse(fs.readFileSync(path.join(out,'classify','classify.json')));
    for(const axis of ['category','space','design']){
      assert.equal(row.classification[axis],'unknown');
      if(job==='legacy'){
        assert.equal(row.hints[axis],axis==='design'?'现代建筑':legacy.parcels[0].classification[axis]);
        assert.equal(row.raw[axis],legacy.parcels[0].classification[axis]);
      }
    }
  }
});
test('missing coordinates, reserve, mixed units, height curve and scoped IDs',async t=>{
  const p=load();p.units={horizontal:'U',vertical:'m'};assert.throws(()=>validate(p),/verticalToHorizontal/);
  const parcel={rect:[0,0,4,4],planningAction:'building',members:[{id:'box',role:'building',heightM:9,rect:[0,0,1,1]}]};
  assert.equal(mass(parcel,{vertical:'U'}).members.length,0);
  assert.equal(mass(parcel,{vertical:'U',heightCurve:[[0,0],[12,3]]}).members[0].rings[1][0][2],2.25);
  assert.equal(mass({...parcel,planningAction:'reserve'},{vertical:'m'}).members.length,0);
  const dir=temporary(t),job=path.join(dir,'job'),missing=load();
  // Preserve the actual study for the subject and remove only geometry in this local copy.
  missing.parcels=missing.parcels.slice(0,1);delete missing.parcels[0].rect;
  missing.parcels[0].members=[];missing.roads=[];missing.sites=[];
  const input=doc(dir,'unlocated-with-study.json',missing);
  const result=await run({job,input,mode:'rules'});assert.equal(result.groups.massing.state,'partial');
  for(const k of kinds)assert.equal(result.groups['analyze/'+k].state,'partial');
  await assert.rejects(run({job,input,parcels:['wrong']}),/Unknown/);
});
test('geometry fixture keeps three roofs, a routed entrance and corner-only separation',()=>{
  const units={horizontal:'m',vertical:'m'};
  // Numerical geometry fixture. The category is an equality key for the routing algorithm.
  const fixture=(id,x,members)=>mass({id,rect:[x,0,8,10],planningAction:'building',
    classification:{category:'test cohort'},members},units);
  const box=(id,x,y,height)=>({id,rect:[x,y,1,1],height,role:'building'});
  const courtyard=fixture('court',0,[box('gate',2,8,3),box('hall',4,1,7),box('annex',6,4,4)]);
  courtyard.entrance=[4,10];
  const other=fixture('other',12,[box('rear',14,2,6)]);
  const p={units,parcels:[courtyard,other],roads:[{id:'street',rect:[0,10,20,2]}]};
  const roof=analyze('roofElevation',p);assert.deepEqual(roof.peaks.filter(x=>x.parcelId==='court').map(x=>x.z).sort((a,b)=>a-b),[3,4,7]);
  const road=analyze('streetConnectivity',p);assert.deepEqual(road.gates.find(g=>g.parcelId==='court').point,[4,10]);
  assert.equal(road.rows.length,1);assert.equal(road.rows[0].distance,14);
  const places=['origin','bridge','end'].map((id,i)=>({id,rect:[i,0,1,1],zone:'park'}));
  const scene={parcels:places,roads:[],units};assert.equal(analyze('functionalZones',scene).rows.length,1);
  assert.equal(analyze('functionalZones',scene,{visible:['origin','end']}).rows.length,2);places[2].rect=[2,1,1,1];
  assert.equal(analyze('functionalZones',scene).rows.length,2);
});
test('stdio MCP handshake, tool list and real scoped run',t=>{
  const dir=temporary(t),job=path.join(dir,'mcp'),server=fileURLToPath(new URL('../bin/mcp.js',import.meta.url));
  const messages=[{id:1,method:'initialize',params:{protocolVersion:'2025-06-18'}},{method:'notifications/initialized'},{id:2,method:'tools/list'},
    {id:3,method:'tools/call',params:{name:'run',arguments:{input:sample,job,parcels:[load().parcels[0].id],until:'classify',mode:'manual'}}}];
  const proc=spawnSync(process.execPath,[server],{encoding:'utf8',input:messages.map(x=>JSON.stringify({...x,jsonrpc:'2.0'})).join('\n')+'\n'});
  assert.equal(proc.status,0,proc.stderr);const [init,list,called]=proc.stdout.trim().split('\n').map(x=>JSON.parse(x));
  assert.equal(init.result.protocolVersion,'2025-06-18');
  assert.deepEqual(list.result.tools.map(t=>t.name).sort(),['assemble','attach_presets','classification','export','inspect','platform_skill','research_intake','review','run','source_analysis','source_import','source_intake','stage_research','status']);
  assert.equal(JSON.parse(called.result.content[0].text).groups.classify.count,1);
});
