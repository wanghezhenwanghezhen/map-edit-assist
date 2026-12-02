import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {generateKeyPairSync,sign} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {stable} from '../src/files.js';
import {run,review,status} from '../src/workflow.js';
const sample=fileURLToPath(new URL('../examples/quay.json',import.meta.url));
const server=fileURLToPath(new URL('../bin/mcp.js',import.meta.url));
function rpc(name,args){
  const request={jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}};
  const proc=spawnSync(process.execPath,[server],{input:JSON.stringify(request)+'\n',encoding:'utf8'});
  assert.equal(proc.status,0,proc.stderr);return JSON.parse(proc.stdout).result;
}
test('agent reads the researched classification over MCP; only the pinned human clears the test prototype gate',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'map-actors-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const job=path.join(dir,'job'),input=path.join(dir,'input.json'),data=JSON.parse(fs.readFileSync(sample));
  const {publicKey,privateKey}=generateKeyPairSync('ed25519');
  data.review={default:'ai_managed',stageOverrides:{inventory:'rules'},trustedHumanKeys:{fixture:publicKey.export({type:'spki',format:'pem'})}};
  const subject=data.parcels[0];
  const study=subject.classificationStudy;
  assert.ok(study?.sources?.length,'the public example needs cited classification evidence');
  data.parcels=[subject];
  // Insert obsolete hints and a prototype gate only in the temporary job.
  subject.classification={category:'居民区',space:'单体',design:'古建'};
  subject.objectIsomorphismRequested=true;
  fs.writeFileSync(input,JSON.stringify(data));
  let s=await run({input,job,until:'inventory'});assert.equal(s.groups.classify.state,'awaiting_agent_review');assert.equal(s.events,0);
  const g=s.groups.classify,ref=g.artifacts[0];
  const read=rpc('inspect',{job,stage:'classify',hash:ref.sha256});
  const row=JSON.parse(read.content[0].text).rows[0];
  assert.equal(row.id,subject.id);
  const sources=new Set(study.sources.map(s=>s.id));
  for(const axis of ['category','space','design']){
    const expected=study.axes[axis];
    assert.ok(expected.sourceIds.length && expected.sourceIds.every(id=>sources.has(id)));
    assert.equal(row.classification[axis],expected.value);
  }
  const finding=subject.name+' — '+study.axes.space.reason;
  const decision={job,revision:s.revision,stage:'classify',hash:g.artifactHash,decision:'approve',actorType:'agent',reviewer:'fixture agent',reason:'Reviewed the three axes',evidence:[{artifactSha256:ref.sha256,finding}]};
  assert.equal(rpc('review',{...decision,evidence:[{artifactSha256:'bad',finding:'unbound'}]}).isError,true);
  assert.equal(rpc('review',{...decision,actorType:'human'}).isError,true);
  assert.ok(!rpc('review',decision).isError);
  s=await run({input,job,until:'inventory'});const h=s.groups.research;assert.equal(h.state,'awaiting_review');
  const human={...decision,stage:'research',hash:h.artifactHash,reason:'Reviewed the fixture prototype request',
    evidence:[{artifactSha256:h.artifacts[0].sha256,finding:'Prototype decision in fixture is approved'}]};
  assert.equal(rpc('review',human).isError,true);human.actorType='human';human.reviewer='fixture';
  assert.throws(()=>review(human),/signature/);
  const statement=stable({jobId:s.jobId,revision:s.revision,stage:'research',id:null,hash:h.artifactHash,decision:'approve',reviewer:'fixture',reason:human.reason,evidence:human.evidence});
  human.signature=sign(null,Buffer.from(statement),privateKey).toString('base64');
  assert.throws(()=>review({...human,reason:'changed'}),/signature/);
  review(human);s=await run({input,job,until:'inventory'});
  assert.equal(s.groups.inventory.state,'approved');
  const events=status({job,history:true}).history;
  assert.deepEqual(events.map(e=>e.actorType),['agent','human','rule']);assert.equal(events[1].proof,'ed25519 human signature');
  assert.ok(events.every(e=>e.artifactHash&&e.reason&&e.evidence[0].artifactSha256));
});
