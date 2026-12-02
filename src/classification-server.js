import http from 'node:http';
import {randomUUID} from 'node:crypto';
import {spawn} from 'node:child_process';
import {classification} from './classification-job.js';
import {manageClassification} from './classification-host.js';
import {reviewPage} from './classification-page.js';

export async function serveClassification(job){
  classification({job});
  const route='/review/'+randomUUID();
  let origin;
  const server=http.createServer(async(req,res)=>{
    const send=(status,type,body)=>{res.writeHead(status,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer'});res.end(body);};
    const json=(status,value)=>send(status,'application/json',JSON.stringify(value));
    try{
      if(req.url!==route||'http://'+req.headers.host!==origin)return json(404,{error:'Page not found'});
      if(req.method==='GET')return send(200,'text/html',reviewPage(classification({job}),{live:true}));
      if(req.method!=='POST'||req.headers.origin!==origin||req.headers['content-type']?.split(';')[0]!=='application/json')return json(403,{error:'Use the opened local review window'});
      let size=0;const chunks=[];for await(const chunk of req){size+=chunk.length;if(size>2000000)return json(413,{error:'Decision batch too large'});chunks.push(chunk);}
      const packet=JSON.parse(Buffer.concat(chunks).toString());
      const result=await manageClassification({...packet,job,action:'human'},{attended:true});
      return json(200,{state:result.state,resumeError:result.resumeError});
    }catch(error){return json(409,{error:error.message});}
  });
  server.requestTimeout=30000;
  await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok);});
  origin='http://127.0.0.1:'+server.address().port;
  return {url:origin+route,server};
}
export async function openReviewWindow(url){
  const args=process.platform==='win32'?['rundll32.exe','url.dll,FileProtocolHandler',url]:
    process.platform==='darwin'?['open',url]:['xdg-open',url];
  const child=spawn(args[0],args.slice(1),{stdio:'ignore',windowsHide:true});
  await new Promise((ok,fail)=>{child.once('error',fail);child.once('spawn',ok);});child.unref();
}
