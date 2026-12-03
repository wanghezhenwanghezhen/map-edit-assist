import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {CITY_CATALOG_SCHEMA,PREVIOUS_CITY_SCHEMA,validateDesignPacks} from './design-presets.js';
import {stable} from './files.js';

const designHistoryFile=new URL('./design-history-v1.json',import.meta.url);
const designHistory=JSON.parse(fs.readFileSync(designHistoryFile,'utf8'));
const designSupplement=JSON.parse(fs.readFileSync(new URL('./design-supplement-v1.json',import.meta.url),'utf8'));

function readCatalog(input){
  if(typeof input!=='string')return input;
  let file=input;
  if(fs.statSync(input).isDirectory()){
    const skillCatalog=path.join(input,'catalog','cities.json');
    file=fs.existsSync(skillCatalog)?skillCatalog:path.join(input,'cities.json');
  }
  return JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
}

function cityRecord(input,city){
  const catalog=readCatalog(input);
  if(!catalog||typeof catalog!=='object')throw Error('Supply a Skill directory, city catalog or city record');
  if(!Array.isArray(catalog)){
    if(city&&city!==catalog.city)throw Error('City preset must match requested city');
    return catalog;
  }
  if(!city)throw Error('Choose a city when using the full catalog');
  const matches=catalog.filter(record=>record?.city===city);
  if(matches.length!==1)throw Error('Expected one catalog record for city '+city+', found '+matches.length);
  return matches[0];
}

function verifyDesignMethods(methods,palette){
  const mismatch=()=>{throw Error('City catalog design methods differ from '+palette.id+'@'+palette.version);};
  if(!Array.isArray(methods)||methods.length!==palette.terms.length)mismatch();
  for(const [i,method] of methods.entries()){
    const original=palette.terms[i];
    if(typeof method==='string'){
      if(method!==original.label)mismatch();
      continue;
    }
    if(!method||(method.keyword??method.label)!==original.label)mismatch();
    const fields=['id','definition','guidance','sourceIds'];
    if(palette===designSupplement)fields.push('dimension','applicableEntityKinds','conflictsWith','notes');
    for(const key of fields){
      if(method[key]!==undefined&&stable(method[key])!==stable(original[key]))mismatch();
    }
    if(method.notes?.control_effect!==undefined&&method.notes.control_effect!==original.guidance)mismatch();
  }
}

export function loadCityPresetPacks({cityCatalog,city}){
  const record=cityRecord(cityCatalog,city);
  if(![CITY_CATALOG_SCHEMA,PREVIOUS_CITY_SCHEMA].includes(record.schema))throw Error('Expected '+CITY_CATALOG_SCHEMA+' or '+PREVIOUS_CITY_SCHEMA+'; found '+String(record.schema));
  if(typeof record.city!=='string'||!record.city.trim()||!Array.isArray(record.terms)||!Array.isArray(record.sources))throw Error('Incomplete city catalog record');
  const palette=record.schema===CITY_CATALOG_SCHEMA?designSupplement:designHistory;
  if(record.methods!==undefined||record.schema===CITY_CATALOG_SCHEMA)verifyDesignMethods(record.methods,palette);
  // Encode the original city name losslessly for catalogs without their own pack ID.
  const id=record.id??'city-u'+Array.from(record.city,c=>c.codePointAt(0).toString(16)).join('-');
  const mapped={
    id,version:record.version,kind:'city',city:record.city,title:record.city+'城市特色',
    provenance:{schema:record.schema,version:record.version,city:record.city,rulesSha256:record.rulesSha256,
      ...(record.region?{region:record.region}:{}),...(record.group?{group:record.group}:{}),
      recordSha256:createHash('sha256').update(stable(record)).digest('hex')},
    sources:structuredClone(record.sources),
    terms:record.terms.map(term=>({
      ...structuredClone(term),label:term.keyword,
      definition:term.definition??term.basis,
      guidance:term.guidance??'按当前建筑或地块的实例证据选用，记录所指对象、部位和依据。',
      sourceIds:term.sourceIds??[]
    }))
  };
  if(Array.isArray(record.cityReferences))mapped.cityReferences=structuredClone(record.cityReferences);
  const designPresets=[mapped,structuredClone(palette)];
  validateDesignPacks(designPresets,{city:record.city});
  return {city:record.city,designPresets};
}
