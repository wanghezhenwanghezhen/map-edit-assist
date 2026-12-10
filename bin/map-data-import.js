#!/usr/bin/env node
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const [command,...args]=process.argv.slice(2);
if(command==='intake'||command==='research'){
  const {parse}=await import('./cli.js');
  const {sourceIntake,stageResearch}=await import('../src/production-cards.js');
  try{console.log(JSON.stringify(await (command==='intake'?sourceIntake:stageResearch)(parse(args)),null,2));}
  catch(e){console.error(e.message);process.exitCode=1;}
}else{
  if(command==='--help')console.log('Additional commands: intake --input HANDOFF --out FILE [--claims FILE] [--production FILE]; research --input HANDOFF --report INTAKE --parcel ID --stage STAGE --session FILE');
  const shop=command==='shop-catalog';
  const script=fileURLToPath(new URL(shop?'../scripts/import_shop_catalog.py':'../scripts/map_data_import.py',import.meta.url));
  const run=spawnSync(process.env.MAP_IMPORT_PYTHON||'python',['-X','utf8',script,...(shop?args:process.argv.slice(2))],{stdio:'inherit',windowsHide:true});
  if(run.error)console.error(run.error.message);
  process.exitCode=run.status??1;
}
