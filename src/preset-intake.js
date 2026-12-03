import fs from 'node:fs';
import {validateDesignPacks} from './design-presets.js';
import {loadCityPresetPacks} from './city-preset-adapter.js';
export {loadCityPresetPacks} from './city-preset-adapter.js';
const read=file=>JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
export function attachPresets(opt){
  const map=opt.snapshot??read(opt.input);
  if(!map?.revision||map.revision!==opt.expectedRevision||!opt.nextRevision?.trim()||opt.nextRevision===map.revision)throw Error('Provide matching expectedRevision and a new revision');
  if(opt.cityCatalog!==undefined&&(opt.packs!==undefined||opt.pack!==undefined))throw Error('Choose cityCatalog or explicit packs');
  if(opt.city!==undefined&&opt.cityCatalog===undefined)throw Error('city requires cityCatalog');
  if(opt.city&&map.mapMeta?.city&&opt.city!==map.mapMeta.city)throw Error('City preset must match mapMeta.city');
  const imported=opt.cityCatalog===undefined?undefined:loadCityPresetPacks({cityCatalog:opt.cityCatalog,city:opt.city??map.mapMeta?.city});
  const incoming=imported?.designPresets??opt.packs??[].concat(opt.pack??[]).map(read);
  if(!Array.isArray(incoming)||!incoming.length||new Set(incoming.map(p=>p.kind)).size!==incoming.length)throw Error('Supply one pack per category');
  const designPresets=[...(map.designPresets??[]).filter(p=>!incoming.some(v=>v.kind===p.kind)),...incoming];
  const records=map.parcels??map.rows;
  if(!Array.isArray(records))throw Error('Supply a map or a candidate list');
  const mapMeta=imported?{...map.mapMeta,city:imported.city}:map.mapMeta;
  validateDesignPacks(designPresets,mapMeta,records);
  for(const pack of incoming){
    const prior=map.designPresets?.find(p=>p.id===pack.id&&p.version===pack.version);
    if(!prior?.provenance?.recordSha256||prior.provenance.recordSha256===pack.provenance?.recordSha256)continue;
    const prefix=pack.id+'@'+pack.version+'/';
    const selected=records.some(row=>{
      const owners=[row,...(row.members??[])];
      return owners.some(owner=>owner.designTags?.some(tag=>tag.ref.startsWith(prefix)));
    });
    if(selected)throw Error('Selected city terms refer to a different catalog record at the same version: '+prefix);
  }
  const draft=structuredClone({...map,...(imported?{mapMeta}:{}),designPresets,revision:opt.nextRevision});
  if(opt.out){fs.writeFileSync(opt.out,JSON.stringify(draft,null,2)+'\n',{flag:'wx'});return {out:opt.out,revision:draft.revision,packs:designPresets.map(p=>p.id+'@'+p.version)};}
  return draft;
}
