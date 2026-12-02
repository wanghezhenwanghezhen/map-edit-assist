import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {assemble} from '../src/assemble.js';
import {run,exportJob} from '../src/workflow.js';
import {platformSkill} from '../src/platform-skills.js';
import {evaluate} from '../examples/platform/map-source-coverage/run.mjs';

const asset=name=>fileURLToPath(new URL('../examples/'+name,import.meta.url));
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
const sourceSkill=read(asset('platform/map-source-coverage/manifest.json'));
const project=read(asset('batch/project.json'));
function candidates(){
  const rows=read(asset('batch/buildings.json')).rows;
  for(const row of rows)row.selection={status:'shortlisted',placement:'trial'};
  return {schema:'map-edit-assist.candidates/1',mapId:project.mapId,revision:'r1',rows,informationSkills:[structuredClone(sourceSkill)]};
}
function files(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'map-platform-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return {resolve:n=>path.join(dir,n),save:(n,v)=>{const f=path.join(dir,n);fs.writeFileSync(f,JSON.stringify(v));return f;}};
}
const context=(snapshot,skillId=sourceSkill.id,parcels)=>platformSkill({action:'context',snapshot,skillId,parcels});
const propose=(snapshot,result,nextRevision='r2')=>platformSkill({action:'propose',snapshot,result,nextRevision});

test('scoped contexts and draft proposals preserve host decisions and reject changed inputs',()=>{
  const base=candidates(),ctx=context(base,sourceSkill.id,['N3']);
  assert.deepEqual(Object.keys(ctx.objects[0]).sort(),['classification','id','name']);
  const packet=evaluate(ctx,'job-1','test host');
  const draft=propose(base,packet);
  assert.equal(draft.state,'proposed');assert.equal(draft.expectedHash,ctx.binding.snapshotHash);
  assert.equal(base.rows[0].skillNotes,undefined);
  assert.deepEqual(draft.draft.rows[0].selection,base.rows[0].selection);
  assert.deepEqual(draft.draft.rows[1],base.rows[1]);
  draft.draft.rows[1].name='host draft edit';assert.notEqual(base.rows[1].name,'host draft edit');
  ctx.objects[0].classification.subject='changed view';assert.notEqual(base.rows[0].classificationStudy.subject,'changed view');
  assert.equal(propose(draft.draft,packet).state,'already-applied');
  assert.throws(()=>propose(draft.draft,{...packet,actor:'different'}),/already used/);
  const changed=structuredClone(base);changed.rows[1].rect=[0,0,3,4];
  assert.throws(()=>propose(changed,packet),/mismatched/);
  for(const binding of [{version:'2.0'},{stage:'layout'},{parcelIds:['N4']},{contextHash:'stale'}]){
    assert.throws(()=>propose(base,{...packet,binding:{...packet.binding,...binding}}),/mismatched/);
  }
  for(const patch of [{value:'three'},{parcelId:'N4'},{key:'rect'},{source:''},{reason:''},{selection:{status:'selected'}}]){
    assert.throws(()=>propose(base,{...packet,records:[{...packet.records[0],...patch}]}));
  }
  assert.throws(()=>propose(base,{...packet,patch:{review:'approved'}}),/Undeclared/);
  assert.throws(()=>propose(base,packet,base.revision),/distinct/);
  base.informationSkills[0].enabled=false;assert.throws(()=>context(base),/disabled/);
});

test('candidate and placement decisions control assembly, including an empty formal selection',t=>{
  const f=files(t),base=candidates();
  const plan=read(asset('batch/plan.json'));plan.parcels.push({id:'plan-only',name:'Layout only',rect:[4,4,2,2]});
  const options={project:asset('batch/project.json'),plan:f.save('plan',plan),out:f.resolve('map'),layout:'grid'};
  const build=()=>assemble({...options,inventory:f.save('rows',base)});
  const held=build();assert.equal(held.state,'awaiting_selection');assert.equal(held.out,null);assert.ok(!fs.existsSync(options.out));
  const picked={status:'selected',placement:'placed',decidedBy:'editor',reason:'approved for this map'};
  base.rows[0].selection=picked;
  base.rows.push({id:'no-rect',name:'No boundary',selection:picked},{id:'study',name:'Studying',rect:[2,2,1,1],selection:{status:'studying',placement:'placed'}},
    {id:'exclude',name:'Excluded',rect:[2,2,1,1],selection:{...picked,status:'excluded'}});
  base.rows[1].selection={...picked,placement:'trial'};
  const built=build();assert.deepEqual(built.selection.included,['N3']);assert.deepEqual(built.selection.planOnly,['plan-only']);
  assert.deepEqual(built.selection.held.map(r=>r.id),['N4','no-rect','study','exclude']);
  assert.deepEqual(read(options.out).parcels.map(p=>p.id),['N3']);
  delete base.rows[1].selection.decidedBy;assert.throws(build,/decision maker/);
});

test('independent Skills enter at their declared stages; disabling affects only later snapshots',async t=>{
  const f=files(t),projectMap=read(asset('quay.json'));projectMap.parcels=projectMap.parcels.filter(p=>p.id==='N3');
  projectMap.informationSkills=['research','preview','analyze'].map(stage=>({id:'example-'+stage,version:'1',title:stage,stage,reads:['skillNotes'],fields:[{key:'tag',label:stage,type:'text'}]}));
  let snapshot=projectMap;
  for(const spec of projectMap.informationSkills){
    const ctx=context(snapshot,spec.id);assert.deepEqual(ctx.objects[0].skillNotes.map(n=>n.stage),projectMap.informationSkills.slice(0,projectMap.informationSkills.indexOf(spec)).map(s=>s.stage));
    const packet={schema:'map-edit-assist.skill-result/1',binding:ctx.binding,runId:spec.id,actor:'host',
      records:[{parcelId:'N3',key:'tag',value:'value-'+spec.stage,reason:'stage test',source:'test fixture'}]};
    snapshot=propose(snapshot,packet,snapshot.revision+'-next').draft;
  }
  const job=f.resolve('job');const output=async(s,name,expectedRevision)=>{
    await run({job,input:f.save('input',s),mode:'rules',expectedRevision});
    const out=f.resolve(name);exportJob({job,out,target:'web'});return filename=>read(path.join(out,filename));
  };
  const inspect=await output(snapshot,'active');
  const stages=row=>(row.skillNotes??[]).map(n=>n.stage);
  assert.deepEqual(stages(inspect('classify/classify.json')[0]),[]);
  assert.deepEqual(stages(inspect('research/research.json')[0]),['research']);
  assert.deepEqual(stages(inspect('massing/scene.json').parcels[0]),['research']);
  assert.deepEqual(stages(inspect('preview/view.json')),['preview']);
  assert.deepEqual(stages(inspect('analyze/functionalZones/result.json')),['research','preview','analyze']);
  const off=structuredClone(snapshot);off.revision+='-disabled';off.informationSkills[0].enabled=false;
  const latest=await output(off,'disabled',snapshot.revision);
  assert.deepEqual(stages(latest('research/research.json')[0]),[]);
  assert.deepEqual(stages(latest('analyze/functionalZones/result.json')),['preview','analyze']);
  assert.deepEqual(stages(inspect('research/research.json')[0]),['research']);
});

test('platform_skill accepts host JSON over MCP stdio and returns a bound draft',()=>{
  const snapshot=candidates();
  const packet=evaluate(context(snapshot),'mcp-run','platform');
  const args=[{action:'describe'},{action:'context',snapshot,skillId:sourceSkill.id},{action:'propose',snapshot,result:packet,nextRevision:'new'}];
  const input=args.map((arguments_,id)=>JSON.stringify({jsonrpc:'2.0',id,method:'tools/call',params:{name:'platform_skill',arguments:arguments_}})).join('\n')+'\n';
  const proc=spawnSync(process.execPath,[fileURLToPath(new URL('../bin/mcp.js',import.meta.url))],{encoding:'utf8',input});
  assert.equal(proc.status,0,proc.stderr);
  const [descriptor,ctx,proposal]=proc.stdout.trim().split('\n').map(line=>{const {result}=JSON.parse(line);assert.ok(!result.isError);return JSON.parse(result.content[0].text);});
  assert.equal(descriptor.schema,'map-edit-assist.platform/1');assert.equal(ctx.binding.contextHash,packet.binding.contextHash);
  assert.equal(proposal.draft.skillReceipts[0].records,2);
});
