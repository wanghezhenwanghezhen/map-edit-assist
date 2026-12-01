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
  const out=path.join(dir,'export'),result=exportJob({job,out});assert.equal(result.files,17);assert.equal(exportJob({job,out}).reused,true);
  const manifest=JSON.parse(fs.readFileSync(path.join(out,'manifest.json')));assert.equal(manifest.files.length,17);assert.equal(manifest.history.length,events);
  const model=fs.readFileSync(path.join(out,'massing','city.glb'));assert.equal(model.toString('ascii',0,4),'glTF');assert.equal(model.readUInt32LE(8),model.length);
  const gltf=JSON.parse(model.toString('utf8',20,20+model.readUInt32LE(12)));assert.ok(gltf.nodes.find(n=>n.extras.parcelId==='N3'));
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
  const first=await run({job,input,until:'inventory',mode:'rules'});const old=status({job,stage:'inventory'}).items;
  p.parcels[0].needs=['height'];p.parcels[0].facts=[10,20].map(v=>({field:'height',value:v,unit:'m',status:'confirmed',source:'measuring team '+v}));
  p.parcels[0].requiresHuman=['choose prototype'];doc(dir,'map.json',p);
  await assert.rejects(run({job,input}),/Input changed/);p.revision='design-02';doc(dir,'map.json',p);
  await assert.rejects(run({job,input}),/expectedRevision/);
  const next=await run({job,input,expectedRevision:first.revision,mode:'rules',until:'inventory'});assert.equal(next.groups.research.state,'awaiting_review');
  const held=status({job,stage:'research',id:'N1'}).items[0];assert.equal(held.holds.length,2);
  accept(job,next,'research');await run({job,input,until:'inventory',mode:'rules'});
  const edited=status({job,stage:'inventory'}).items;
  assert.notEqual(old[0].artifactHash,edited[0].artifactHash);assert.equal(old[1].artifactHash,edited[1].artifactHash);
});
test('evidence provider honors gates, parcel binding, offline cache and explicit refresh',async t=>{
  const dir=temporary(t),job=path.join(dir,'job'),p=load();p.parcels=p.parcels.slice(0,1);p.parcels[0].needs=['height'];p.parcels[0].providers=[{file:'facts.json'}];
  const input=doc(dir,'input.json',p),provider={parcelId:'N1',facts:[{field:'height',value:6,unit:'m',status:'confirmed',source:'survey'}]};
  doc(dir,'facts.json',provider);const hold=await run({job,input});assert.deepEqual(hold.evidence,[]);accept(job,hold,'classify');
  let s=await run({job,input,until:'research'});assert.equal(s.evidence[0].facts,1);assert.equal(s.groups.research.missing,0);
  provider.parcelId='wrong';doc(dir,'facts.json',provider);s=await run({job,input,until:'research'});assert.equal(s.evidence[0].status,'read');
  s=await run({job,input,until:'research',refreshEvidence:true});assert.equal(s.evidence[0].status,'unavailable');assert.ok(s.groups.research.missing>0);
});
test('missing coordinates, reserve, mixed units, height curve and scoped IDs',async t=>{
  const p=load();p.units={horizontal:'U',vertical:'m'};assert.throws(()=>validate(p),/verticalToHorizontal/);
  const parcel={rect:[0,0,4,4],planningAction:'building',members:[{id:'box',role:'building',heightM:9,rect:[0,0,1,1]}]};
  assert.equal(mass(parcel,{vertical:'U'}).members.length,0);
  assert.equal(mass(parcel,{vertical:'U',heightCurve:[[0,0],[12,3]]}).members[0].rings[1][0][2],2.25);
  assert.equal(mass({...parcel,planningAction:'reserve'},{vertical:'m'}).members.length,0);
  const dir=temporary(t),job=path.join(dir,'job'),input=fileURLToPath(new URL('../examples/names-only.json',import.meta.url));
  const result=await run({job,input,mode:'rules'});assert.equal(result.groups.massing.state,'partial');
  for(const k of kinds)assert.equal(result.groups['analyze/'+k].state,'partial');
  await assert.rejects(run({job,input,parcels:['wrong']}),/Unknown/);
});
test('geometry counts and corner-only contact',()=>{
  const p=load();p.parcels=p.parcels.map(x=>mass({...x,classification:{...p.profile.byUse[x.use],...x.classification},members:x.members??[]},p.units));
  const roof=analyze('roofElevation',p);assert.equal(roof.peaks.filter(x=>x.parcelId==='N3').length,3);
  const road=analyze('streetConnectivity',p);assert.ok(road.gates.some(g=>g.parcelId==='N3'&&g.point[1]===18));assert.ok(road.rows.every(e=>e.distance>=0));
  const places=['origin','bridge','end'].map((id,i)=>({id,rect:[i,0,1,1],zone:'park'}));
  const scene={parcels:places,roads:[],units:p.units};assert.equal(analyze('functionalZones',scene).rows.length,1);
  assert.equal(analyze('functionalZones',scene,{visible:['origin','end']}).rows.length,2);places[2].rect=[2,1,1,1];
  assert.equal(analyze('functionalZones',scene).rows.length,2);
});
test('stdio MCP handshake, tool list and real scoped run',t=>{
  const dir=temporary(t),job=path.join(dir,'mcp'),server=fileURLToPath(new URL('../bin/mcp.js',import.meta.url));
  const messages=[{id:1,method:'initialize',params:{protocolVersion:'2025-06-18'}},{method:'notifications/initialized'},{id:2,method:'tools/list'},
    {id:3,method:'tools/call',params:{name:'run',arguments:{input:sample,job,parcels:['N3'],until:'classify',mode:'manual'}}}];
  const proc=spawnSync(process.execPath,[server],{encoding:'utf8',input:messages.map(x=>JSON.stringify({...x,jsonrpc:'2.0'})).join('\n')+'\n'});
  assert.equal(proc.status,0,proc.stderr);const [init,list,called]=proc.stdout.trim().split('\n').map(x=>JSON.parse(x));
  assert.equal(init.result.protocolVersion,'2025-06-18');assert.equal(list.result.tools.length,5);assert.equal(JSON.parse(called.result.content[0].text).groups.classify.count,1);
});

