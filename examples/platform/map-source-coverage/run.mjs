export function evaluate(context,runId,actor){
  const records=context.objects.map(p=>{
    const study=p.classification??{},sources=new Map((study.sources??[]).filter(s=>s.title&&s.note&&(s.url||s.citation)).map(s=>[s.id,s]));
    const axes=['category','space','design'].filter(key=>{
      const claim=study.axes?.[key];return claim?.reason&&claim.sourceIds?.length&&claim.sourceIds.every(id=>sources.has(id));
    });
    const cited=new Set(axes.flatMap(key=>study.axes[key].sourceIds));
    return {parcelId:p.id,key:'citedAxes',value:axes.length,reason:'检查大类、空间、设计三项的理由与引用，已关联资料 '+axes.length+' 项。',
      source:[...cited].map(id=>sources.get(id).url??sources.get(id).citation).join(' | ')||('当前对象 '+p.id+' 的分类记录')};
  });
  return {schema:'map-edit-assist.skill-result/1',runId,actor,binding:context.binding,records};
}
