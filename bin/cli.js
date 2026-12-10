#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import {run,status,review,exportJob} from '../src/workflow.js';
import {inspect} from '../src/inspect.js';
import {assemble} from '../src/assemble.js';
import {platformSkill} from '../src/platform-skills.js';
import {attachPresets,loadCityPresetPacks} from '../src/preset-intake.js';
import readline from 'node:readline/promises';
import {manageClassification} from '../src/classification-host.js';
import {serveClassification,openReviewWindow} from '../src/classification-server.js';
import {researchWithCodex} from '../src/codex-research.js';
import {researchIntake} from '../src/gemini-intake.js';
import {sourceImport} from '../src/source-import.js';
import {sourceIntake,stageResearch} from '../src/production-cards.js';
import {sourceAnalysis} from '../src/source-analysis.js';
const windows=new Map();
async function showClassification(job,open){
  // Reuse one window address for all parcels in a job.
  const key=path.resolve(job);
  if(!windows.has(key))windows.set(key,await serveClassification(key));
  const {url,server}=windows.get(key);
  if(open)try{await openReviewWindow(url);}catch(error){server.close();windows.delete(key);throw error;}
  return {url,close:()=>server.close()};
}
async function classification(opt,channel={}){
  if(opt.action==='open'){
    const board=await manageClassification({job:opt.job});
    if(board.state==='awaiting_research')throw Error('Finish the research batch before opening the human decision window');
    const ui=await showClassification(opt.job,true);if(channel.agentOnly)windows.get(path.resolve(opt.job)).server.unref();
    return {state:board.state,opened:true};
  }
  return manageClassification(opt,channel);
}
export const operations={source_intake:sourceIntake,stage_research:stageResearch,source_import:sourceImport,source_analysis:sourceAnalysis,attach_presets:attachPresets,assemble,run,status,inspect,classification,review,research_intake:researchIntake,platform_skill:platformSkill,export:exportJob};
export function parse(argv) {
  const opts={},bool=new Set(['online','history','refreshEvidence','serve','open']);
  for(let i=0;i<argv.length;i++){
    const arg=argv[i];if(!arg.startsWith('--'))throw Error('Unexpected argument '+arg);
    const key=arg.slice(2).replace(/-([a-z])/g,(_,c)=>c.toUpperCase());
    if(bool.has(key)){opts[key]=true;continue;}
    const v=argv[++i];if(!v||v.startsWith('--'))throw Error('Missing '+arg);
    if(['analyses','parcels'].includes(key))opts[key]=v.split(',');else if(key==='view'){const d=JSON.parse(fs.readFileSync(v,'utf8'));opts[key]=d.view??d;}
    else if(['evidence','result'].includes(key))opts[key]=JSON.parse(fs.readFileSync(v,'utf8').replace(/^\uFEFF/,''));
    else if(['inventory','pack'].includes(key)&&opts[key])opts[key]=[].concat(opts[key],v);
    else opts[key]=v;
  }
  return opts;
}
import {fileURLToPath} from 'node:url';
if(process.argv[1]&&fs.realpathSync(process.argv[1])===fs.realpathSync(fileURLToPath(import.meta.url))){
  try{const [command,...args]=process.argv.slice(2);
    if(command==='example'){const out=parse(args).out??'quay.json';fs.copyFileSync(new URL('../examples/quay.json',import.meta.url),out,fs.constants.COPYFILE_EXCL);console.log(JSON.stringify({input:path.resolve(out)}));}
    else if(command==='preset_packs'){
      const options=parse(args),result=loadCityPresetPacks(options),json=JSON.stringify(result,null,2);
      if(options.out)fs.writeFileSync(options.out,json+'\n',{flag:'wx'});
      else console.log(json);
    }
    else if(!command||['--help','help'].includes(command))console.log([
      'map-edit-assist example --out suzhou.json',
      'map-data-import osm|plan-image --input SOURCE --map-id ID --out HANDOFF [--calibration JSON] [--rules JSON]',
      'map-white-model --input HANDOFF --out NEW_DIR [--claims FILE] [--production CONFIG] [--previous REPORT] [--decisions FILE]',
      'map-edit-assist stage_research --input HANDOFF --report PRODUCTION.json --parcel ID --stage white --session FILE',
      'map-edit-assist attach_presets --input MAP --expected-revision BASE --next-revision NEXT --pack CITY.json [--pack DESIGN.json] --out NEW.json',
      'map-edit-assist preset_packs --city-catalog SKILL_OR_JSON --city CITY [--out PRESETS.json]',
      'map-edit-assist attach_presets --input MAP --city-catalog SKILL_OR_JSON [--city CITY] --expected-revision BASE --next-revision NEXT --out NEW.json',
      'map-edit-assist platform_skill --action describe|context|propose [--input SNAPSHOT] [--skill-id ID] [--parcels A,B] [--result RESULT --next-revision REV]',
      'map-edit-assist assemble --project PROJECT --inventory ROWS [--plan PLAN] [--scene SCENE] [--layout preserve|grid] --out INPUT [--draft INTAKE.html]',
      'map-edit-assist research_intake --input MAP --parcel ID --member ID --session FILE --question TEXT',
      'map-edit-assist research_intake --input MAP --parcel ID --member ID --session FILE --claims FILE --source-host HOST --out PROVIDER.json',
      'map-edit-assist run --input INPUT --job JOB [--mode manual|ai_managed|rules] [--until STAGE] [--parcels ID,ID] [--analyses KIND,KIND] [--view FILE] [--expected-revision REV] [--online] [--research-with codex]',
      'map-edit-assist classification --job JOB [--serve --open | --packet FILE | --research-with codex]',
      'map-edit-assist status --job JOB [--stage STAGE] [--id PARCEL] [--history]',
      'map-edit-assist review --job JOB --revision REV --stage STAGE [--id PARCEL] --hash SHA --decision approve|revise|defer --actor-type human|agent --reviewer NAME --reason TEXT --evidence FILE',
      'map-edit-assist inspect --job JOB --stage STAGE --hash FILE_SHA [--field KEY] [--offset N] [--limit N]',
      'map-edit-assist export --job JOB --out NEW_DIR [--stage STAGE | --target web [--catalog-base CATALOG]]'
    ].join('\n'));
    else{
      if(!Object.hasOwn(operations,command))throw Error('Unknown operation '+command);
      let options=parse(args);const channel={};
      if(command==='classification'&&options.packet){
        const packet=JSON.parse(fs.readFileSync(options.packet,'utf8').replace(/^\uFEFF/,''));
        options={...packet,...options,job:options.job};
      }
      if(options.researchWith&&(!['run','classification'].includes(command)||options.researchWith!=='codex'))throw Error('Expected --research-with codex for run or classification');
      if(((command==='review'&&options.actorType==='human')||(command==='classification'&&options.action==='human'))&&process.stdin.isTTY&&!options.signature){
        const prompt=readline.createInterface({input:process.stdin,output:process.stderr});
        try{const challenge=options.hash?.slice(-8);const reply=await prompt.question('Human review '+options.stage+' / '+options.decision+' · type '+challenge+' to confirm: ');if(reply!==challenge)throw Error('Human confirmation cancelled');channel.attended=true;}finally{prompt.close();}
      }
      let result=await operations[command](options,channel);
      if(options.researchWith==='codex'&&(result.classificationReview??result).state==='awaiting_research'){
        const board=await researchWithCodex(options.job);result=command==='run'?status({job:options.job}):board;
      }
      const board=result.classificationReview??result;
      if(options.serve||options.open||(process.stdout.isTTY&&board.state==='awaiting_human'&&['run','classification'].includes(command)&&options.action!=='open')){
        if(!['run','classification'].includes(command))throw Error('Use --serve with run or classification');
        const ui=await showClassification(options.job,options.open||(!options.serve&&process.stdout.isTTY));result.reviewUrl=ui.url;
      }
      console.log(JSON.stringify(result,null,2));
    }
  }catch(e){console.error(JSON.stringify({error:e.message}));process.exitCode=1;}
}
