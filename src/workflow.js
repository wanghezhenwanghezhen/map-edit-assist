import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {classify,research,inventory,mass,validate,VERSION,stages,modes,need} from './model.js';
import {kinds} from './geometry.js';
import {mapHeading} from './design-presets.js';
import {drawing} from './draw.js';
import {withJob,sha,stable} from './files.js';
import {glb} from './glb.js';
import {html,maps,png} from './output.js';
import {evidence} from './evidence.js';
import {prepareBoard,batch,boardSummary} from './classification-job.js';
import {classificationVocabulary} from './classification.js';
import {reviewPage} from './classification-page.js';
import {webDelivery} from './web-delivery.js';
import {notesThrough} from './platform-skills.js';
const sign=x=>sha(stable(x)),time=()=>new Date().toISOString(),json=x=>Buffer.from(JSON.stringify(x));
const sourceDir=new URL('./',import.meta.url);
const buildHash=sign(fs.readdirSync(sourceDir).sort().map(name=>[name,sha(fs.readFileSync(new URL(name,sourceDir)))]));
const accepted=r=>r?.decision==='approve',key=(stage,id)=>JSON.stringify([stage,id??null]);
function group(state,stage){
  const rows=Object.values(state.active).filter(r=>r.stage===stage);
  const attachments=state.extras[stage]??[];
  return {stage,count:rows.length,artifactHash:sign([rows.map(r=>r.artifactHash),attachments]),
    state:!rows.length?'pending':stage==='classify'&&state.board&&state.boardState!=='ready'?state.boardState:rows.some(r=>r.decision==='revise')?'revision_requested':rows.some(r=>r.decision==='defer')?'deferred':
      rows.some(r=>!accepted(r)&&r.requiredActor==='human')?'awaiting_review':rows.some(r=>!accepted(r))?'awaiting_agent_review':rows.some(r=>r.gaps?.length)?'partial':'approved',
    requiredActors:[...new Set(rows.filter(r=>!accepted(r)).map(r=>r.requiredActor))],
    approved:rows.filter(accepted).length,missing:rows.reduce((n,r)=>n+(r.gaps?.length??0),0),artifacts:[...attachments,...(rows.length===1?rows[0].artifacts:[])]};
}
function summary(s){
  const groups=Object.fromEntries([...new Set([...stages.slice(0,-1),...Object.values(s.active).map(r=>r.stage)])].map(n=>[n,group(s,n)]));
  return {jobId:s.jobId,mapId:s.mapId,revision:s.revision,inputsHash:s.inputsHash,profileVersion:s.profileVersion,toolVersion:VERSION,scope:s.scope,
    buildHash:s.buildHash,groups,evidence:s.evidence,classificationReview:boardSummary(s),events:s.history.length};
}
function record(s,store,stage,id,input,mode,produce){
  const signature=sign([VERSION,buildHash,s.profileVersion,s.profileHash,stage,id,input]),slot=key(stage,id);
  let r=s.cache[signature];
  if(!r){
    const {value,files=[],gaps=[],holds=[],checks=[]}=produce();
    const refs=[...(value===undefined?[]:[store.put(id==null?'result.json':'parcel.json',json(value))]),...files.map(([name,data])=>store.put(name,data))];
    const artifactHash=sign([signature,refs.map(v=>[v.name,v.sha256])]);
    r={stage,id,signature,artifactHash,artifacts:refs,gaps,holds,checks,computedRevision:s.revision,decision:null};s.cache[signature]=r;
  }
  const requiredActor=r.holds.length||mode==='manual'?'human':mode==='ai_managed'?'agent':'rule';
  if(r.requiredActor!==requiredActor&&r.actorType!==requiredActor)r={...r,decision:null,reviewer:null,actorType:null,evidence:[],reason:null};
  Object.assign(r,{mode,requiredActor});s.cache[signature]=r;
  if(!r.decision&&requiredActor==='rule'){
    Object.assign(r,{decision:'approve',actorType:'rule',reviewer:'geometry-and-schema-checks',reason:r.checks.join(' / '),
      evidence:[{artifactSha256:r.artifacts[0].sha256,finding:r.checks.join(' / ')}]});
    s.history.push({at:time(),revision:s.revision,stage,id,artifactHash:r.artifactHash,decision:r.decision,actorType:r.actorType,reviewer:r.reviewer,reason:r.reason,evidence:r.evidence,mode});
  }
  s.active[slot]=r;return r;
}

function modeFor(input,stage,opt){return input.review?.stageOverrides?.[stage]??input.review?.stageOverrides?.[stage.split('/')[0]]??opt.mode??input.review?.default??'manual';}
function selectView(input,opt,ids){
  const v={mode:'orbit',camera:{azimuth:45,elevation:32,...input.camera},...(input.view??{}),...(opt.view??{})};
  v.camera={azimuth:45,elevation:32,...input.camera,...input.view?.camera,...opt.view?.camera};
  need(['plan','orbit'].includes(v.mode)&&['function','style','combined'].includes(v.zoneMode??'function'),'Invalid view mode');
  need(Object.values(v.camera).every(Number.isFinite)&&v.camera.elevation>0&&v.camera.elevation<=90,'Invalid camera');
  need(v.samplesPerUnit==null||Number.isFinite(v.samplesPerUnit)&&v.samplesPerUnit>0,'Invalid sample rate');
  if(v.visible)need(Array.isArray(v.visible)&&v.visible.every(x=>ids.has(x)),'Unknown visible parcel');
  return v;
}
export async function run(opt){
  need(opt.input&&opt.job,'run requires input and job');
  const original=validate(JSON.parse(fs.readFileSync(opt.input,'utf8').replace(/^\uFEFF/,''))),scope=opt.parcels?[...new Set(opt.parcels)].sort():null;
  const input={...original,parcels:scope?original.parcels.filter(p=>scope.includes(p.id)):original.parcels};
  need(!scope||scope.length===input.parcels.length&&scope.length>0,'Unknown or empty parcel scope');
  const ids=new Set(input.parcels.map(p=>p.id)), view=selectView(input,opt,ids);
  const end=stages.indexOf(opt.until??'analyze');need(end>=0,'Unknown stage');
  need(!opt.mode||modes.includes(opt.mode),'Invalid review mode');
  const analyses=opt.analyses??input.analyses??kinds;need(Array.isArray(analyses)&&analyses.every(k=>kinds.includes(k)),'Unknown analysis');
  const inputHash=sign(original);
  let result={result:{},receipts:[]};
  if(end>=1&&input.parcels.some(p=>p.providers?.length)){
    const gate=await run({...opt,until:'classify',resumeUntil:opt.until??'analyze'});
    if(!['approved','partial'].includes(gate.groups.classify.state))return gate;
    if(opt.expectedRevision!==undefined)opt={...opt,expectedRevision:input.revision};
    const cached=withJob(opt.job,false,s=>s.providerCache);
    if(!opt.refreshEvidence&&cached?.inputHash===inputHash&&cached.online===!!opt.online)result=cached.result;
    else result=await evidence(input,opt.input,opt.online===true);
  }
  return withJob(opt.job,true,(previous,store)=>{
    const s=previous??{jobId:crypto.randomUUID(),mapId:input.mapId,scope,cache:{},history:[]};
    need(s.mapId===input.mapId&&stable(s.scope)===stable(scope),'Use a separate job for a different map or parcel scope');
    const trustedKeys=input.review?.trustedHumanKeys??{};
    if(s.trustedHumanKeys!==undefined)need(stable(trustedKeys)===stable(s.trustedHumanKeys),'Human verification keys are pinned to this job');
    s.trustedHumanKeys=trustedKeys;
    if(opt.expectedRevision!=null)need(s.revision===opt.expectedRevision,'Baseline conflict: expected '+opt.expectedRevision+', current '+s.revision);
    if(previous&&s.inputsHash!==inputHash){
      need(s.revision!==input.revision,'Input changed under existing revision '+s.revision);
      need(opt.expectedRevision===s.revision,'Supply expectedRevision '+s.revision+' to replace baseline');
    }
    const prior=s.active??{},priorExtras=s.extras??{},same=s.inputsHash===inputHash,previousBuild=s.buildHash;
    Object.assign(s,{revision:input.revision,inputsHash:inputHash,buildHash,profileVersion:input.profileVersion,profileHash:sign(input.profile??{}),active:{},extras:{},evidence:result.receipts});
    if(end>=1&&input.parcels.some(p=>p.providers?.length))s.providerCache={inputHash,online:!!opt.online,result};
    s.resumeRequest={input:path.resolve(opt.input),job:path.resolve(opt.job),mode:opt.mode,until:opt.resumeUntil??opt.until,
      parcels:opt.parcels,analyses:opt.analyses,online:opt.online,view:opt.view};
    const registry=input.informationSkills??[];
    const annotations=(p,stage)=>notesThrough(p,registry,stage);
    prepareBoard(s,input,new Map(input.parcels.map(p=>[p.id,annotations(p,'classify')])));
    const board=batch(s),findings=new Map(board.rows.map(r=>[r.id,r]));s.boardState=board.state;
    const context=new Map(input.parcels.map(p=>[p.id,{}]));
    let scene,model;
    for(let index=0;index<=Math.min(end,3);index++){
      const stage=stages[index],refs=[];
      for(const p of input.parcels){const c=context.get(p.id);
        const producers=[
          ()=>classify(p,input.profile,findings.get(p.id)),()=>research(p,c.classify,result.result[p.id]??[]),
          ()=>inventory(p,c.classify,c.research),()=>mass(c.inventory,input.units)];
        const value=producers[index](),notes=annotations(p,stage);
        if(notes.length)value.skillNotes=notes;
        const holds=stage==='classify'&&findings.get(p.id).pending.length?['classification evidence pending']:stage==='research'?[...(value.conflicts.length?['conflicting confirmed facts']:[]),...value.requiresHuman]:[];
        const r=record(s,store,stage,p.id,[value,index>0?c.last.artifactHash:null,stage==='massing'?input.units:null],modeFor(input,stage,opt),()=>({
          value,gaps:value.gaps??[],holds,checks:[stage==='classify'?'unique parcel ID and three classification axes':stage==='research'?'source status, scope and conflict check':stage==='inventory'?'members, roles, facts and missing dimensions recorded':'finite geometry, declared axes and roles checked']}));
        c[stage]=value;c.last=r;refs.push(r);
      }
      const rows=[...context.values()].map(c=>c[stage]);
      s.extras[stage]=[store.put(stage+'.json',json(rows))];
      if(stage==='classify')s.extras[stage].push(store.put('classification-review.html',reviewPage(board)));
      if(stage==='massing'){
        scene={mapId:input.mapId,vocabulary:classificationVocabulary(input.profile?.vocabulary),mapMeta:input.mapMeta,designPresets:input.designPresets,title:input.title,description:input.description,revision:input.revision,sourcePlanHash:input.sourcePlanHash,sourceDigests:input.sourceDigests,profileVersion:input.profileVersion,units:input.units,camera:input.camera,parcels:rows,roads:input.roads??[],sites:input.sites??[]};
        model=glb(scene);s.extras[stage].push(store.put('scene.json',json(scene)),store.put('city.glb',model));
      }
      if((stage==='classify'&&board.state!=='ready')||!refs.every(accepted)){store.save(s);return summary(s);}
    }
    if(end>=4){
      const refs=s.extras.massing,taskRef=s.extras.inventory[0];
      const previewView=selectView(input,{},ids);
      const previewNotes=input.parcels.flatMap(p=>annotations(p,'preview').filter(n=>n.stage==='preview').map(n=>({parcelId:p.id,...n})));
      const preview=record(s,store,'preview',null,[refs.map(v=>v.sha256),taskRef.sha256,previewView,previewNotes],modeFor(input,'preview',opt),()=>({
        files:[['view.json',json(previewNotes.length?{...previewView,skillNotes:previewNotes}:previewView)],['preview.html',Buffer.from(html(scene,model,previewView,[...context.values()].map(c=>c.inventory),board,refs.find(f=>f.name==='scene.json').sha256,previewNotes))],['camera.png',png(drawing(scene,previewView))]],
        checks:['offline HTML, glTF model and same-scene camera image generated'],gaps:scene.parcels.filter(p=>!p.rect).map(p=>p.id+': rect')}));
      if(!accepted(preview)){store.save(s);return summary(s);}
    }
    if(end===5){
      for(const kind of kinds){
        const stage='analyze/'+kind, slot=key(stage,null);
        if(!analyses.includes(kind)&&same&&prior[slot]&&s.cache[prior[slot].signature]&&previousBuild===buildHash){s.active[slot]=prior[slot];continue;}
        const active=new Set(view.visible??scene.parcels.map(p=>p.id));
        // Project the analysis inputs before hashing; changing an unrelated fact leaves the approval reusable.
        const visible=scene.parcels.filter(p=>active.has(p.id)),geometry=p=>[p.id,p.rect,p.members.map(m=>[m.id,m.role,m.group,m.rings])];
        const core=kind==='functionalZones'?visible.map(p=>[p.id,p.rect,p.zone,p.use,p.classification.design,p.planningAction]):
          kind==='streetConnectivity'?[scene.roads,scene.parcels.map(p=>[p.id,p.rect,p.entrance,p.entryHint,p.planningAction,p.classification.category,p.use])]:
          kind==='roofElevation'?scene.parcels.map(geometry):[scene.roads,visible.map(geometry)];
        // Each diagram includes the drawn base model and camera, even when its relation table uses fewer fields.
        const {zoneMode,nearby,samplesPerUnit,...sharedView}=view;
        const scopedView={...sharedView,...(kind==='functionalZones'?{zoneMode}:{}),...(kind==='streetConnectivity'?{nearby}:{}),...(kind==='occlusion'?{samplesPerUnit}:{})};
        const analysisNotes=input.parcels.filter(p=>active.has(p.id)).flatMap(p=>annotations(p,'analyze').map(n=>({parcelId:p.id,...n})));
        const stamp=[core,mapHeading(scene),scene.units,scopedView,scene.parcels.map(p=>[p.id,p.rect,p.color,p.members.map(m=>[m.color,m.rings])]),scene.roads,scene.sites,analysisNotes];
        if(!analyses.includes(kind)){
          const sig=sign([VERSION,buildHash,s.profileVersion,s.profileHash,stage,null,stamp]);if(s.cache[sig])s.active[slot]=s.cache[sig];continue;
        }
        record(s,store,stage,null,stamp,modeFor(input,stage,opt),()=>{
          const {report,image,checks}=maps(kind,scene,scopedView);
          return {value:{...report,...(analysisNotes.length?{skillNotes:analysisNotes}:{}),view:scopedView,mapId:scene.mapId,revision:scene.revision,profileVersion:s.profileVersion,toolVersion:VERSION},files:[[kind+'.png',image]],
            gaps:report.gaps,checks:[...checks,'rendered PNG and structured relations from one scene',report.rows.length+' relations']};
        });
      }
    }else if(same){
      // A short run never undoes completed later stages for the same baseline and identical upstream artifacts.
      if(Object.values(s.active).every(r=>prior[key(r.stage,r.id)]?.artifactHash===r.artifactHash&&accepted(r)))
        for(const [k,r] of Object.entries(prior))if(!s.active[k]){s.active[k]=r;if(priorExtras[r.stage])s.extras[r.stage]=priorExtras[r.stage];}
    }
    store.save(s);return summary(s);
  });
}
export function status(opt){return withJob(opt.job,false,s=>{need(s,'Job not found');const result=summary(s);
  if(opt.stage)result.items=Object.values(s.active).filter(r=>r.stage===opt.stage&&(!opt.id||r.id===opt.id));
  if(opt.history){result.history=s.history;result.classificationHistory=s.classificationHistory??[];}return result;});}
export function review(opt,channel={}){return withJob(opt.job,true,(s,store)=>{
  need(s&&opt.revision===s.revision,'Review revision mismatch; current '+s?.revision);
  need(['approve','revise','defer'].includes(opt.decision)&&opt.reviewer?.trim()&&opt.reason?.trim(),'Supply decision, reviewer and reason');
  if(opt.stage==='classify'&&opt.decision==='approve'&&s.board)need(batch(s).state==='ready','Finish the classification batch before stage approval');
  need(opt.reviewer!=='geometry-and-schema-checks','Reserved automated reviewer identity');
  const g=group(s,opt.stage),items=Object.values(s.active).filter(r=>r.stage===opt.stage&&(opt.id==null||r.id===opt.id));
  need(items.length&&opt.hash===(opt.id==null?g.artifactHash:items[0].artifactHash),'Stale or missing artifact hash');
  const actor=opt.actorType;
  need(['agent','human'].includes(actor),'Supply an explicit actorType (agent or human)');
  if(channel.agentOnly)need(actor==='agent','MCP is an agent channel; use an attended human review or signed host receipt');
  const pending=items.filter(r=>!accepted(r)),selected=opt.decision==='approve'&&pending.length?pending:items;
  need(selected.every(r=>r.requiredActor===actor),'Review requires '+[...new Set(selected.map(r=>r.requiredActor))].join(' / ')+'. Review mixed gates by parcel ID.');
  const refs=new Map([...(opt.id==null?s.extras[opt.stage]??[]:[]),...selected.flatMap(r=>r.artifacts)].map(f=>[f.sha256,f]));
  need(Array.isArray(opt.evidence)&&opt.evidence.length&&opt.evidence.every(e=>e&&refs.has(e.artifactSha256)&&typeof e.finding==='string'&&e.finding.trim()),'Evidence must cite current artifactSha256 and a finding');
  for(const e of opt.evidence)store.get(refs.get(e.artifactSha256));
  let proof=actor==='agent'?'declared agent identity':'declared human identity';
  if(actor==='human'&&(selected.some(r=>r.holds.length)||Object.keys(s.trustedHumanKeys).length)){
    const statement=stable({jobId:s.jobId,revision:s.revision,stage:opt.stage,id:opt.id??null,hash:opt.hash,decision:opt.decision,reviewer:opt.reviewer,reason:opt.reason,evidence:opt.evidence});
    const pem=s.trustedHumanKeys[opt.reviewer];
    if(Object.keys(s.trustedHumanKeys).length){
      need(typeof pem==='string'&&typeof opt.signature==='string'&&crypto.verify(null,Buffer.from(statement),pem,Buffer.from(opt.signature,'base64')),'A valid pinned human signature is required');
      proof='ed25519 human signature';
    }else{need(channel.attended===true,'Human-only decision needs attended CLI confirmation or a pinned reviewer signature');proof='attended human confirmation';}
  }
  for(const r of selected){
    if(r.decision===opt.decision&&r.reviewer===opt.reviewer&&r.reason===opt.reason&&stable(r.evidence)===stable(opt.evidence))continue;
    Object.assign(r,{decision:opt.decision,reviewer:opt.reviewer,actorType:actor,reason:opt.reason,evidence:opt.evidence});s.cache[r.signature]=r;
    s.history.push({at:time(),revision:s.revision,stage:r.stage,id:r.id,artifactHash:r.artifactHash,reviewedHash:opt.hash,decision:r.decision,actorType:actor,proof,reviewer:r.reviewer,reason:r.reason,evidence:opt.evidence,signature:opt.signature,mode:r.mode});
  }
  if(opt.decision!=='approve'){
    const level=stages.indexOf(opt.stage.split('/')[0]);for(const [k,r] of Object.entries(s.active))if(stages.indexOf(r.stage.split('/')[0])>level)delete s.active[k];
    for(const k of Object.keys(s.extras))if(stages.indexOf(k)>level)delete s.extras[k];
  }
  store.save(s);return summary(s);
});}
export function exportJob(opt){return withJob(opt.job,false,(s,store)=>{
  need(s&&opt.out,'Specify job and a fresh export directory');const target=path.resolve(opt.out), job=path.resolve(opt.job);
  need(target!==job&&!target.startsWith(path.join(job,'artifacts')+path.sep),'Invalid export destination');
  const files=new Map(),entries=[];
  for(const stage of Object.keys(summary(s).groups)){
    if(opt.stage&&stage!==opt.stage)continue;
    const g=group(s,stage);if(!g.count)continue;
    const refs=[...(s.extras[stage]??[]),...Object.values(s.active).filter(r=>r.stage===stage&&r.id===null).flatMap(r=>r.artifacts)];
    for(const ref of refs){const name=stage+'/'+ref.name;files.set(name,ref);entries.push({file:name,sha256:ref.sha256,bytes:ref.bytes,stage,reviewState:g.state,artifactHash:g.artifactHash});}
  }
  need(entries.length,'No current artifacts in requested scope');
  need(!opt.target||['web','files'].includes(opt.target),'Unknown export target');
  const generated=new Map();
  if(opt.target==='web'){
    need(!opt.stage,'Web delivery needs the full job scope; omit stage');
    const sceneRef=files.get('massing/scene.json'),report=files.get('preview/preview.html');
    need(sceneRef&&report,'Run through preview and resolve the classification gates before exporting a web bundle');
    const additions=webDelivery(JSON.parse(store.get(sceneRef)),sceneRef.sha256,s,entries,opt.catalogBase);
    for(const [file,value] of Object.entries({...additions,'map-edit/report.html':store.get(report)})){
      const bytes=Buffer.from(value);generated.set(file,bytes);
      entries.push({file,sha256:sha(bytes),bytes:bytes.length,stage:'integration',reviewState:group(s,'preview').state,artifactHash:sceneRef.sha256});
    }
  }
  const manifest={mapId:s.mapId,jobId:s.jobId,revision:s.revision,inputsHash:s.inputsHash,toolVersion:VERSION,buildHash:s.buildHash,profileVersion:s.profileVersion,classificationHistory:s.classificationHistory??[],files:entries,
    reviews:Object.values(s.active).filter(r=>!opt.stage||r.stage===opt.stage).map(({stage,id,artifactHash,computedRevision,decision,actorType,reviewer,requiredActor,holds,gaps})=>({stage,id,artifactHash,computedRevision,decision,actorType,reviewer,requiredActor,holds,gaps})),history:s.history.filter(r=>!opt.stage||r.stage===opt.stage)};
  const manifestBytes=json(manifest);
  if(fs.existsSync(target)){need(fs.existsSync(path.join(target,'manifest.json'))&&sha(fs.readFileSync(path.join(target,'manifest.json')))===sha(manifestBytes)&&entries.every(e=>fs.existsSync(path.join(target,e.file))&&sha(fs.readFileSync(path.join(target,e.file)))===e.sha256),'Export directory exists with different contents');return {out:target,files:entries.length,reused:true};}
  fs.mkdirSync(path.dirname(target),{recursive:true});const tmp=fs.mkdtempSync(target+'.tmp-');
  try{for(const [name,ref] of files){fs.mkdirSync(path.dirname(path.join(tmp,name)),{recursive:true});fs.writeFileSync(path.join(tmp,name),store.get(ref));}
    for(const [name,bytes] of generated){const f=path.join(tmp,name);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,bytes);}
    fs.writeFileSync(path.join(tmp,'manifest.json'),manifestBytes);fs.renameSync(tmp,target);
  }catch(e){fs.rmSync(tmp,{recursive:true,force:true});throw e;}
  return {out:target,files:entries.length,manifestHash:sha(manifestBytes)};
});}

