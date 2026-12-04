import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {loadCityPresetPacks,attachPresets} from '../src/preset-intake.js';
import {CITY_PRESET_GROUPS,DESIGN_LABELS,validateDesignPacks} from '../src/design-presets.js';
import {stable} from '../src/files.js';

function cityRecord(city='示例城'){
  const sources=[{id:'atlas',title:'示例城市图集',url:'https://example.org/atlas'}];
  const terms=Array.from({length:20},(_,i)=>({
    id:'type-'+i,keyword:i===0?'遗址':i===4?'码头':'示例词'+i,
    group:CITY_PRESET_GROUPS[i%5],basis:i===4?'本城旧港口设有码头。':'按对象查证。',
    sourceIds:i!==0&&(i%5===0||i%5===4)?['atlas']:[]
  }));
  return {schema:'urban-form-keywords/city/4',version:'1.0.0-rc.4',city,group:'示例',
    rulesSha256:'a'.repeat(64),terms,sources};
}

test('Skill directory, full catalog and single city JSON preserve term identities and choices',t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'map-presets-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const record=cityRecord(),second=cityRecord('第二城');
  second.terms[4]={...second.terms[4],id:'type-shipyard',keyword:'船厂'};
  fs.mkdirSync(path.join(root,'catalog'));
  const catalog=path.join(root,'catalog','cities.json'),single=path.join(root,'city.json');
  fs.writeFileSync(catalog,JSON.stringify([record,second]));
  fs.writeFileSync(single,'\uFEFF'+JSON.stringify(record));
  const result=loadCityPresetPacks({cityCatalog:root,city:record.city});
  assert.deepEqual(result,loadCityPresetPacks({cityCatalog:catalog,city:record.city}));
  assert.deepEqual(result,loadCityPresetPacks({cityCatalog:path.dirname(catalog),city:record.city}));
  assert.deepEqual(result,loadCityPresetPacks({cityCatalog:single}));
  const [city,design]=result.designPresets;
  assert.deepEqual(city.terms.map(t=>[t.id,t.label,t.group]),record.terms.map(t=>[t.id,t.keyword,t.group]));
  assert.deepEqual(city.sources,record.sources);
  assert.deepEqual(city.terms[0].sourceIds,[]);
  assert.equal(city.provenance.rulesSha256,record.rulesSha256);
  const secondResult=loadCityPresetPacks({cityCatalog:catalog,city:second.city});
  assert.notEqual(city.id,secondResult.designPresets[0].id);
  assert.equal(secondResult.designPresets[0].terms[4].label,'船厂');
  assert.deepEqual(secondResult.designPresets[1],design);
  assert.equal(createHash('sha256').update(stable(design)).digest('hex'),'4e52463876205e1098d20e33bcc5708a25f14cb96caaeb00f2e7ff13f937ee3c');
  assert.throws(()=>loadCityPresetPacks({cityCatalog:catalog}),/Choose a city/);
  assert.throws(()=>loadCityPresetPacks({cityCatalog:[record,record],city:record.city}),/one catalog record/);
  assert.throws(()=>loadCityPresetPacks({cityCatalog:record,city:'错误城'}),/match/);
  assert.throws(()=>loadCityPresetPacks({cityCatalog:{...record,methods:['旧手法']}}),/design-history/);
  assert.throws(()=>loadCityPresetPacks({cityCatalog:{...record,terms:record.terms.slice(1)}}),/20/);
  assert.throws(()=>loadCityPresetPacks({cityCatalog:{...record,terms:record.terms.map(t=>({...t,sourceIds:[]}))}}),/sources/);
  assert.throws(()=>loadCityPresetPacks({cityCatalog:{...record,terms:record.terms.map(t=>({...t,referenceIds:['missing']}))}}),/Unknown city reference/);
  assert.throws(()=>loadCityPresetPacks({cityCatalog:{...record,terms:record.terms.map(t=>({...t,group:'景观'}))}}),/five groups/);
  assert.throws(()=>loadCityPresetPacks({cityCatalog:{...record,schema:'urban-form-keywords\/city\/3'}}),/Expected/);
});

test('city/5 imports the 31 ordered design terms and keeps floor area ratio choices local to a plot',()=>{
  const pack=JSON.parse(fs.readFileSync(new URL('../src/design-supplement-v1.json',import.meta.url)));
  const methods=pack.terms.map(({label,...term})=>({...term,keyword:label}));
  const current={...cityRecord(),schema:'urban-form-keywords/city/5',version:'1.0.0',methods};
  const [city,design]=loadCityPresetPacks({cityCatalog:current}).designPresets;
  assert.equal(city.terms.length,20);
  assert.deepEqual(design.terms.map(t=>t.label),DESIGN_LABELS);
  assert.equal(design.terms.length,31);
  assert.deepEqual(design,pack);
  for(const invalid of [undefined,methods.slice(0,20),methods.toReversed()]){
    assert.throws(()=>loadCityPresetPacks({cityCatalog:{...current,methods:invalid}}),/design-supplement/);
  }
  const [high,low]=design.terms.slice(0,2).map(t=>({ref:design.id+'@'+design.version+'/'+t.id,source:'plot study',reason:'compared to local plan'}));
  validateDesignPacks([design],{},[{id:'a',designTags:[high]},{id:'b',designTags:[low]}]);
  assert.throws(()=>validateDesignPacks([design],{},[{id:'a',designTags:[high,low]}]),/Conflicting/);
  const memberWith=tag=>({id:tag.ref,designTags:[tag]});
  validateDesignPacks([design],{},[{id:'a',designTags:[high],members:[memberWith(high)]}]);
  assert.throws(()=>validateDesignPacks([design],{},[{id:'a',designTags:[high],members:[memberWith(low)]}]),/Conflicting/);
  assert.throws(()=>validateDesignPacks([design],{},[{id:'a',members:[memberWith(high),memberWith(low)]}]),/Conflicting/);
});

test('attaching a menu leaves selections empty and rejects stale or ungrounded building tags',()=>{
  const record=cityRecord(),map={revision:'old',mapMeta:{city:record.city},parcels:[{
    id:'lot',members:[{id:'a',buildingId:'house-a'},{id:'b',buildingId:'house-b',designTags:[]}]
  }]};
  const opts={snapshot:map,cityCatalog:record,expectedRevision:'old',nextRevision:'next'};
  const draft=attachPresets(opts),[city,design]=draft.designPresets;
  assert.deepEqual(attachPresets({...opts,snapshot:{revision:'old',rows:[]}}).mapMeta,{city:record.city});
  assert.deepEqual(map.parcels,draft.parcels);
  assert.equal(map.designPresets,undefined);
  const [a,b]=draft.parcels[0].members;
  a.designTags=[{ref:city.id+'@'+city.version+'/type-4',reason:'本栋临靠泊岸线',source:'本栋测绘说明'},
    {ref:design.id+'@'+design.version+'/adaptive-reuse',reason:'本栋沿用旧壳',source:'本栋改造图'}];
  validateDesignPacks(draft.designPresets,draft.mapMeta,draft.parcels);
  assert.deepEqual(b.designTags,[]);
  a.designTags[0].source='';
  assert.throws(()=>validateDesignPacks(draft.designPresets,draft.mapMeta,draft.parcels),/object evidence/);
  a.designTags[0].source='本栋测绘说明';
  assert.throws(()=>attachPresets({...opts,snapshot:draft,expectedRevision:'next',nextRevision:'third',cityCatalog:{...record,version:'2'}}),/Unknown preset term/);
  const changed=structuredClone(record);changed.terms[4].basis='同版词义被替换';
  assert.throws(()=>attachPresets({...opts,snapshot:draft,expectedRevision:'next',nextRevision:'third',cityCatalog:changed}),/different catalog record/);
});

test('CLI and MCP import the same versioned record without overwriting files or selecting terms',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'map-preset-cli-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const record=cityRecord(),map={revision:'base',mapMeta:{city:record.city},rows:[{id:'pending'}]};
  const input=path.join(dir,'map.json'),catalog=path.join(dir,'city.json'),output=path.join(dir,'next.json');
  fs.writeFileSync(catalog,JSON.stringify(record));fs.writeFileSync(input,JSON.stringify(map));
  const cli=fileURLToPath(new URL('../bin/cli.js',import.meta.url));
  const list=spawnSync(process.execPath,[cli,'preset_packs','--city-catalog',catalog],{encoding:'utf8'});
  assert.equal(list.status,0,list.stderr);
  const args=[cli,'attach_presets','--input',input,'--city-catalog',catalog,'--expected-revision','base','--next-revision','next','--out',output];
  const attached=spawnSync(process.execPath,args,{encoding:'utf8'});assert.equal(attached.status,0,attached.stderr);
  const bytes=fs.readFileSync(output,'utf8'),draft=JSON.parse(bytes);
  assert.deepEqual(draft.rows,map.rows);
  assert.deepEqual(draft.designPresets,JSON.parse(list.stdout).designPresets);
  const collision=spawnSync(process.execPath,args,{encoding:'utf8'});assert.notEqual(collision.status,0);
  assert.equal(fs.readFileSync(output,'utf8'),bytes);
  const call={jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'attach_presets',arguments:{
    snapshot:map,cityCatalog:record,expectedRevision:'base',nextRevision:'next'
  }}};
  const mcp=fileURLToPath(new URL('../bin/mcp.js',import.meta.url));
  const reply=spawnSync(process.execPath,[mcp],{input:JSON.stringify(call)+'\n',encoding:'utf8'});
  assert.equal(reply.status,0,reply.stderr);
  assert.deepEqual(JSON.parse(JSON.parse(reply.stdout).result.content[0].text),draft);
});
