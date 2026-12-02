// The axes describe one object at equal rank. Evaluation order controls the research questions.
export const axisOrder = ['category', 'space', 'design'];
export const axisNames = {category:'建筑类别', space:'空间构成', design:'设计取向'};
const defaultVocabulary = {
  category:['地标建筑','商店建筑','居民区','装饰建筑','公共景观'],
  space:['单体','联体','建筑组团','院落组群','街区','室外场地'],
  design:['古建','折衷主义设计／改造','现代性建筑','参数化设计','自然景观']
};
export function classificationVocabulary(overrides={}){
  return Object.fromEntries(axisOrder.map(axis=>{
    const values=overrides?.[axis];
    return [axis,Array.isArray(values)&&values.length?[...values]:[...defaultVocabulary[axis]]];
  }));
}
export const questions = {
  category:'核对同名对象、地点、范围和实际用途。地标角色另查现实中的识别或导航依据。',
  space:'在第一项确定的对象范围内查总平面、楼栋关系、院落与入口。',
  design:'对照前两项确定的实体和部位，核对建造、改造年代、设计方与构成特征，区分主取向、细分、辅助取向与影响元素。'
};
const words = x => typeof x === 'string' && x.trim() !== '';
export function sourceUsable(s) {
  if(!s || !words(s.id) || !words(s.title) || !words(s.note)) return false;
  if(!s.url) return words(s.citation);
  try { const u=new URL(s.url); return ['http:','https:'].includes(u.protocol)&&!u.username&&!u.password; } catch {return false;}
}
function basis(claim, sources) {
  return words(claim?.reason) && Array.isArray(claim.sourceIds) && claim.sourceIds.length>0 &&
    claim.sourceIds.every(id=>sources.has(id));
}
export function checkAxis(axis,claim,sources,vocabulary={}) {
  if(!words(claim?.value)||['unknown','待核','未知'].includes(claim.value))return '缺少已核对的分类结论';
  if(!basis(claim,sources))return '需要本项判断理由及可定位的现实资料';
  if(vocabulary[axis]?.length&&!vocabulary[axis].includes(claim.value))return '结论超出本项目配置的词表';
  if(axis==='category'&&/地标|landmark/i.test(claim.value)){
    const role=claim.landmarkRole;
    if(!words(role?.scope)||!basis(role,sources))return '地标需补充识别范围及该对象被用作参照的证据';
  }
  if(axis==='design'){
    if(claim.detail!=null&&(!words(claim.detail)||claim.detail===claim.value))return '主取向细分需具体说明该取向';
    const seen=new Set([claim.value,claim.detail].filter(Boolean));
    for(const field of ['secondary','influences']){
      const values=claim[field]??[];
      if(!Array.isArray(values))return '辅助取向与影响元素分别使用列表';
      for(const v of values){
        if(!words(v?.value)||!words(v.part)||!basis(v,sources))return '每条辅助取向或影响元素均需注明部位、依据和来源';
        if(seen.has(v.value)||seen.has(v.detail))return '主取向、细分、辅助取向和影响元素出现重复';
        if(field==='secondary'&&vocabulary.design?.length&&!vocabulary.design.includes(v.value))return '辅助取向与主取向使用同一设计词表';
        if(field==='secondary'&&v.detail===v.value)return '辅助取向的细分与上级重复';
        seen.add(v.value);if(v.detail)seen.add(v.detail);
      }
    }
  }
  return null;
}
export function assess(row) {
  const study=row.study??{},sources=Array.isArray(study.sources)?study.sources:[];
  const refs=new Set(sources.filter(sourceUsable).map(s=>s.id));
  const axes={},pending=[],gaps=[];
  const identity=study.subject===row.subject&&words(study.researcher)&&sources.every(sourceUsable)&&refs.size===sources.length;
  for(const axis of axisOrder){
    const h=row.human?.[axis],model=study.axes?.[axis];
    const error=identity?checkAxis(axis,model,refs,row.vocabulary):'待核对象身份、研究者和资料出处';
    if(h){
      axes[axis]={...h.claim,value:h.defer?'unknown':h.claim.value,status:h.defer?'human_deferred':'human',reason:h.reason,reviewer:h.reviewer,reference:h.reference};
      if(h.defer)gaps.push(axis);
    }else if(error){
      axes[axis]={value:'unknown',status:'unresolved',reason:study.uncertainty?.[axis]??error,candidate:model?.value??row.hints?.[axis]};
      pending.push(axis);gaps.push(axis);
    }else axes[axis]={...model,status:'supported'};
    axes[axis].preceding=axisOrder.slice(0,axisOrder.indexOf(axis)).map(key=>({axis:key,value:axes[key].value,status:axes[key].status}));
  }
  const design=axes.design;
  return {id:row.id,name:row.name,subject:row.subject,axes,sources:sources.filter(sourceUsable),searches:row.searches??[],researcher:study.researcher??null,
    pending,gaps,hints:row.hints,vocabulary:row.vocabulary,
    classification:{category:axes.category.value,space:axes.space.value,design:design.value,designDetail:design.detail??null,
      aux:(design.secondary??[]).map(v=>v.value),secondary:design.secondary??[],influences:design.influences??[]}};
}
export function hints(p,profile={}){
  const c=p.classification??{},defaults={...profile.defaults,...profile.byUse?.[p.use]};
  function tag(k){const v=c[k]??defaults[k];return profile.aliases?.[k]?.[v]??v;}
  return {category:tag('category'),space:tag('space'),design:tag('design'),aux:c.aux??defaults.aux??[]};
}
