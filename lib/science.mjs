import {allocate} from './plan.mjs'
import {partition} from './partition.mjs'

const ceilSeconds=n=>Math.ceil(n-Number.EPSILON*n*2)

// Apply production's batch cuts and round up each slot to the same size.
// Only the expected requirement is probabilistic. All scheduled runs cost ISK.
export function balanceScience(jobs,limit){
 const work=jobs.map((job,key)=>({job,key,need:job.requiredRuns??job.attempts??job.buy,eff:{sec:job.sec}}))
 work.sort((a,b)=>b.need*b.eff.sec-a.need*a.eff.sec)
 const solution=partition(work,limit,'batches')
 const cuts=solution?.cuts??Array.from({length:Math.ceil(work.length/limit)},(_,i)=>Math.min((i+1)*limit,work.length))
 let start=0,seconds=0,peak=0
 for(const [i,end] of cuts.entries()){
  const batch=work.slice(start,end)
  allocate(batch,limit,solution?.counts)
  let time=0,used=0
  for(const {job,slots,need} of batch){
   job.runs=Math.ceil(need/slots)
   job.planned=job.runs*slots
   if(!Number.isSafeInteger(job.planned))throw Error('Too many scheduled runs.')
   job.wave=i+1
   job.slots=slots
   job.seconds=ceilSeconds(job.sec*job.runs)
   time=Math.max(time,job.seconds)
   used+=slots
  }
  start=end
  seconds+=time
  peak=Math.max(peak,used)
 }
 return {seconds,peak,waves:cuts.length}
}
