import {allocate} from './plan.mjs'
import {partition} from './partition.mjs'

const ceilSeconds=n=>Math.ceil(n-Number.EPSILON*n*2)

function balanceScience(jobs,limit){
 const work=jobs.map((job,key)=>({job,key,need:job.copyCount??job.requiredRuns,
  maxSlots:job.maxSlots,eff:{sec:job.sec*(job.perCopy??1)}}))
 work.sort((a,b)=>b.need*b.eff.sec-a.need*a.eff.sec)
 const solution=partition(work,limit,'batches')
 const cuts=solution?.cuts??Array.from({length:Math.ceil(work.length/limit)},(_,i)=>Math.min((i+1)*limit,work.length))
 let start=0,seconds=0,peak=0
 for(const [i,end] of cuts.entries()){
  const batch=work.slice(start,end)
  allocate(batch,limit,solution?.counts)
  let time=0,used=0
  for(const {job,slots,need} of batch){
   const units=Math.ceil(need/slots)
   if(job.perCopy)job.copiesPerSlot=units
   job.runs=units*(job.perCopy??1)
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

// Split uneven copying loads between originals without creating an extra BPC.
// The longest allocation already determines batch time.
export function scheduleCopies(requests,limit){
 const {seconds}=balanceScience(requests,limit)
 const copies=[]
 for(const row of requests){
  const longer=row.copyCount%row.slots
  let left=row.buy,remaining=row.copyCount
  for(const [slots,n] of longer?[[longer,row.copiesPerSlot],[row.slots-longer,row.copiesPerSlot-1]]:[[row.slots,row.copiesPerSlot]]){
   remaining-=slots*n
   const runs=n*row.perCopy,planned=runs*slots,buy=Math.min(left-remaining,planned)
   copies.push({...row,group:row.id+'/'+n,qty:buy,buy,slots,copiesPerSlot:n,copyCount:slots*n,
    runs,planned,seconds:ceilSeconds(runs*row.sec),required:{}})
   left-=buy
  }
 }
 return {copies,copySeconds:seconds}
}

// Each T2 installation uses one physical BPC. Pack longest jobs first,
// representing repeated full batches arithmetically even for huge orders.
export function scheduleInvention(packs,relics,limit){
 packs.sort((a,b)=>b.runs*b.sec-a.runs*a.sec)
 const jobs=[]
 let waves=0,peak=0,seconds=0,used=0
 for(const pack of packs){
  let remaining=pack.count
  const time=ceilSeconds(pack.runs*pack.sec)
  while(remaining){
   const slots=Math.min(remaining,limit-used)
   const repeat=slots===limit?Math.floor(remaining/limit):1
   if(!used){waves+=repeat;seconds+=repeat*time}
   jobs.push({...pack,slots,repeat,wave:waves-repeat+1,seconds:time,planned:slots*repeat*pack.runs,required:{}})
   used+=slots
   peak=Math.max(peak,used)
   if(used===limit)used=0
   remaining-=slots*repeat
  }
 }
 const part=balanceScience(relics,limit)
 for(const job of relics){job.wave+=waves;jobs.push(job)}
 return {jobs,seconds:seconds+part.seconds,peak:Math.max(peak,part.peak),waves:waves+part.waves}
}
