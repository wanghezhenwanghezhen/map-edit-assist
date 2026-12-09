import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {need} from './model.js';
// Providers return structured facts, so a fetched page alone never confirms a dimension.
export async function evidence(input,requestPath,online){
  const result={},receipts=[];
  for(const p of input.parcels){
    const gaps=new Set([...(p.needs??[]),...(p.planningAction==='resolve_use'?['use']:[])]);
    for(const f of p.facts??[])if((f.status==='confirmed'&&(f.source||f.url))||f.status==='design')gaps.delete(f.field);
    if(!gaps.size) continue;
    for(const src of p.providers??[]){
      if(src.fields&&!src.fields.some(f=>gaps.has(f)))continue;
      const label=src.url??src.file;let doc;
      try{
        if(src.file){doc=JSON.parse(fs.readFileSync(path.resolve(path.dirname(requestPath),src.file),'utf8'));}
        else if(online){const url=new URL(src.url);need(url.protocol==='https:'&&!url.username&&!url.password,'Expected HTTPS evidence URL');
          const reply=await fetch(url,{signal:AbortSignal.timeout(10000),redirect:'error'});need(reply.ok,'HTTP '+reply.status);
          if(src.quote){
            need(typeof src.quote==='string'&&src.quote.trim().length>=8&&src.field&&src.value!=null,'Supply a scoped quote, field and proposed value');
            const body=await reply.text(),plain=body.replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim();
            need(plain.includes(src.quote),'Quoted passage absent from source');
            doc={parcelId:p.id,observedAt:new Date().toISOString(),facts:[{field:src.field,value:src.value,part:src.part,unit:src.unit,
              status:'inferred',quote:src.quote,source:src.title??url.hostname,url:src.url,documentSha256:crypto.createHash('sha256').update(body).digest('hex')}]};
          }else doc=await reply.json();}
        else {receipts.push({id:p.id,source:label,status:'offline'});continue;}
        need(doc.parcelId===p.id&&Array.isArray(doc.facts),'Provider parcel ID or facts mismatch');
        if(doc.schema==='map-edit-assist/gemini-evidence/1'){
          need(doc.sourceRevision===input.revision&&p.members?.some(m=>m.id===doc.memberId),'Gemini evidence revision or member mismatch');
          need(doc.facts.every(f=>f.part===doc.memberId&&f.status==='inferred'&&f.quote&&f.documentSha256),'Invalid scoped Gemini evidence');
        }
        const facts=doc.facts.filter(f=>gaps.has(f.field)).map(f=>({...f,source:f.source??label,url:f.url??src.url,observedAt:f.observedAt??doc.observedAt}));
        (result[p.id]??=[]).push(...facts);
        const receipt={id:p.id,source:label,status:'read',facts:facts.length};
        if(doc.schema==='map-edit-assist/gemini-evidence/1')Object.assign(receipt,{memberId:doc.memberId,contextFacts:doc.contextFacts??[]});
        receipts.push(receipt);
      }catch(e){receipts.push({id:p.id,source:label,status:'unavailable',reason:e.message});}
    }
  }
  return {result,receipts};
}
