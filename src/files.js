import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {need} from './model.js';
export const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
export function canonical(x){if(Array.isArray(x))return x.map(canonical);if(x!==null&&typeof x==='object')return Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])]));return x;}
export const stable=x=>JSON.stringify(canonical(x));
export function withJob(directory,write,action){
  const dir=path.resolve(directory);if(write)fs.mkdirSync(dir,{recursive:true});
  const db=new DatabaseSync(path.join(dir,'job.sqlite'),{readOnly:!write});
  try{
    db.exec('PRAGMA busy_timeout=15000');
    if(write){db.exec('CREATE TABLE IF NOT EXISTS job (id INTEGER PRIMARY KEY, json TEXT NOT NULL)');db.exec('BEGIN IMMEDIATE');}
    const row=db.prepare('SELECT json FROM job WHERE id=1').get(),state=row?JSON.parse(row.json):null;
    const store={
      put(name,bytes){const b=Buffer.isBuffer(bytes)?bytes:Buffer.from(bytes),hash=sha(b),folder=path.join(dir,'artifacts',hash);
        fs.mkdirSync(folder,{recursive:true});const file=path.join(folder,name);
        if(!fs.existsSync(file)){const tmp=file+'.'+crypto.randomUUID()+'.tmp';fs.writeFileSync(tmp,b);fs.renameSync(tmp,file);}
        return {name,sha256:hash,bytes:b.length,path:'artifacts/'+hash+'/'+name};},
      get(ref){const b=fs.readFileSync(path.join(dir,ref.path));need(sha(b)===ref.sha256,'Artifact checksum mismatch: '+ref.name);return b;},
      save(s){db.prepare('INSERT OR REPLACE INTO job(id,json) VALUES(1,?)').run(JSON.stringify(s));}
    };
    const result=action(state,store);if(write)db.exec('COMMIT');return result;
  }catch(e){if(write&&db.isTransaction)db.exec('ROLLBACK');throw e;}finally{db.close();}
}

