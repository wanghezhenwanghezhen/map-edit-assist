#!/usr/bin/env node
import {parse} from './cli.js';
import {sourceAnalysis} from '../src/source-analysis.js';
try {
  if(process.argv.includes('--help'))console.log('map-white-model --input HANDOFF.json --out NEW_DIR [--claims VERIFIED.json | --intake INTAKE.json] [--expected-revision REV] [--production CONFIG] [--previous REPORT] [--decisions FILE]');
  else console.log(JSON.stringify(sourceAnalysis(parse(process.argv.slice(2))),null,2));
}catch(e){console.error(e.message);process.exitCode=1;}
