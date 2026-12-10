// All shapes, resource records and the reference drawing in this example are original.
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {Resvg} from '@resvg/resvg-js';
import {fileURLToPath} from 'node:url';
const sha=b=>createHash('sha256').update(b).digest('hex');
export function demo(dir){
  fs.mkdirSync(dir);
  const save=(n,v)=>fs.writeFileSync(path.join(dir,n),JSON.stringify(v,null,2));
  const categories=['商店建筑','装饰建筑','居民区','公共景观'];
  const names=['纸舟书屋','连续花架','庭院住区','河畔口袋公园'];
  const rows=names.map((name,i)=>{
    const x=i*16, id='sample/'+(i+1),loop=[[x,0],[x+10,0],[x+10,8],[x,8]],height=i===3?0:6;
    return {id,name,classification:{category:categories[i]},rect:[x,0,10,8],geometry:{type:'Polygon',coordinates:[[...loop,loop[0]]]},
      height,heightSource:'design.placeholder',planningAction:i===3?'landscape':'building',use:categories[i],
      sourceRef:'original-example',members:[{id:id+'/m1',name,rect:[x,0,10,8],role:i===3?'site':'building',height,
      rings:(height?[0,height]:[0]).map(z=>loop.map(([x,y])=>[x,y,z]))}]};
  });
  const input={schema:'map-edit-assist.source/1',stage:'candidate',mapId:'original-stage-demo',profileVersion:'source-preview/1',
    title:'自建制作资料示例',units:{horizontal:'U',vertical:'U'},mapMeta:{city:'示例'},roads:[],sites:[],parcels:rows,
    source:{format:'plan-image',sha256:sha(JSON.stringify(rows.map(r=>r.geometry))),issues:[],attribution:'原创示例'},layout:{method:'original'}};
  input.revision=sha(JSON.stringify(input));save('source.json',input);
  const bindings=rows.map(p=>({entityId:p.id,category:p.classification.category,basis:'原创功能与形态任务书',references:{}}));
  const catalog=[];
  function resource(i,kind,id,fields){
    const data={kind,id,version:'1',...fields},file=id+'.json';save(file,data);
    catalog.push({kind,id,version:'1',file,sha256:sha(fs.readFileSync(path.join(dir,file)))});
    bindings[i].references[kind]={id,version:'1'};
  }
  resource(0,'shop-profile','shop-01',{name:names[0],program:'一层营业区与街面入口'});

  resource(1,'module','pergola',{moduleType:'花架单元',dimensions:{w:2,d:1.5,h:3,unit:'U'}});
  resource(1,'arrangement','pergola-repeat',{pattern:'linear-repeat',parameters:{count:3,spacing:2.6,unit:'U'}});
  resource(2,'residential-profile','court-housing',{housingType:'庭院住区',access:'共用步行入口',spacing:{min:4,unit:'U'}});
  resource(3,'landscape-program','small-park',{zones:['活动','休憩'],paths:['临街步道']});
  resource(3,'landscape-preset','park-shade',{elements:['树池','座椅'],spacing:{min:1.5,unit:'U'}});
  const art=new Resvg('<svg xmlns="http://www.w3.org/2000/svg" width="320" height="160" viewBox="0 0 320 160"><rect width="320" height="160" fill="#f6f3e9"/><path d="M25 60L105 85L160 25L278 80L220 130H86Z" fill="#a2cec2" stroke="#28584e" stroke-width="3"/><path d="M25 60L150 104L278 80M105 85L150 104L160 25" fill="none" stroke="#28584e" stroke-width="3"/></svg>').render().asPng();
  fs.writeFileSync(path.join(dir,'fold.png'),art);
  resource(0,'prototype','paper-boat',{form:'折纸船',parts:['折面屋顶','书脊入口'],
    assets:[{role:'原型参考图',file:'fold.png',sha256:sha(art)}]});
  bindings[0].materials=[{id:'fold-study',entityId:rows[0].id,revision:input.revision,stage:'white',kind:'reference',
    file:'fold.png',sha256:sha(art),scope:'屋顶',strength:'preference',weight:0.8}];
  const config={revision:input.revision,bindings,catalog};save('production-config.json',config);
  bindings[0].adjustments=[{stage:'detail',id:'fold-study',weight:0.3,reason:'保留步道净空，细化时降低屋顶折角参考的影响'}];
  save('adjusted.json',config);
  return {input,config};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))demo(path.resolve(process.argv[2]??'stage-demo'));
