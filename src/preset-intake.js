import fs from 'node:fs';
import {validateDesignPacks} from './design-presets.js';
const read=file=>JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
export function attachPresets(opt){
  const map=opt.snapshot??read(opt.input);
  if(!map?.revision||map.revision!==opt.expectedRevision||!opt.nextRevision?.trim()||opt.nextRevision===map.revision)throw Error('Provide matching expectedRevision and a new revision');
  const incoming=opt.packs??[].concat(opt.pack??[]).map(read);
  if(!Array.isArray(incoming)||!incoming.length||new Set(incoming.map(p=>p.kind)).size!==incoming.length)throw Error('Supply one pack per category');
  const designPresets=[...(map.designPresets??[]).filter(p=>!incoming.some(v=>v.kind===p.kind)),...incoming];
  const records=map.parcels??map.rows;
  if(!Array.isArray(records))throw Error('Supply a map or a candidate list');
  validateDesignPacks(designPresets,map.mapMeta,records);
  const draft=structuredClone({...map,designPresets,revision:opt.nextRevision});
  if(opt.out){fs.writeFileSync(opt.out,JSON.stringify(draft,null,2)+'\n',{flag:'wx'});return {out:opt.out,revision:draft.revision,packs:designPresets.map(p=>p.id+'@'+p.version)};}
  return draft;
}
