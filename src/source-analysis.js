import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {validate,mass,need} from './model.js';
import {html,maps,png} from './output.js';
import {drawing} from './draw.js';
import {glb} from './glb.js';
import {kinds} from './geometry.js';

const hash = data => createHash('sha256').update(data).digest('hex');
const read = file => JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));

export function sourceAnalysis(opt){
  need(opt.input && opt.out,'Supply --input HANDOFF --out NEW_DIRECTORY');
  const data = fs.readFileSync(opt.input);
  const input = validate(JSON.parse(data.toString('utf8')));
  need(input.schema==='map-edit-assist.source/1' && input.stage==='candidate','Expected a source handoff');
  if(opt.expectedRevision)need(input.revision===opt.expectedRevision,'Input revision changed');
  const dest = path.resolve(opt.out);
  need(!fs.existsSync(dest),'Output exists; choose a new directory');
  const evidence = opt.claims ? read(opt.claims) : null;
  if(evidence){
    need(evidence.revision===input.revision && Array.isArray(evidence.records),'Evidence revision or records mismatch');
    for(const fact of evidence.records){
      const row=input.parcels.find(r=>r.id===fact.entityId);
      need(row && typeof fact.field==='string' && typeof fact.value==='string' && fact.value.trim() &&
        /^https:\/\//.test(fact.url) && fact.quote && fact.reviewer,'Expected a reviewed, sourced observation on this map');
      (row.facts??=[]).push({...fact,status:'confirmed'});
      if(fact.field==='height' && fact.scope==='whole-building'){
        const value=Number(fact.value);
        need(Number.isFinite(value)&&value>0&&fact.unit==='m'&&input.units.vertical==='m','Expected a positive metric whole-building height');
        need(row.height==null||['unknown','design.placeholder','inferred.levels'].includes(row.heightSource)||Math.abs(row.height-value)<0.001,'Conflicting height observation');
        row.height=value;row.heightSource='reviewed.source';
        for(const m of row.members){
          m.height=value;m.heightSource='reviewed.source';
          if(m.rings?.length===2)m.rings[1]=m.rings[0].map(([x,y,z])=>[x,y,z+value]);
          else if(m.outlineXY)m.rings=[0,value].map(z=>m.outlineXY.map(([x,y])=>[x,y,z]));
        }
      }
      if(fact.field==='use' && fact.scope==='whole-building'){
        need(!row.use||row.use===fact.value,'Conflicting function claim');
        row.use=fact.value;
      }
    }
  }
  const inventory=input.parcels.map(p=>({...p,facts:p.facts??[],gaps:[
    ...(p.name===p.id?['object name']:[]),
    ...(['unknown','design.placeholder','inferred.levels'].includes(p.heightSource)?['verified height']:[]),
    ...(!p.use?['function']:[])
  ]}));
  const scene={...input,parcels:inventory.map(p=>mass(p,input.units))};
  if(input.source.format==='osm'){
    const entryByPosition=new Map();
    const key=([x,y])=>x.toFixed(4)+','+y.toFixed(4);
    for(const [id,node] of Object.entries(input.source.points)){
      if(node.tags.entrance && !['no','emergency','exit'].includes(node.tags.entrance))
        entryByPosition.set(key(node.xy),id);
    }
    for(const p of scene.parcels){
      const polygons=p.geometry.type==='Polygon'?[p.geometry.coordinates]:p.geometry.coordinates;
      p.entranceNodes=[...new Set(polygons.flat(2).map(v=>entryByPosition.get(key(v))).filter(Boolean))];
    }
  }
  scene.viewStatus='draft';
  const view={mode:'orbit',camera:{azimuth:45,elevation:32}};
  const binary=glb(scene);
  fs.mkdirSync(path.dirname(dest),{recursive:true});
  const tmp=fs.mkdtempSync(path.join(path.dirname(dest),'.analysis-'));
  const files={};
  function write(name,value){
    const bytes=typeof value==='string'||Buffer.isBuffer(value)?value:JSON.stringify(value,null,2);
    fs.writeFileSync(path.join(tmp,name),bytes);files[name]=hash(bytes);
  }
  try{
    const reports={};
    const questions=inventory.map(p=>({
      id:p.id,revision:input.revision,source:p.sourceRef??input.source.sha256,
      prelayout:p.gaps.filter(g=>g==='object name'||g==='function').map(field=>({field,question:'依据已有地图记录核对 '+p.name+' 的 '+field+'；记录来源并保留歧义。'})),
      postlayout:p.gaps.includes('verified height')?[{field:'height',question:'核实 '+p.name+' 的高度、单位、起止位置及适用构件。未查到请保留未知。'}]:[],
      facts:p.facts
    }));
    write('research-queue.json',questions);
    write('inventory.json',inventory);write('scene.glb',binary);
    write('plan.png',png(drawing(scene,{...view,mode:'plan'})));
    write('massing.png',png(drawing(scene,view)));
    write('preview.html',html(scene,binary,view,inventory,null,hash(binary),['候选灰模 · 尺寸来源见制作单']));
    for(const kind of kinds){
      const {report,image,checks}=maps(kind,scene,view);
      if(kind==='roofElevation'||kind==='occlusion'){
        report.heightCaveats=inventory.filter(p=>['design.placeholder','inferred.levels'].includes(p.heightSource)).map(p=>p.id);
      }
      write(kind+'.json',{...report,status:'draft',checks});write(kind+'.png',image);
      reports[kind]={rows:report.rows?.length??0,gaps:report.gaps.length};
    }
    const manifest={schema:'map-edit-assist.source-analysis/1',status:'draft',mapId:input.mapId,
      revision:input.revision,inputSha256:hash(data),sourceSha256:input.source.sha256,
      attribution:input.source.attribution,units:input.units,objects:inventory.length,
      heightSources:inventory.reduce((a,p)=>({...a,[p.heightSource]:(a[p.heightSource]??0)+1}),{}),
      pending:inventory.filter(p=>p.gaps.length).length,sourceIssues:input.source.issues,layout:input.layout,
      evidenceSha256:opt.claims?hash(fs.readFileSync(opt.claims)):null,reports,files:{...files}};
    write('manifest.json',manifest);
    fs.renameSync(tmp,dest);
    return {out:dest,objects:inventory.length,status:manifest.status,revision:input.revision,reports};
  }finally{if(fs.existsSync(tmp))fs.rmSync(tmp,{recursive:true,force:true});}
}
