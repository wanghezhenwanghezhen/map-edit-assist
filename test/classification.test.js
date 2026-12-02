import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import test from 'node:test';
import {checkAxis,classificationVocabulary} from '../src/classification.js';
import {manageClassification} from '../src/classification-host.js';
import {serveClassification} from '../src/classification-server.js';
import {run,status,exportJob} from '../src/workflow.js';

const example=JSON.parse(fs.readFileSync(new URL('../examples/quay.json',import.meta.url)));
test('default and both Suzhou profiles use the complete host axes in authored order',()=>{
  const expected={
    category:['地标建筑','商店建筑','居民区','装饰建筑','公共景观'],
    space:['单体','联体','建筑组团','院落组群','街区','室外场地'],
    design:['古建','折衷主义设计／改造','现代性建筑','参数化设计','自然景观']
  };
  const batch=JSON.parse(fs.readFileSync(new URL('../examples/batch/project.json',import.meta.url)));
  assert.deepEqual(classificationVocabulary(),expected);
  assert.deepEqual(example.profile.vocabulary,expected);assert.deepEqual(batch.profile.vocabulary,expected);
  const custom=classificationVocabulary({space:['集合']});assert.deepEqual(custom,{...expected,space:['集合']});
  const rows=JSON.parse(fs.readFileSync(new URL('../examples/batch/buildings.json',import.meta.url))).rows;
  for(const p of rows){
    const main=example.parcels.find(item=>item.id===p.id);
    assert.deepEqual(p.classificationStudy,main.classificationStudy);
    const claim=p.classificationStudy.axes.category;
    assert.equal(claim.value,'地标建筑');assert.equal(checkAxis('category',claim,new Set(p.classificationStudy.sources.map(s=>s.id)),expected),null);
  }
});
const claims=(job,board,action,records)=>({job,action,revision:board.revision,hash:board.hash,reviewer:'test fixture',records});
function fixture(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'map-class-test-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const raw=structuredClone(example);raw.parcels=raw.parcels.slice(-2);
  const studies=raw.parcels.map(p=>p.classificationStudy);
  for(const p of raw.parcels)delete p.classificationStudy;
  const input=path.join(dir,'input.json');fs.writeFileSync(input,JSON.stringify(raw));
  return {dir,input,job:path.join(dir,'job'),raw,studies};
}
function unresolved(p,study){
  return {id:p.id,searches:[{query:'Controlled replay of the test evidence',outcome:'Retain two sourced axes; withhold the design finding for this test.'}],
    study:{...study,axes:{category:study.axes.category,space:study.axes.space},uncertainty:{design:'Which evidence supports the design?'}}};
}
test('searches finish for the whole batch, stale edits roll back, attended decisions rebuild the original request',async t=>{
  const {dir,input,job,raw,studies}=fixture(t);
  const start=await run({input,job,mode:'rules',analyses:['functionalZones']});
  assert.equal(start.classificationReview.researchCount,2);
  let board=await manageClassification({job});const original=board;
  const records=raw.parcels.map((p,i)=>unresolved(p,studies[i]));
  const broken={...records[1],id:'missing'};
  await assert.rejects(manageClassification(claims(job,board,'submit',[records[0],broken])),/Unknown/);
  assert.equal((await manageClassification({job})).hash,board.hash);
  board=await manageClassification(claims(job,board,'submit',[records[0]]));
  assert.equal(board.state,'awaiting_research');assert.equal(board.requests.length,1);
  const change=[{id:raw.parcels[0].id,axes:{design:{defer:true,reason:'Test retains the uncertainty'}}}];
  await assert.rejects(manageClassification(claims(job,board,'human',change),{attended:true}),/whole batch/);
  await assert.rejects(manageClassification(claims(job,original,'submit',[records[1]])),/Stale/);
  board=await manageClassification(claims(job,board,'submit',[records[1]]));
  assert.equal(board.state,'awaiting_human');assert.equal(board.humanCount,2);
  await assert.rejects(manageClassification(claims(job,board,'human',change),{agentOnly:true}),/human channel/);
  const ui=await serveClassification(job);t.after(()=>ui.server.close());
  const html=await (await fetch(ui.url)).text();assert.ok(html.includes('classification-client')||html.includes('mountClassification'));
  const headers={'content-type':'application/json',origin:new URL(ui.url).origin};
  const recordsHuman=raw.parcels.map((p,i)=>({id:p.id,axes:{design:{value:studies[i].axes.design.value,reason:'Replayed source observation for '+p.name,reference:studies[i].sources[0].url}}}));
  const body=JSON.stringify(claims(job,board,'human',recordsHuman));
  const denied=await fetch(ui.url,{method:'POST',headers:{...headers,origin:'http://elsewhere.invalid'},body});assert.equal(denied.status,403);
  const response=await fetch(ui.url,{method:'POST',headers,body});assert.equal(response.status,200);assert.equal((await response.json()).state,'ready');
  const snapshot=status({job,history:true});assert.equal(snapshot.groups.inventory.count,2);
  assert.equal(snapshot.groups['analyze/functionalZones'].count,1);assert.equal(snapshot.groups['analyze/occlusion'],undefined);
  assert.deepEqual(snapshot.classificationHistory.map(x=>x.actorType),['agent','agent','human']);
  const out=path.join(dir,'export');exportJob({job,out});
  const rows=JSON.parse(fs.readFileSync(path.join(out,'inventory/inventory.json')));
  assert.equal(rows[0].classificationEvidence.axes.design.status,'human');
  assert.equal(rows[0].classificationEvidence.axes.design.preceding.length,2);
  const now=await manageClassification({job});const deferred=await manageClassification(claims(job,now,'human',change),{attended:true});
  assert.equal(deferred.state,'ready');assert.deepEqual(deferred.rows[0].gaps,['design']);
  assert.equal(deferred.workflow.groups.inventory.state,'partial');
});
test('distinct historic fabric, design detail, influence and landmark recognition require independent evidence',()=>{
  const ref={sourceIds:['doc'],reason:'specific observation'},sources=new Set(['doc']);
  const historic={...ref,value:'古建',detail:'中国古建',part:'保留的旧殿'};
  const vocab={design:['古建','折衷主义设计／改造','现代性建筑']};
  const design={...ref,value:'折衷主义设计／改造',secondary:[historic]};
  assert.equal(checkAxis('design',design,sources,vocab),null);
  assert.ok(checkAxis('design',{...design,secondary:[{...historic,part:''}]},sources,vocab));
  assert.ok(checkAxis('design',{...design,secondary:[{...historic,value:'中国古建'}]},sources,vocab));
  assert.ok(checkAxis('design',{...design,value:'古建'},sources,vocab));
  assert.equal(checkAxis('design',{...ref,value:'古建',detail:'中国古建'},sources,vocab),null);
  assert.equal(checkAxis('design',example.parcels[2].classificationStudy.axes.design,new Set(example.parcels[2].classificationStudy.sources.map(s=>s.id)),vocab),null);
  const landmark={...ref,value:'地标建筑'};assert.ok(checkAxis('category',landmark,sources));
  assert.equal(checkAxis('category',{...landmark,landmarkRole:{...ref,scope:'one documented neighborhood'}},sources),null);
});
