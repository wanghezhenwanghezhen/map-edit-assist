#!/usr/bin/env node
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const script=fileURLToPath(new URL('../scripts/map_data_import.py',import.meta.url));
const run=spawnSync(process.env.MAP_IMPORT_PYTHON||'python',['-X','utf8',script,...process.argv.slice(2)],{stdio:'inherit',windowsHide:true});
if(run.error)console.error(run.error.message);
process.exitCode=run.status??1;
