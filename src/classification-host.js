import {classification} from './classification-job.js';
import {withJob} from './files.js';
import {run} from './workflow.js';

export async function manageClassification(opt,channel={}){
  const board=classification(opt,channel);
  if(!opt.action||opt.action==='list')return board;
  const request=withJob(opt.job,false,s=>s.resumeRequest);
  try{
    const workflow=await run({...request,expectedRevision:board.revision});
    return {...classification({job:opt.job}),workflow};
  }catch(error){
    return {...board,resumeError:error.message,nextAction:'Decision saved. Run the current job again to rebuild its outputs.'};
  }
}
