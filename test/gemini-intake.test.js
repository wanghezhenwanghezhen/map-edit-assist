import test from 'node:test';
import assert from 'node:assert/strict';
import {parseEvents,subjectOf,researchIntake} from '../src/gemini-intake.js';
import {evidence} from '../src/evidence.js';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const event=data=>'data: '+JSON.stringify(data)+'\r\n\r\n';
const source={webSearchQueries:['museum source'],groundingChunks:[{web:{uri:'https://example.org/hall'}}],
  groundingSupports:[{segment:{text:'Hall'},groundingChunkIndices:[0]}]};
test('stream search requires final text and links between statements and actual sources',()=>{
  const body=event({candidates:[{content:{parts:[{text:'Hall'}]}}]});
  const last=g=>event({candidates:[{finishReason:'STOP',groundingMetadata:g}]});
  assert.equal(parseEvents(body+last(source)).answer,'Hall');
  assert.throws(()=>parseEvents(body));assert.throws(()=>parseEvents(body+last({...source,groundingChunks:[]})));
});
test('fixed production sheet matches the exact member',()=>{
  const input={schema:'qianyu.city-production/2',planSha256:'v3',rows:[{id:'p',name:'Museum',massingTasks:[{componentId:'p/b',name:'Hall'}]}]};
  assert.equal(subjectOf(input,'p','p/b').memberName,'Hall');assert.throws(()=>subjectOf(input,'p','b'));
});
test('504 retries only the open grounded turn, preserves evidence and resets the next turn to HIGH',async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'gemini-504-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const input=path.join(dir,'input.json'),session=path.join(dir,'session.json');
  await fs.writeFile(input,JSON.stringify({revision:'v3',parcels:[{id:'p',name:'Site',members:[{id:'b',name:'Hall'}]}]}));
  const options={input,session,parcel:'p',member:'b',question:'first turn'};
  const ok=(n,q,level)=>({round:n,question:q,thinkingLevel:level,modelVersion:'gemini-4-neon',answer:'Hall',grounding:source});
  await researchIntake(options,{},async(s,h,q,l)=>ok(1,q,l));
  const state=async()=>JSON.parse(await fs.readFile(session,'utf8'));
  const first=(await state()).rounds[0];
  for(const [failures,expected,success] of [
    [[504],['HIGH','HIGH'],true],[[504,504],['HIGH','HIGH','MEDIUM'],true],
    [[504,504,504],['HIGH','HIGH','MEDIUM'],false],[[401],['HIGH'],false],
    [[504,429],['HIGH','HIGH'],false],[[null],['HIGH'],false],[[],['HIGH'],true]
  ]){
    const before=(await state()).rounds,levels=[],question='question-'+JSON.stringify(failures);
    const turn=researchIntake({...options,question},{},async(s,h,q,l)=>{
      assert.deepEqual(h,before);assert.deepEqual((await state()).rounds,before);assert.equal(q,question);
      levels.push(l);const status=failures[levels.length-1];
      if(levels.length<=failures.length)throw Object.assign(Error('test transport'),{httpStatus:status});
      return ok(before.length+1,q,l);
    });
    if(success)assert.deepEqual((await turn).attempts.map(x=>x.thinkingLevel),expected);
    else await assert.rejects(turn,/test transport/);
    const after=await state();
    assert.deepEqual(levels,expected);assert.deepEqual(after.rounds[0],first);
    assert.equal(after.rounds.length,before.length+(success?1:0));
    if(!success)assert.deepEqual(after.failedTurns.at(-1).attempts.map(x=>x.httpStatus),failures);
  }
  assert.throws(()=>parseEvents(event({error:{code:504}})),e=>e.httpStatus===504);
});
test('research stage keeps shared context separate and rejects stale scoped facts',async()=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'scope-evidence-'));
  try{
    const fact={field:'roof',value:'hip',part:'b',status:'inferred',quote:'source text',documentSha256:'example'};
    const doc={schema:'map-edit-assist/gemini-evidence/1',sourceRevision:'v3',memberId:'b',parcelId:'p',facts:[fact],contextFacts:[{field:'terrace'}]};
    await fs.writeFile(path.join(dir,'source.json'),JSON.stringify(doc));
    const p={id:'p',members:[{id:'b'}],needs:['roof'],providers:[{file:'source.json'}]};
    const load=revision=>evidence({revision,parcels:[p]},path.join(dir,'map.json'),false);
    const ok=await load('v3');assert.equal(ok.result.p.length,1);assert.equal(ok.receipts[0].contextFacts[0].field,'terrace');
    assert.equal((await load('v2')).receipts[0].status,'unavailable');p.members=[{id:'other'}];
    assert.equal((await load('v3')).receipts[0].status,'unavailable');
  }finally{await fs.rm(dir,{recursive:true,force:true});}
});
