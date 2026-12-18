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
   minimum=Math.max(minimum,j.eff.sec)
   for(let slots=1;slots<=rank&&slots<j.need;slots++){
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

export function partition(jobs,limit){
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
 const cuts=[],counts=new Map(jobs.map(j=>[j.key,minimumJobs(j)]))
 for(let p=prev[0];p.prev;p=p.prev){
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
 const layout=cuts.map((end,w)=>{
  const entries=[]
  let used=0,longest=0
  while(position<end){
   const j=jobs[index],minimum=minimumJobs(j)
   const take=Math.min(end-position,minimum-offset)
   const slots=minimum===1?j.slots:take
   if(!offset){j.wave=w+1;j.startSlot=used}
   j.endWave=w+1
   entries.push({job:j,offset,slots})
   longest=Math.max(longest,j.duration)
   used+=slots
   offset+=take
   position+=take
   if(offset===minimum){index++;offset=0}
  }
  peak=Math.max(peak,used)
  seconds+=longest
  return {number:w+1,entries,slots:used,seconds:longest}
 })
 return {layout,waves:layout.length,peak,seconds}
}
