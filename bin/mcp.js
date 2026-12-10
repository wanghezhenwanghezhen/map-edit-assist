#!/usr/bin/env node
import readline from 'node:readline';
import {operations} from './cli.js';
import {VERSION} from '../src/model.js';
const str={type:'string'},arr={type:'array',items:str},common={job:str};
const definitions={
  source_import:[{format:{enum:['osm','plan-image']},input:str,out:str,mapId:str,city:str,sourceUrl:str,crs:str,infillProposals:str,infillRetained:str,rules:str,calibration:str,floorHeight:{type:'number'},draftHeight:{type:'number'}},['format','input','out','mapId'],'Import OSM XML/PBF or a calibrated grid plan image. Writes a versioned candidate handoff.'],
  source_intake:[{input:str,out:str,claims:str,production:str},['input','out'],'Bind observed facts, production libraries and stage-specific gaps before modeling.'],
  stage_research:[{input:str,report:str,stage:{enum:['parcel','white','detail','style']},parcel:str,member:str,session:str},['input','report','stage','parcel','session'],'Search for the unresolved landmark fields for this production stage. Reuse the same session to resume.'],
  source_analysis:[{input:str,out:str,intake:str,production:str,previous:str,decisions:str,claims:str,expectedRevision:str},['input','out'],'Generate a candidate gray model, offline viewer and four analysis reports from one handoff.'],
  research_intake:[{input:str,parcel:str,member:str,session:str,question:str,thinking:{enum:['medium','high','xhigh']},claims:str,sourceHost:str,out:str},['input','parcel','member','session'],'Research one version-bound building member. Supply a public question for a live grounded Gemini turn, or a reviewed claims file, sourceHost and output path to verify citations and emit a scoped evidence provider. Credentials come from the local process.'],
  attach_presets:[{input:str,snapshot:{type:'object'},packs:{type:'array',items:{type:'object'}},cityCatalog:{oneOf:[str,{type:'object'},{type:'array',items:{type:'object'}}]},city:str,expectedRevision:str,nextRevision:str,out:str},['expectedRevision','nextRevision'],'Attach explicit packs or import a city/5 catalog with 20 local choices and the shared 31-term design palette (city/4 supports archived maps). Supply snapshot or input. City evidence describes menu choices. Individual selections require object evidence.'],
  platform_skill:[{action:{enum:['describe','context','propose']},snapshot:{type:'object'},input:str,skillId:str,parcels:arr,result:{type:'object'},nextRevision:str},['action'],'Describe the map-side adapter, get the scoped context for a registered information Skill, or validate its result and return a draft for the platform to compare and save. Pass snapshots and results inline.'],
  assemble:[{project:str,inventory:{oneOf:[str,arr]},plan:str,scene:str,out:str,draft:str,layout:{enum:['preserve','grid']}},['project','inventory','out'],'Join batch building rows, plan and optional scene by stable parcel ID into one versioned map input. Return missing placements and source bindings.'],
  run:[{...common,input:str,mode:{enum:['manual','ai_managed','rules']},until:str,parcels:arr,analyses:arr,expectedRevision:str,view:{type:'object'},online:{type:'boolean'},refreshEvidence:{type:'boolean'}},['job','input'],'Build or resume a versioned map job.'], 
  classification:[{...common,action:{enum:['list','submit','open']},revision:str,hash:str,reviewer:str,records:{type:'array',items:{type:'object',properties:{id:str,searches:{type:'array',items:{type:'object',properties:{query:str,outcome:str},required:['query','outcome']}},study:{type:'object',properties:{subject:str,sources:{type:'array',items:{type:'object'}},axes:{type:'object'},uncertainty:{type:'object'}},required:['subject','sources','axes']}},required:['id','searches','study']}}},['job'],'List parcel research requests, perform actual web search on each real-world subject, and submit the current batch hash with reason and sourceIds per category, space and design. After all searches, use open for the one local human review window. See skills/map-edit-assist/SKILL.md.'],
  status:[{...common,stage:str,id:str,history:{type:'boolean'}},['job'],'Read current artifacts, hashes and decisions.'],
  inspect:[{...common,stage:str,revision:str,id:str,hash:str,field:str,offset:{type:'integer'},limit:{type:'integer'}},['job','stage','hash'],'Read actual JSON rows, glTF metadata or the current PNG for an agent decision.'],
  review:[{...common,revision:str,stage:str,id:str,hash:str,decision:{enum:['approve','revise','defer']},actorType:{enum:['agent']},reviewer:str,reason:str,evidence:{type:'array',items:{type:'object',properties:{artifactSha256:str,finding:str},required:['artifactSha256','finding']}}},['job','revision','stage','hash','decision','actorType','reviewer','reason','evidence'],'Submit an agent decision with artifact-linked observations.'],
  export:[{...common,out:str,stage:str,target:{enum:['files','web']},catalogBase:str},['job','out'],'Materialize a snapshot, optionally a static web bundle and host-compatible report/catalog.']
};
const list=Object.entries(definitions).map(([name,[properties,required,description]])=>({name,description,inputSchema:{type:'object',properties,required,additionalProperties:false}}));
async function answer(req){
  if(req.jsonrpc!=='2.0')throw Object.assign(Error('Invalid JSON-RPC request'),{code:-32600});
  if(req.method==='initialize'){const requested=req.params?.protocolVersion;return {protocolVersion:['2025-11-25','2025-06-18','2025-03-26','2024-11-05'].includes(requested)?requested:'2025-11-25',capabilities:{tools:{}},serverInfo:{name:'map-edit-assist',version:VERSION}};}
  if(req.method==='ping')return {};
  if(req.method==='tools/list')return {tools:list};
  if(req.method==='tools/call'){const {name,arguments:args={}}=req.params??{};if(!Object.hasOwn(operations,name))throw Object.assign(Error('Unknown tool'),{code:-32602});
    try{const result=await operations[name](args,{agentOnly:true});
      if(name==='inspect'&&result.mimeType==='image/png')return {content:[{type:'text',text:JSON.stringify(result.artifact)},{type:'image',mimeType:result.mimeType,data:result.data}]};
      return {content:[{type:'text',text:JSON.stringify(result)}]};}catch(e){return {isError:true,content:[{type:'text',text:e.message}]};}}
  throw Object.assign(Error('Method not found'),{code:-32601});
}
for await (const line of readline.createInterface({input:process.stdin,crlfDelay:Infinity})){
  if(!line.trim())continue;let req;
  try{req=JSON.parse(line);if(req.id==null)continue;const result=await answer(req);console.log(JSON.stringify({jsonrpc:'2.0',id:req.id,result}));}
  catch(e){console.log(JSON.stringify({jsonrpc:'2.0',id:req?.id??null,error:{code:e.code??-32700,message:e.message}}));}
}
