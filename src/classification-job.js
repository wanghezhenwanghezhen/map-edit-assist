import crypto from 'node:crypto';
import {canonicalDesign,legacyHostDesign,normalizeParcelClassification} from './classification-orientation.js';
import {assess,axisOrder,axisNames,hints,rawHints,questions,checkAxis,sourceUsable,classificationVocabulary} from './classification.js';
import {sha,stable,withJob} from './files.js';
import {need} from './model.js';
const hash=v=>sha(stable(v));
const text=v=>typeof v==='string'&&v.trim().length>0;
export function prepareBoard(s,input,notes=new Map()) {
  const old=new Map((s.board?.items??[]).map(i=>[i.id,i]));
  const items=input.parcels.map(p=>{
    const row={id:p.id,name:p.name,subject:p.realWorldSubject??p.name,
      context:{location:p.location??input.location,use:p.use,planningAction:p.planningAction,facts:p.facts??[],...(notes.get(p.id)?.length?{skillNotes:notes.get(p.id)}:{})},
      hints:hints(p,input.profile),vocabulary:classificationVocabulary(input.profile?.vocabulary),study:p.classificationStudy??null};
    const signature=hash([row,input.profileVersion]);
    const previous=old.get(p.id);
    if(previous?.signature===signature)return previous;
    if(previous){
      // A prior approval is reusable only against the same original input and profile.
      const originalDesign=input.profile?.vocabulary?.design;
      const vocabulary={...row.vocabulary,design:originalDesign?.length?originalDesign:legacyHostDesign};
      const legacy={...row,hints:rawHints(p,input.profile),vocabulary};
      if(previous.signature===hash([legacy,input.profileVersion])){
        return {...previous,hints:row.hints,vocabulary:row.vocabulary,signature};
      }
    }
    const searches=row.study?.searches;
    const previousSearches=row.study?.subject===row.subject&&text(row.study.researcher)&&Array.isArray(searches)&&searches.every(a=>text(a?.query)&&text(a?.outcome))?searches:[];
    return {...row,signature,searches:previousSearches,human:{}};
  });
  s.board={items};
}
export function batch(s) {
  const rows=s.board.items.map(assess);
  const missing=rows.filter(r=>r.pending.length), research=missing.filter(r=>!r.searches.length);
  const state=research.length?'awaiting_research':missing.length?'awaiting_human':'ready';
  const batchHash=hash([s.mapId,s.inputsHash,s.revision,s.buildHash,s.board.items]);
  return {mapId:s.mapId,revision:s.revision,hash:batchHash,state,researchCount:research.length,humanCount:missing.length-research.length,
    axes:axisOrder.map(axis=>({axis,label:axisNames[axis],question:questions[axis]})),rows};
}
export function boardSummary(s) {
  if(!s.board)return null;
  const {rows,axes,...result}=batch(s);
  const sheet=s.extras?.classify?.find(r=>r.name==='classification-review.html');
  const nextAction=result.state==='awaiting_research'?'Call classification list, investigate every request with real-world sources, then submit research.':
    result.state==='awaiting_human'?'Open one classification review window for all unresolved judgments.':'Classification is available for optional human inspection.';
  return {...result,total:rows.length,nextAction,reviewSheet:sheet?.path??null};
}
export function classificationRequest(s) {
  const packet=batch(s);
  return {...packet,requests:s.board.items.filter((p,i)=>packet.rows[i].pending.length&&!p.searches.length).map(p=>({
    id:p.id,subject:p.subject,context:p.context,hints:normalizeParcelClassification(p.hints),vocabulary:classificationVocabulary(p.vocabulary),
    currentStudy:p.study,questions:axisOrder.map(axis=>({axis,question:questions[axis]}))
  }))};
}
function submitStudy(item,entry,reviewer) {
  need(entry.study?.subject===item.subject,'Study must identify the same real-world subject: '+item.id);
  need(entry.study.axes&&typeof entry.study.axes==='object'&&!Array.isArray(entry.study.axes),'Provide an axes object');
  need(Array.isArray(entry.study.sources)&&entry.study.sources.every(sourceUsable),'Every source needs an ID, title, fact summary and URL or archival citation');
  need(new Set(entry.study.sources.map(s=>s.id)).size===entry.study.sources.length,'Duplicate source IDs');
  need(Array.isArray(entry.searches)&&entry.searches.length&&entry.searches.every(a=>text(a.query)&&text(a.outcome)),'Record actual searches and their outcomes');
  item.study={...entry.study,researcher:reviewer};
  item.searches=entry.searches;
  const judged=assess(item);
  for(const a of judged.pending)need(text(item.study.uncertainty?.[a]),'Provide the unresolved question for '+item.id+'/'+a);
}
function humanDecision(item,record,reviewer) {
  const before=assess(item);
  const changed=Object.keys(record.axes??{});
  need(changed.length&&changed.every(a=>axisOrder.includes(a)),'Select at least one valid axis');
  const first=axisOrder.findIndex(a=>changed.includes(a));
  // Upstream corrections must account for the already researched downstream axes.
  for(const a of axisOrder.slice(first+1))need(changed.includes(a)||record.confirmFollowing===true,'Confirm downstream findings after changing an earlier axis');
  for(const a of changed){
    const d=record.axes[a];need(d&&text(d.reason),'Human decision needs a reason');
    if(d.defer===true){item.human[a]={defer:true,reason:d.reason,reviewer,claim:{}};continue;}
    need(text(d.reference),'Human decision needs a real-world reference or on-site observation');
    const same=(a==='design'?canonicalDesign(d.value):d.value)===before.axes[a].value;
    const claim={...(same?before.axes[a]:{}),...(d.claim??{}),value:d.value,reason:d.reason};
    for(const field of ['status','reviewer','reference','candidate'])delete claim[field];
    const sourceMap=new Set((item.study?.sources??[]).filter(sourceUsable).map(s=>s.id));
    sourceMap.add('human-reference');claim.sourceIds=['human-reference'];
    if(a==='category'&&/地标|landmark/i.test(claim.value)) {
      const role=claim.landmarkRole;
      if(role&&text(role.scope)&&text(role.reason))claim.landmarkRole={...role,sourceIds:['human-reference']};
    }
    if(a==='design')for(const field of ['secondary','influences'])if(Array.isArray(claim[field]))
      claim[field]=claim[field].map(v=>({...v,sourceIds:v.sourceIds?.length?v.sourceIds:['human-reference']}));
    const error=checkAxis(a,claim,sourceMap,item.vocabulary);need(!error,item.id+'/'+a+': '+error);
    item.human[a]={defer:false,reason:d.reason,reference:d.reference,reviewer,claim};
  }
}
export function applyBatch(s,packet,channel={}) {
  const initial=batch(s);
  need(packet.revision===s.revision&&packet.hash===initial.hash,'Stale classification batch; reopen the current board');
  need(text(packet.reviewer),'Name the researcher or human reviewer');
  need(Array.isArray(packet.records)&&packet.records.length,'Supply a nonempty batch');
  const human=packet.action==='human';
  need(human||packet.action==='submit','Unknown classification action');
  if(human){
    need(!channel.agentOnly,'Only a human channel can decide classification exceptions');
    need(initial.state!=='awaiting_research','Research the whole batch before asking for human decisions');
    const keys=s.trustedHumanKeys??{};
    if(Object.keys(keys).length){
      const key=keys[packet.reviewer],statement=stable({jobId:s.jobId,action:'human',revision:packet.revision,hash:packet.hash,reviewer:packet.reviewer,records:packet.records});
      need(typeof key==='string'&&typeof packet.signature==='string'&&crypto.verify(null,Buffer.from(statement),key,Buffer.from(packet.signature,'base64')),'A valid pinned human signature is required');
    }else need(channel.attended===true,'Use the local human review window or an attended terminal');
  }
  const ids=new Set(),index=new Map(s.board.items.map(i=>[i.id,i]));
  for(const rec of packet.records){
    const item=index.get(rec.id);need(item&&!ids.has(rec.id),'Unknown or duplicate parcel ID');ids.add(rec.id);
    if(human)humanDecision(item,rec,packet.reviewer);else submitStudy(item,rec,packet.reviewer);
  }
  const next=batch(s);
  s.classificationHistory??=[];
  s.classificationHistory.push({at:new Date().toISOString(),revision:s.revision,actorType:human?'human':'agent',reviewer:packet.reviewer,previous:initial.hash,next:next.hash,records:packet.records});
  // Old reports must not be exported while decisions for a new board are being rebuilt.
  s.active={};s.extras={};
  return next;
}
export function classification(opt,channel={}) {
  const action=opt.action??'list';
  return withJob(opt.job,action!=='list',(s,store)=>{
    need(s?.board,'Run the current tool on this job to prepare the classification board');
    if(action==='list')return classificationRequest(s);
    const result=applyBatch(s,{...opt,action},channel);store.save(s);return result;
  });
}
