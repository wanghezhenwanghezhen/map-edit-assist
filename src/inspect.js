import {withJob} from './files.js';
import {need} from './model.js';
// Read only artifacts indexed by the active version of this stage.
export function inspect(opt){return withJob(opt.job,false,(s,store)=>{
  need(s&&(!opt.revision||s.revision===opt.revision),'Inspection revision mismatch');
  const items=Object.values(s.active).filter(r=>r.stage===opt.stage&&(opt.id==null||r.id===opt.id));
  const refs=[...(opt.id==null?s.extras[opt.stage]??[]:[]),...items.flatMap(r=>r.artifacts)];
  const ref=refs.find(f=>f.sha256===opt.hash);
  need(ref&&items.length,'Unknown current artifact hash; use status first');
  const bytes=store.get(ref),result={revision:s.revision,stage:opt.stage,artifact:ref};
  if(ref.name.endsWith('.png'))return {...result,mimeType:'image/png',data:bytes.toString('base64')};
  if(ref.name.endsWith('.glb')){const doc=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)));
    return {...result,format:'glTF 2',units:doc.extras.units,nodes:doc.nodes.length,meshes:doc.meshes?.length??0,examples:doc.nodes.slice(0,10)};}
  if(ref.name.endsWith('.html'))return {...result,format:'offline HTML',open:ref.path};
  const value=JSON.parse(bytes);const field=opt.field??null;
  need(field===null||Object.hasOwn(value,field),'Unknown result field');
  const section=field===null?value:value[field],offset=Number(opt.offset??0),limit=Number(opt.limit??10);
  need(Number.isInteger(offset)&&offset>=0&&Number.isInteger(limit)&&limit>=1&&limit<=200,'Invalid pagination');
  if(Array.isArray(section))return {...result,field,total:section.length,offset,rows:section.slice(offset,offset+limit)};
  if(section&&typeof section==='object'&&field===null&&!opt.id)
    return {...result,fields:Object.fromEntries(Object.entries(section).map(([k,v])=>[k,Array.isArray(v)?{count:v.length}:v]))};
  return {...result,value:section};
});}

