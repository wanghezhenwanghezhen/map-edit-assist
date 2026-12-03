import {mapHeading} from './design-presets.js';
import fs from 'node:fs';
import {footprint} from './geometry.js';
import {normalizeParcelClassification} from './classification-orientation.js';
const source=name=>fs.readFileSync(new URL(name,import.meta.url));
function thumbRings(p){
  const buildings=p.members.filter(m=>m.role==='building'&&m.rings?.[0]?.length>=3);
  if(buildings.length)return buildings.map(m=>m.rings[0].map(([x,y])=>[x,y]));
  return p.boundaryRing?.length?[p.boundaryRing]:p.rect?[footprint(p.rect).map(([x,y])=>[x,y])]:[];
}
export function webDelivery(scene,sceneHash,state,entries,baseFile){
  const identity={mapId:scene.mapId,revision:scene.revision,sceneHash};
  const items=scene.parcels.map(p=>{
    const c=normalizeParcelClassification(p.classification);
    return {id:p.id,no:p.no??p.id,name:p.name,class:c.category,space:c.space,
    design:c.design,designAux:c.aux,designDetail:c.designDetail,designSubtype:c.designSubtype,designAuxSubtypes:c.auxSubtypes,
    designSecondary:c.secondary,designInfluences:c.influences,classificationVersion:scene.profileVersion,planningAction:p.planningAction,
    rect:p.rect,placement:p.placement??(p.rect?'supplied':'unplaced'),sourceParcelId:p.sourceParcelId,templateId:p.templateId,
    rings:thumbRings(p)};
  });
  const base=baseFile?JSON.parse(fs.readFileSync(baseFile,'utf8').replace(/^\uFEFF/,'')):{};
  const catalog={profiles:base.profiles??{stages:[],types:[]},skills:base.skills??[],skillRevision:base.skillRevision??'',contracts:base.contracts??[],
    mapId:scene.mapId,title:mapHeading(scene).title,revision:scene.sourcePlanHash??state.inputsHash,mapRevision:scene.revision,sceneHash,parcels:items.filter(p=>p.rect)};
  const descriptor={schema:'map-edit-assist.web/1',...identity,title:catalog.title,planSha256:catalog.revision,units:scene.units,scope:state.scope,
    preview:'map-edit/report.html',catalog:'map-edit/catalog.json',manifest:'manifest.json',model:'massing/city.glb',scene:'massing/scene.json',inventory:'inventory/inventory.json',
    modules:['city','atlas','rules','workflow','evidence'],parcels:items.map(({id,no,name,placement})=>({id,no,name,placement})),
    analyses:entries.filter(f=>f.stage.startsWith('analyze/')&&f.file.endsWith('result.json')).map(f=>({kind:f.stage.split('/')[1],result:f.file,image:entries.find(i=>i.stage===f.stage&&i.file.endsWith('.png'))?.file}))};
  return {'map.json':JSON.stringify(descriptor),'map-edit/catalog.json':JSON.stringify(catalog),'embed.mjs':source('host-embed.mjs'),'index.html':source('host-example.html')};
}
