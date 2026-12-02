import fs from 'node:fs';
import path from 'node:path';
import {platformSkill} from '../../src/platform-skills.js';
import {assemble} from '../../src/assemble.js';
import {fileURLToPath} from 'node:url';
import {evaluate} from './map-source-coverage/run.mjs';
const file=rel=>fileURLToPath(new URL(rel,import.meta.url));
const read=rel=>JSON.parse(fs.readFileSync(file(rel),'utf8'));
const root=path.resolve(process.argv[2]??'platform-skill-demo');
fs.mkdirSync(root); // Choose a fresh directory to keep prior host snapshots reproducible.
const save=(name,data)=>{const f=path.join(root,name);fs.writeFileSync(f,JSON.stringify(data,null,2));return f;};
const project=read('../batch/project.json'),plan=read('../batch/plan.json'),manifest=read('./map-source-coverage/manifest.json');
const rows=read('../batch/buildings.json').rows.map((p,i)=>({...p,rect:plan.parcels.find(l=>l.id===p.id).rect,
  selection:i===0?{status:'selected',placement:'placed',reason:'本轮教学示意先展示本馆',decidedBy:'示例编辑'}:
    {status:'shortlisted',placement:'trial',reason:'示范比较中的备选馆址'}}));
const base={schema:'map-edit-assist.candidates/1',mapId:project.mapId,revision:'candidate-02-baseline',units:project.units,informationSkills:[manifest],rows};
save('candidates.json',base);
const ctx=platformSkill({action:'context',snapshot:base,skillId:manifest.id});
const packet=evaluate(ctx,'source-demo-01','source-coverage demo');
const proposal=platformSkill({action:'propose',snapshot:base,result:packet,nextRevision:'candidate-03'});
// Simulate the host accepting a proposal against its current snapshot; a real host performs atomic compare-and-save.
const current=platformSkill({action:'context',snapshot:base,skillId:manifest.id});
if(current.binding.snapshotHash!==proposal.expectedHash)throw Error('Host snapshot changed');
const inventory=save('accepted-candidates.json',proposal.draft);
const mapProject=save('project.json',{...project,title:'苏州馆址筛选 · 本轮入选实例',revision:'museum-selection-03',
  description:'本轮从两个示例馆址中选入本馆。位置、道路与白模尺寸为教学设定。'});
const receipt=assemble({project:mapProject,inventory,plan:file('../batch/plan.json'),out:path.join(root,'map.json')});
save('receipt.json',{skill:proposal.receipt,selection:receipt.selection});
console.log(JSON.stringify({out:receipt.out,included:receipt.selection.included,held:receipt.selection.held.map(v=>v.id),receipt:'receipt.json'}));
