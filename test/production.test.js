import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {demo} from '../examples/production/make-demo.mjs';
import {productionCards,stageResearch,digest} from '../src/production-cards.js';
import {mass} from '../src/model.js';

test('four cards bind exact files, apply local revisions, preserve geometry, and account for stale decisions',async t=>{
  const base=fs.mkdtempSync(path.join(os.tmpdir(),'stage-cards-'));
  t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
  const src=path.join(base,'src');
  const {input,config}=demo(src);
  const inputFile=path.join(src,'source.json'),read=n=>JSON.parse(fs.readFileSync(path.join(src,n)));
  function run(name,bindings,flags={}){
    const out=path.join(base,name);fs.mkdirSync(out);
    const cfg=path.join(src,name+'.json');fs.writeFileSync(cfg,JSON.stringify(bindings));
    const report=productionCards({project:input,scene:{...input,parcels:input.parcels.map(p=>mass(p,input.units))},
      inventory:input.parcels,inputHash:digest(fs.readFileSync(inputFile)),opt:{input:inputFile,production:cfg,...flags},
      write:(file,data)=>fs.writeFileSync(path.join(out,file),data)});
    fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report));return report;
  }
  const original=read('production-config.json');
  const first=run('first',original),previous=path.join(base,'first','report.json');
  assert.deepEqual(first.entities.map(e=>e.route.status),Array(4).fill('matched'));
  assert.deepEqual(first.entities[1].cards[1].sourceInputs.find(x=>x.kind==='arrangement').data.parameters.count,3);
  const approved=path.join(base,'review.json'),old=first.entities[0].cards[2];
  fs.writeFileSync(approved,JSON.stringify([{mapId:input.mapId,revision:input.revision,stage:'detail',entityId:old.entityId,
    cardHash:old.hash,actorType:'agent',actor:'test fixture',decision:'revise',reason:'Review roof reference'}]));
  assert.equal(run('read-review',original,{previous,decisions:approved}).entities[0].cards[2].decision.decision,'revise');
  const second=run('second',config,{previous,decisions:approved});
  assert.deepEqual(second.entities[0].cards.map(c=>c.change),['unchanged','unchanged','changed','changed']);
  assert(second.entities.slice(1).every(e=>e.cards.every(c=>c.change==='unchanged')));
  assert.equal(second.entities[0].cards[2].staleDecisions.length,1);
  assert.equal(second.entities[0].cards[2].materials.find(m=>m.id==='fold-study').weight,.3);
  assert.deepEqual(second.entities[0].boundary,first.entities[0].boundary);
  assert.deepEqual(second.entities[0].cards[1].outputs,first.entities[0].cards[1].outputs);
  const bad=structuredClone(config);bad.bindings[0].references.prototype.version='missing';
  assert(run('absent',bad).entities[0].route.issues.includes('prototype:missing-version'));
  const conflict=structuredClone(config);conflict.bindings[1].category='居民区';
  assert(run('conflict',conflict).entities[1].route.issues.includes('category-conflict'));
  conflict.bindings[1].categoryDecision={actorType:'human',actor:'fixture only',selected:'居民区',reason:'fixture decision'};
  const resolved=run('decision',conflict).entities[1].route;
  assert(!resolved.issues.includes('category-conflict'));assert(resolved.issues.includes('residential-profile:missing-version'));
  const hard=structuredClone(config);hard.bindings[0].adjustments[0].id='parcel/plan';
  assert.throws(()=>run('hard',hard),/Only bound/);
  assert.throws(()=>run('stale',{...config,revision:'old'}),/revision/);
  await assert.rejects(stageResearch({report:previous,input:inputFile,stage:'white',parcel:'sample/1'}),/resolved landmark/);
  fs.appendFileSync(path.join(src,'fold.png'),'changed');
  const missing=structuredClone(original);delete missing.bindings[0].materials;
  assert(run('tamper',missing).entities[0].route.issues.includes('prototype:asset-digest-mismatch'));
});

test('landmark stage skips proven fields and reuses a completed source search pending review', async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'stage-landmark-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const {input}=demo(path.join(dir,'inputs')),entity=input.parcels[0];
  const source=path.join(dir,'inputs','source.json'),report=path.join(dir,'report.json'),session=path.join(dir,'session.json');
  const rec={schema:'map-edit-assist.production/1',inputSha256:digest(fs.readFileSync(source)),
    entities:[{id:entity.id,name:entity.name,route:{category:'地标建筑',issues:[]},cards:[{stage:'white',gaps:['height'],conflicts:[]}]}]};
  fs.writeFileSync(report,JSON.stringify(rec));
  let calls=0;const opt={input:source,report,session,parcel:entity.id,stage:'white'};
  await stageResearch(opt,{},async(sub,history,q)=>{calls++;assert(q.includes('height')&&!q.includes('roofForm'));
    return {round:1,question:q,answer:'test',grounding:{webSearchQueries:['fixture']}};});
  assert.equal((await stageResearch(opt)).status,'awaiting-source-review');
  rec.entities[0].cards[0].gaps=[];fs.writeFileSync(report,JSON.stringify(rec));
  assert.equal((await stageResearch(opt)).status,'no-new-gaps');assert.equal(calls,1);
});
