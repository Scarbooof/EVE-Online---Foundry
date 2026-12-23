// One position per mandatory job. Repeated BPCs can cross a boundary,
// but a single copy and the automatic runs for one product cannot.
export function minimumJobs(j){
 return j.fixed?Math.ceil(j.need/j.fixed):j.eff.bpc?Math.ceil(j.need/j.eff.bpc.cap):1
}
export function workload(j){
 return j.eff.sec*(j.fixed|| (j.eff.bpc?Math.ceil(j.need/minimumJobs(j)):j.need))
}

// Give every product one slot. Its possible job durations with 1, 2, ...
// slots form a decreasing sequence. Each extra slot removes the largest
// remaining duration. With r spare slots, the answer is the (r+1)th largest
// entry, bounded below by the longest indivisible job or single run.
// Maintain just those top entries in a min-heap while extending a batch.
function extend(items,start){
 let cursor=start,minimum=0
 const heap=[]
 function replaceRoot(value){
  let i=0
  while(2*i+1<heap.length){
   let child=2*i+1
   if(heap[child+1]<heap[child])child++
   if(heap[child]>=value)break
   heap[i]=heap[child]
   i=child
  }
  heap[i]=value
 }
 return (end,limit)=>{
  const rank=limit-(end-start)+1
  while(heap.length>rank)replaceRoot(heap.pop())
  while(cursor<end){
   const j=items[cursor++]
   if(j.fixed||j.eff.bpc){
    minimum=Math.max(minimum,workload(j))
    continue
   }
   minimum=Math.max(minimum,j.eff.sec*(j.maxSlots?Math.ceil(j.need/j.maxSlots):1))
   for(let slots=1;slots<=rank&&slots<j.need&&slots<(j.maxSlots??Infinity);slots++){
    const value=Math.ceil(j.need/slots)*j.eff.sec
    if(value<=minimum)break
    if(heap.length===rank){
     if(value<=heap[0])break
     replaceRoot(value)
    }else{
     let i=heap.length
     while(i>0){
      const parent=(i-1)>>1
      if(heap[parent]<=value)break
      heap[i]=heap[parent]
      i=parent
     }
     heap[i]=value
    }
   }
  }
  return heap.length<rank?minimum:Math.max(minimum,heap[0])
 }
}

function assign(items,start,end,time,counts){
 for(let i=start;i<end;i++){
  const j=items[i]
  if(j.fixed||j.eff.bpc)continue
  const sec=j.eff.sec
  let runs=Math.min(j.need,Math.floor(time/sec))
  if((runs+1)*sec<=time)runs++
  if(runs*sec>time)runs--
  counts.set(j.key,Math.ceil(j.need/runs))
 }
}

// D(end) considers every possible preceding cut, without fixing a wave count.
// Relax edges forward so extend() sees increasing ends for each start.
function fastest(jobs,limit){
 if(limit===1||jobs.length<2)return null
 if(jobs.every((j,i)=>(j.fixed||j.eff.bpc||j.need===1)&&
   (!i||workload(j)<=workload(jobs[i-1]))))return null
 const items=[],repeats=new Map()
 for(const j of jobs){
  let n=minimumJobs(j)
  // Only the two ends of a run of identical copies can share a batch
  // with other products. Restore full interior waves after traceback.
  if(n>=3*limit){
   const repeat=Math.floor(n/limit)-2
   repeats.set(j,repeat)
   n-=repeat*limit
  }
  for(;n>0;n--)items.push(j)
 }
 const best=[{end:0,time:0,waves:0}]
 for(let start=0;start<items.length;start++){
  const p=best[start]
  if(!p)continue
  const cost=extend(items,start),last=Math.min(items.length,start+limit)
  // A full wave of identical copies dominates every shorter prefix.
  const full=items[start]===items[last-1]&&last-start===limit
  for(let end=full?last:start+1;end<=last;end++){
   const duration=full?workload(items[start]):cost(end,limit)
   const time=p.time+duration,old=best[end],waves=p.waves+1
   const eps=8*Number.EPSILON*time
   if(!old||time<old.time-eps||(Math.abs(time-old.time)<=eps&&waves<old.waves))
    best[end]={end,time,duration,waves,prev:p}
  }
 }
 const result=recover(jobs,items,best[items.length])
 if(repeats.size){
  let skipped=0
  result.cuts=result.cuts.flatMap(end=>{
   const cut=end+skipped,j=items[end-1],repeat=repeats.get(j)
   if(!repeat||items[end]!==j)return [cut]
   repeats.delete(j)
   skipped+=repeat*limit
   return [cut,{end:cut+skipped,repeat}]
  })
 }
 return result
}

export function partition(jobs,limit,priority='batches'){
 if(priority==='time')return fastest(jobs,limit)
 const total=jobs.reduce((sum,j)=>sum+minimumJobs(j),0)
 if(total<=limit)return null
 const waves=Math.ceil(total/limit),slack=waves*limit-total
 // For pure copies, decreasing duration and packing to capacity is
 // optimal within each independent sorted list. Keep huge counts compact.
 if(!slack||limit===1||jobs.every(j=>j.fixed||j.eff.bpc||j.need===1)||total>100000)return null
 const items=[]
 for(const j of jobs)for(let n=minimumJobs(j);n>0;n--)items.push(j)
 // D(k,j) depends only on the last cut. Each boundary lies within
 // 'slack' positions of k*limit. Sample this band for very large searches,
 // always retaining the full-first and full-last layouts.
 const width=waves===2?slack+1:Math.max(2,Math.floor(3000000/total))
 const stride=Math.max(1,Math.ceil(slack/(width-1)))
 let prev=[{end:0,time:0}]
 for(let k=1;k<=waves;k++){
  const next=[]
  for(let gap=slack;;gap=Math.max(0,gap-stride)){
   next.push({end:k*limit-gap,time:Infinity})
   if(!gap||k===waves)break
  }
  // Visit fuller first batches first to break ties consistently.
  for(let i=prev.length-1;i>=0;i--){
   const p=prev[i],cost=extend(items,p.end)
   for(const state of next){
    if(state.end-p.end>limit)break
    const duration=cost(state.end,limit)
    if(p.time+duration<state.time){
     state.time=p.time+duration
     state.duration=duration
     state.prev=p
    }
   }
  }
  prev=next
 }
 return recover(jobs,items,prev[0])
}

function recover(jobs,items,last){
 const cuts=[],counts=new Map(jobs.map(j=>[j.key,minimumJobs(j)]))
 for(let p=last;p.prev;p=p.prev){
  cuts.push(p.end)
  assign(items,p.prev.end,p.end,p.duration,counts)
 }
 cuts.reverse()
 return {counts,cuts}
}

// Rebuild batch rows from the chosen cuts after installation and material
// rounding have been recalculated for the selected slot counts.
export function place(jobs,cuts){
 let index=0,offset=0,position=0,peak=0,seconds=0
 let waves=0
 const layout=cuts.map(cut=>{
  const repeat=cut.repeat??1,w=waves
  waves+=repeat
  const end=cut.end??cut
  const entries=[]
  let used=0,longest=0
  while(position<end){
   const j=jobs[index],minimum=minimumJobs(j)
   const take=Math.min(end-position,minimum-offset)
   const slots=minimum===1?j.slots:take/repeat
   if(!offset){j.wave=w+1;j.startSlot=used}
   j.endWave=waves
   entries.push({job:j,offset,slots})
   longest=Math.max(longest,j.duration)
   used+=slots
   offset+=take
   position+=take
   if(offset===minimum){index++;offset=0}
  }
  peak=Math.max(peak,used)
  seconds+=longest*repeat
  return {number:w+1,repeat,entries,slots:used,seconds:longest}
 })
 return {layout,waves,peak,seconds}
}
