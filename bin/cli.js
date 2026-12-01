#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import {run,status,review,exportJob} from '../src/workflow.js';
import {inspect} from '../src/inspect.js';
import readline from 'node:readline/promises';
export const operations={run,status,inspect,review,export:exportJob};
export function parse(argv) {
  const opts={},bool=new Set(['online','history','refreshEvidence']);
  for(let i=0;i<argv.length;i++){
    const arg=argv[i];if(!arg.startsWith('--'))throw Error('Unexpected argument '+arg);
    const key=arg.slice(2).replace(/-([a-z])/g,(_,c)=>c.toUpperCase());
    if(bool.has(key)){opts[key]=true;continue;}
    const v=argv[++i];if(!v||v.startsWith('--'))throw Error('Missing '+arg);
    if(['analyses','parcels'].includes(key))opts[key]=v.split(',');else if(key==='view'){const d=JSON.parse(fs.readFileSync(v,'utf8'));opts[key]=d.view??d;}
    else if(key==='evidence')opts.evidence=JSON.parse(fs.readFileSync(v,'utf8').replace(/^\uFEFF/,''));
    else opts[key]=v;
  }
  return opts;
}
import {fileURLToPath} from 'node:url';
if(process.argv[1]&&fs.realpathSync(process.argv[1])===fs.realpathSync(fileURLToPath(import.meta.url))){
  try{const [command,...args]=process.argv.slice(2);
    if(command==='example'){const out=parse(args).out??'quay.json';fs.copyFileSync(new URL('../examples/quay.json',import.meta.url),out,fs.constants.COPYFILE_EXCL);console.log(JSON.stringify({input:path.resolve(out)}));}
    else if(!command||['--help','help'].includes(command))console.log('map-edit-assist example --out quay.json\nmap-edit-assist run --input quay.json --job JOB [--mode manual|ai_managed|rules] [--until STAGE] [--parcels ID,ID] [--analyses KIND,KIND] [--view FILE] [--expected-revision REV] [--online]\nmap-edit-assist status --job JOB [--stage STAGE] [--id PARCEL] [--history]\nmap-edit-assist review --job JOB --revision REV --stage STAGE [--id PARCEL] --hash SHA --decision approve|revise|defer --actor-type human|agent --reviewer NAME --reason TEXT --evidence FILE\nmap-edit-assist inspect --job JOB --stage STAGE --hash FILE_SHA [--field KEY] [--offset N] [--limit N]\nmap-edit-assist export --job JOB --out NEW_DIR [--stage STAGE]');
    else{
      if(!Object.hasOwn(operations,command))throw Error('Unknown operation '+command);
      const options=parse(args),channel={};
      if(command==='review'&&options.actorType==='human'&&process.stdin.isTTY&&!options.signature){
        const prompt=readline.createInterface({input:process.stdin,output:process.stderr});
        try{const challenge=options.hash?.slice(-8);const reply=await prompt.question('Human review '+options.stage+' / '+options.decision+' · type '+challenge+' to confirm: ');if(reply!==challenge)throw Error('Human confirmation cancelled');channel.attended=true;}finally{prompt.close();}
      }
      console.log(JSON.stringify(await operations[command](options,channel),null,2));
    }
  }catch(e){console.error(JSON.stringify({error:e.message}));process.exitCode=1;}
}

