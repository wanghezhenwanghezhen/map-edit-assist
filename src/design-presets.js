const textValue=v=>typeof v==='string'&&v.trim().length>0;
const identifier=v=>textValue(v)&&/^[a-z][a-z0-9-]*$/.test(v);
function requireValue(condition,message){if(!condition)throw Error(message);}
function distinct(list,key){return new Set(list.map(v=>v?.[key])).size===list.length;}
export function validateDesignPacks(packs=[],meta={},parcels=[]){
  requireValue(Array.isArray(packs)&&distinct(packs,'id')&&distinct(packs,'kind'),'Use at most one city and one design pack per map');
  const terms=new Set();
  for(const p of packs){
    requireValue(identifier(p.id)&&textValue(p.version)&&textValue(p.title)&&['design','city'].includes(p.kind),'Invalid design preset identity');
    requireValue(p.kind!=='city'||(textValue(p.city)&&p.city===meta.city),'City preset must match mapMeta.city');
    requireValue(Array.isArray(p.sources)&&p.sources.length&&distinct(p.sources,'id')&&p.sources.every(s=>textValue(s.id)&&textValue(s.title)&&/^https?:\/\//.test(s.url)),'Invalid preset sources');
    const sources=new Set(p.sources.map(s=>s.id));
    requireValue(Array.isArray(p.terms)&&p.terms.length===20&&distinct(p.terms,'id')&&distinct(p.terms,'label'),'Each preset needs 20 distinct terms');
    for(const t of p.terms){
      requireValue(identifier(t.id)&&[t.label,t.definition,t.guidance].every(textValue)&&Array.isArray(t.sourceIds)&&t.sourceIds.length&&t.sourceIds.every(id=>sources.has(id)),'Missing definition, generation guidance or sources: '+t.id);
      terms.add(p.id+'@'+p.version+'/'+t.id);
    }
  }
  for(const row of parcels){
    const refs=row.designTags??[];requireValue(Array.isArray(refs)&&distinct(refs,'ref'),'Invalid designTags on '+row.id);
    for(const t of refs)requireValue(terms.has(t.ref)&&textValue(t.reason)&&textValue(t.source),'Unknown preset term or missing object evidence on '+row.id);
  }
}
export function mapHeading(scene){
  const m=scene.mapMeta??{},sample=m.example===true,city=m.city?.trim();
  const place=city?(city.endsWith('市')?city:city+'市')+'地图':(scene.title??scene.mapId);
  const title='地图编辑辅助工具·'+(sample?'使用示意·':'')+place+(sample&&m.partial?'（局部）':'');
  const buildings=new Set();let unresolved=false;
  for(const p of scene.parcels){
    const members=(p.members??[]).filter(m=>m.role==='building');
    if(!members.length&&p.planningAction==='building'&&!p.host)unresolved=true;
    for(const member of members){if(member.buildingId)buildings.add(member.buildingId);else unresolved=true;}
  }
  const count=unresolved?(buildings.size?'已识别 '+buildings.size+' 栋，另有待核':'建筑数待核'):buildings.size+' 栋建筑';
  const date=m.updatedAt??'时间待补';
  const subtitle=['Map Edit Assist',...(sample?['Example']:[]),scene.parcels.length+' 个地块',count,date].join(' · ');
  return {title,subtitle};
}
