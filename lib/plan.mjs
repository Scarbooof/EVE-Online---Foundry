import {partition,place,minimumJobs,workload} from './partition.mjs'
import {balancesHull,fixedCopy,defaultStages,productionType,stageAssignments} from './stages.mjs'
import preset from './preset.json' with {type:'json'}
import {blueprint,decryptors,efficiency,installation,industryDefaults} from './industry.mjs'
export {decryptors,efficiency} from './industry.mjs'
export function subcap(){
 const targets={},orders={}
 for(const [i,[runs,count]] of Object.entries(preset.targets)){
  targets[i]=runs*count
  orders[i]={runs,count,decryptor:'Accelerant'}
 }
 return {...empty(),targets,orders}
}
function columns(line){
 if(line.includes('\t'))return line.split('\t').map(x=>x.trim())
 const cells=[]
 let field='',quoted=false
 for(let i=0;i<line.length;i++){
  const s=line[i]
  if(s==='"'){if(quoted&&line[i+1]==='"'){field+='"';i++}else quoted=!quoted}
  else if(s===','&&!quoted){cells.push(field.trim());field=''}
  else field+=s
 }
 return [...cells,field.trim()]
}
// A product can have several fixed blueprints and one automatic quantity.
function parts(total,order){
 return order?.parts??(total?[{total,order}]:[])
}
function addOrder(data,orders,id,amount,order){
 const total=(data[id]||0)+amount
 if(!Number.isSafeInteger(total))throw Error('Combined runs exceed the safe integer range.')
 const batches=parts(data[id],orders[id]).slice()
 const signature=o=>JSON.stringify({...o,count:0})
 const at=batches.findIndex(b=>signature(b.order)===signature(order))
 if(at<0)batches.push({total:amount,order})
 else{
  const prev=batches[at]
  batches[at]={total:prev.total+amount,order:order?.count?{...order,count:prev.order.count+order.count}:order}
 }
 data[id]=total
 if(batches.length>1)orders[id]={parts:batches}
 else if(batches[0].order)orders[id]=batches[0].order
}
export function appendOrders(p,text,db){
 const parsed=parseOrders(text,db)
 if(parsed.bad.length)throw Error(parsed.bad.join(' · '))
 const targets={...p.targets},orders={...p.orders}
 for(const [id,total] of Object.entries(parsed.data)){
  for(const part of parts(total,parsed.orders[id]))addOrder(targets,orders,id,part.total,part.order)
 }
 return {targets,orders}
}
// Older drafts stored the calculated orders without the original text.
export function orderText(p,db){
 if(typeof p.productText==='string')return p.productText
 return Object.entries(p.targets).flatMap(([id,total])=>parts(total,p.orders?.[id]).map(({total,order:o})=>{
  const name=db[id]?.name??id
  const item=name.includes(',')?'"'+name.replaceAll('"','""')+'"':name
  if(!o?.count)return [item,total].join(',')
  const spec=o.decryptor?[o.decryptor,...(o.relic?[o.relic]:[])]:o.me!=null?[o.me,o.te??0]:[]
  return [item,o.runs,...spec,o.count].join(',')
 })).join('\n')
}
const productIndexes=new WeakMap()
export function parseOrders(text,db){
 if(!productIndexes.has(db))productIndexes.set(db,new Map(Object.entries(db).filter(([,v])=>v.kind).map(([i,v])=>[v.name.toLowerCase(),i])))
 const data={},orders={},bad=[],rows=[],byName=productIndexes.get(db)
 for(const [n,raw] of text.split(/\r?\n/).entries()){
  const line=raw.trim().replace(/\u00a0/g,' ')
  if(/^\|[ :|\-]+\|$/.test(line))continue
  if(!line||/^(item|product|name)[\s,]+runs\b/i.test(line))continue
  const cols=columns(line.startsWith('|')?line.slice(1).replace(/\|$/,'').split('|').map(x=>x.trim()).join('\t'):line)
  if(cols.length===4){
   const split=cols[2].match(/^(.+?)\s+(Intact|Wrecked|Malfunctioning)$/i)
   if(split)cols.splice(2,1,split[1],split[2])
  }
  const error=message=>bad.push('Line '+(n+1)+' · '+message)
  function record(id,total,order){
   try{addOrder(data,orders,id,total,order)}
   catch(e){error(e.message);return}
   const fixed=fixedCopy(id,db)
   rows.push({line:n,id,runs:order?.runs??(fixed?1:total),jobs:order?.count??(fixed?total:'Auto'),
    decryptor:db[id].copies?(order?.decryptor??'None'):'—',
    relic:db[id].tech===3?(order?.relic??'Wrecked'):'—'})
  }
  if(cols.length===1){
   const single=parseList(line,db,'targets')
   if(single.bad.length){error(line);continue}
   for(const [i,q] of Object.entries(single.data)){
    record(i,q)
   }
   continue
  }
  const id=byName.get(cols[0].toLowerCase())||(/^\d+$/.test(cols[0])&&db[cols[0]]?.kind?cols[0]:null)
  if(!id){error('Unknown product '+cols[0]);continue}
  const v=db[id],runs=Number(cols[1].replaceAll(',',''))
  const count=cols.length===2?1:Number(cols.at(-1).replace(/^[×x]\s*/i,'').replaceAll(',',''))
  if(!Number.isSafeInteger(runs)||!Number.isSafeInteger(count)||count<1||runs<1||!Number.isSafeInteger(count*runs)){error('Enter positive whole runs and jobs for '+v.name);continue}
  if(cols.length===2){record(id,runs);continue}
  const o={runs,count}
  if(cols.length===5&&!v.copies&&v.kind==='manufacturing'){
   o.me=Number(cols[2].replace(/%$/,''));o.te=Number(cols[3].replace(/%$/,''))
   if(!cols[2]||!cols[3]||!Number.isInteger(o.me)||o.me<0||o.me>10||!Number.isInteger(o.te)||o.te<0||o.te>20){error('Use ME 0–10 and TE 0–20 for '+v.name);continue}
  }else if(v.copies&&(cols.length===4||cols.length===5&&v.tech===3)){
   const label=cols[2].replace(/\s+/g,' ').replace(/ Decryptor$/i,'').trim().toLowerCase()
   o.decryptor=Object.keys(decryptors).find(k=>k.toLowerCase()===(label||'none'))
   if(!o.decryptor){error('Unknown decryptor '+cols[2]);continue}
   if(v.tech===3){
    o.relic=cols.length===4?'Wrecked':Object.keys(v.copies).find(k=>k.toLowerCase()===cols[3].toLowerCase())
    if(!o.relic){error('Use Intact, Malfunctioning or Wrecked before the job count');continue}
   }
   const {cap}=blueprint(v,o)
   if(runs>cap){error(v.name+' allows '+cap+' runs per BPC with '+o.decryptor+'. Reduce runs and increase jobs.');continue}
  }else if(cols.length!==3){error('Check columns for '+v.name);continue}
  else if(v.copies&&runs>blueprint(v).cap){error(v.name+' allows '+blueprint(v).cap+' runs per BPC without a decryptor.');continue}
  record(id,runs*o.count,o)
 }
 return {data,orders,bad,rows}
}
export const profile={buyTypes:['sub1','fuel','ram','capitalParts']}
export function shouldBuild(id,db,targets,c){
 if(!db[id].kind)return false
 if(targets[id])return true
 if(c.sourcing[id])return c.sourcing[id]==='build'
 return !c.buyTypes.includes(productionType(id,db))
}
export const defaults={
 ...industryDefaults,invention:{skills:{},index:0,industry:4},stages:defaultStages,saleTax:3.375,brokerFee:2,blackTheme:false,priority:'batches',manufacturing:450,reaction:450,
 buyTypes:['fuel'],sourcing:{},market:'1049588174021',side:'sell'
}
export const example=()=>({targets:{16670:2291,16678:2050,16683:1416},stock:'',reserve:'',demo:true})
export const empty=()=>({targets:{},stock:'',reserve:''})
const nameIndexes=new WeakMap()
export function parseList(text,db,mode='stock'){
 if(!text.trim())return {data:{},bad:[]}
 if(!nameIndexes.has(db))nameIndexes.set(db,new Map(Object.entries(db).map(([i,v])=>[v.name.toLowerCase(),i])))
 const byName=nameIndexes.get(db)
 const data={},bad=[]
 for(const line of text.split(/\r?\n/)){
  const s=line.trim(); if(!s)continue
  const f=s.split(/\t+/), whole=byName.get(s.toLowerCase())
  const suffix=s.match(/^(.+?)[ ,;]+[x×]?\s*([\d,.]+)$/i)
  const prefix=s.match(/^([\d,.]+)\s*[x×]?\s+(.+)$/i)
  const key=whole?s:f.length>1?f[0]:suffix?.[1]??prefix?.[2]
  const value=whole?1:f.length>1?f[1]:suffix?.[2]??prefix?.[1]
  let id=byName.get(key?.trim().toLowerCase())||(/^\d+$/.test(key)&&db[key]?key:null)
  const num=Number(String(value).replace(/[ ,]/g,''))
  if(!id||mode==='targets'&&!db[id].kind||!(num>0)||!Number.isFinite(num)||!Number.isSafeInteger(num)){bad.push(s);continue}
  if(!Number.isSafeInteger((data[id]||0)+num)){bad.push(s);continue}
  data[id]=(data[id]||0)+num
 }
 return {data,bad}
}
export function units(q,runs,factor){
 return Math.max(runs,Math.ceil(Math.round(q*runs*factor*100)/100))
}
export function allocate(list,limit,assigned){
 const auto=[]
 for(const j of list){
  // Fixed job sizes reserve slots before automatic allocation.
  j.fixed=j.size
  const minimum=j.eff.bpc?Math.ceil(j.need/j.eff.bpc.cap):1
  j.slots=Math.max(minimum,j.fixed?Math.ceil(j.need/j.fixed):1)
  if(!j.fixed){
   if(assigned)j.slots=Math.max(j.slots,Math.min(j.need,assigned.get(j.key)||1))
   auto.push(j)
  }
 }
 let free=limit-list.reduce((s,j)=>s+j.slots,0)
 const reaction=auto[0]?.kind==='reaction'
 // The work average is informative only. A split can finish below it.
 const available=free+auto.length
 const targetDays=reaction&&available>0
  ?auto.reduce((sum,j)=>sum+j.need*j.eff.sec,0)/available/86400:0
 // Reduce the longest actual job first. Jump over slot counts that give
 // the same number of whole runs, so a plateau cannot waste capacity.
 while(!assigned&&free>0){
  let pick=null,extra=0,longest=0,bestGain=0
  for(const j of auto){
   const runs=Math.ceil(j.need/j.slots)
   if(runs<=1)continue
   const slots=Math.ceil(j.need/(runs-1))
   const cost=slots-j.slots
   if(cost>free)continue
   const duration=runs*j.eff.sec
   const next=Math.ceil(j.need/slots)
   const gain=(runs-next)*j.eff.sec/cost
   if(duration>longest||duration===longest&&gain>bestGain){
    pick=j;extra=cost;longest=duration;bestGain=gain
   }
  }
  if(!pick)break
  pick.slots+=extra;free-=extra
 }
 for(const j of list){
  j.runs=j.fixed||Math.ceil(j.need/j.slots)
  if(j.eff.bpc&&j.runs>j.eff.bpc.cap)throw Error(j.name+' allows at most '+j.eff.bpc.cap+' runs per copy. Check the product order.')
  j.total=j.slots*j.runs
  j.duration=j.runs*j.eff.sec
 }
 return targetDays
}

// Fill partial batches before opening a new one, even across different BPCs.
// Count full repeats arithmetically so a large order stays cheap to schedule.
function pack(jobs,limit){
 let count=0,longest=0,seconds=0
 for(const j of jobs){
  j.wave=1+Math.floor(count/limit)
  j.startSlot=count%limit
  count+=j.slots
  j.endWave=Math.ceil(count/limit)
  longest=Math.max(longest,j.duration)
  const full=Math.floor((j.startSlot+j.slots)/limit)
  if(full){
   seconds+=longest+(full-1)*j.duration
   longest=count%limit?j.duration:0
  }
 }
 return {peak:Math.min(count,limit),seconds:seconds+longest,waves:Math.ceil(count/limit)}
}
// Plan backwards from consumers to suppliers. A reaction keeps its own tier
// even when it supplies multiple manufacturing chains of different lengths.
function* productionGroups(db,targets,build,byType){
 const parents=new Map(),children=new Map(),visiting=new Set()
 function visit(id){
  if(visiting.has(id))throw Error('Circular recipe at '+db[id].name+'. Set it to Buy in Industry config.')
  if(children.has(id))return
  visiting.add(id)
  const inputs=build(id)?Object.keys(db[id].mats):[]
  children.set(id,inputs)
  for(const input of inputs){
   parents.set(input,(parents.get(input)||0)+1)
   visit(input)
  }
  visiting.delete(id)
 }
 Object.keys(targets).forEach(visit)
 const ready=new Map()
 function enqueue(id){
  // Separate slot pools even if the user combines both activities in a stage.
  const stage=build(id)?2*byType.get(productionType(id,db))+Number(db[id].kind==='manufacturing'):0
  if(!ready.has(stage))ready.set(stage,[])
  ready.get(stage).push(id)
 }
 for(const id of children.keys())if(!parents.has(id))enqueue(id)
 while(ready.size){
  // Higher stages calculate first, so lower tiers include ALL rounded demand.
  // Dependency layers determine quantities only. Each stage shares one pool.
  const number=Math.max(...ready.keys())
  const ids=ready.get(number)
  ready.delete(number)
  yield {number,ids}
  for(const id of ids)for(const input of children.get(id)){
   const left=parents.get(input)-1
   parents.set(input,left)
   if(!left)enqueue(input)
  }
 }
}

// A split changes whole-run rounding and hence the demand for suppliers.
// Recompute demand with the shared stage allocation until the slot counts
// match. In a rounding cycle retain a feasible allocation, never extra batches.
export function plan(db,p,c,adjustedPrices){
 const stages=c.stages??defaultStages,byType=stageAssignments(stages)
 // Dependencies, stock and per-order bonuses stay fixed across rounding passes.
 const build=id=>shouldBuild(id,db,p.targets,c)
 const inputs={build,groups:[...productionGroups(db,p.targets,build,byType)],
  stock:parseList(p.stock,db),reserve:parseList(p.reserve,db),effects:new Map()}
 const assigned=new Map(),partitions=new Map()
 for(let pass=0;;pass++){
  const result=calculate(db,p,c,adjustedPrices,assigned,inputs,partitions)
  let changed=false
  for(const s of result.stages){
   if(s.layout)continue
   const limit=c[s.kind]
   let counts=s.pending
   if(!counts){
    if(s.layers===1&&!assigned.has(s.number))continue
    const proposed=s.jobs.map(j=>({...j}))
    s.targetDays=allocate(proposed,limit)
    counts=new Map(proposed.map(j=>[j.key,j.slots]))
   }
   if(s.jobs.every(j=>counts.get(j.key)===j.slots))continue
   // Rounding in a shared dependency stage can cycle. Fall back to
   // mandatory counts if the current assignment needs extra batches.
   if(pass>=6){
    const required=s.jobs.reduce((n,j)=>n+minimumJobs(j),0)
    if(s.waves<=Math.ceil(required/limit))continue
    counts=new Map()
   }
   assigned.set(s.number,counts)
   changed=true
  }
  if(!changed)return presentStages(result,stages,db)
 }
}

// Combine independent activity schedules for display only after balancing.
function presentStages(result,definitions,db){
 const grouped=new Map()
 for(const pool of result.stages){
  const number=Math.floor(pool.number/2)
  for(const job of pool.jobs)job.stage=number
  const stage=grouped.get(number)
  if(!stage){
   grouped.set(number,{...pool,number,name:definitions[number-1].name,display:grouped.size+1})
   continue
  }
  stage.pools=[{...stage},pool]
  stage.kind='mixed'
  stage.jobs=stage.jobs.concat(pool.jobs)
  stage[pool.kind]=pool.peak
  stage.times={...stage.times,[pool.kind]:pool.seconds}
  stage.fee=stage.fee==null||pool.fee==null?null:stage.fee+pool.fee
  for(const k of ['seconds','peak','waves','targetDays'])stage[k]=Math.max(stage[k],pool[k])
 }
 result.stages=[...grouped.values()]
 // Only shorten the combined default title. Keep custom stage names intact.
 for(const s of result.stages){
  if(s.name!==defaultStages[2].name)continue
  const types=new Set(s.jobs.map(j=>productionType(j.id,db)))
  if(types.size===1&&types.has('molecular'))s.name='Molecular-Forged reactions'
  if(types.size===1&&types.has('biochemical'))s.name='Biochemical reactions'
 }
 return result
}

function calculate(db,p,c,adjustedPrices,assigned,inputs,partitions){
 const {stock,reserve,build,groups:layers,effects}=inputs
 const demand={},targets=p.targets
 const shopping=[],surplus=[],used=[],pools=new Map()
 let peak=0,extra=0,total=0
 const queues={manufacturing:0,reaction:0}
 for(const {number,ids} of layers){
  const jobs=[]
  for(const id of ids){
   const v=db[id],gross=demand[id]||0,keep=reserve.data[id]||0
   if(!gross&&!targets[id])continue
   const available=stock.data[id]||0,taken=Math.min(gross,Math.max(0,available-keep))
   const net=Math.max(0,gross+keep-available),target=(targets[id]||0)*(v.out||1),qty=target+net
   if(taken)used.push({id,gross,taken,available,keep})
   if(!qty)continue
   if(!Number.isSafeInteger(qty))throw Error('Quantity exceeds the safe integer range. Reduce target runs.')
   if(!build(id)){shopping.push({id,gross,keep,available,taken,qty,volume:qty*v.vol});continue}
   const groups=parts(targets[id],p.orders?.[id])
   if(!groups.length)groups.push({total:0})
   // Count shared input demand and stock once, preferring an automatic group.
   const owner=Math.max(0,groups.findIndex(g=>!g.order?.runs))
   for(const [index,group] of groups.entries()){
   const order=group.order,primary=index===owner
   const unitsWanted=group.total*v.out,required=unitsWanted+(primary?net:0)
   const key=id+'-'+index
   if(!effects.has(key))effects.set(key,efficiency(v,c,{},order))
   const eff=effects.get(key)
   if(eff.bpc&&order?.runs>eff.bpc.cap)throw Error(v.name+' allows '+eff.bpc.cap+' runs per copy. Edit the product runs.')
   // Ordinary T1 hulls balance freely. A quantity-only copy order is one copy per hull.
   const size=order && balancesHull(id,db)?0:(order?.runs||(fixedCopy(id,db)?1:0))
   jobs.push({id,key,size,order,name:v.name,kind:v.kind,gross:primary?gross:0,available,keep,taken:primary?taken:0,qty:required,target:unitsWanted,eff,need:Math.ceil(required/v.out),inputs:[]})
   }
  }
  if(!jobs.length)continue
  jobs.sort((a,b)=>b.need*b.eff.sec-a.need*a.eff.sec||a.name.localeCompare(b.name))
  const kind=jobs[0].kind
  const targetDays=allocate(jobs,c[kind],assigned.get(number))
  if(!pools.has(number))pools.set(number,{number,kind,jobs:[],layers:0,targetDays,fee:0})
  const stage=pools.get(number)
  stage.layers++
  for(const j of jobs)j.layer=stage.layers
  stage.jobs.unshift(...jobs)
  for(const j of jobs){
   const v=db[j.id]
   j.fee=installation(v,j.eff,j.runs,j.slots,adjustedPrices)
   j.stage=number
   stage.fee=stage.fee==null||j.fee.total==null?null:stage.fee+j.fee.total
   j.made=j.total*v.out
   if(!Number.isSafeInteger(j.made))throw Error('Planned output is too large. Reduce the number of runs.')
   j.spare=j.made-j.qty
   extra+=j.total-j.need;total+=j.total
   if(j.spare)surplus.push(j)
   for(const [i,q] of Object.entries(v.mats)){
    const per=units(q,j.runs,j.eff.factor),amount=per*j.slots
    demand[i]=(demand[i]||0)+amount
    j.inputs.push({id:i,per,amount})
   }
  }
 }
 const stages=[...pools.values()].sort((a,b)=>a.number-b.number)
 for(const [index,s] of stages.entries()){
  const limit=c[s.kind]
  let pool
  if(c.priority==='time'||s.jobs.reduce((sum,j)=>sum+minimumJobs(j),0)>limit){
   // Supplier layers must still precede consumers in custom stages.
   s.jobs.sort((a,b)=>b.layer-a.layer||workload(b)-workload(a)||a.name.localeCompare(b.name))
   // A supplier's demand can change between rounding passes. Reuse
   // only the cuts and counts for an identical, ordered workload.
   const signature=s.jobs.map(j=>[j.key,j.need,j.fixed,j.eff.sec].join(':')).join('|')
   let cached=partitions.get(s.number)
   if(!cached||cached.signature!==signature){
    cached={signature,solution:partition(s.jobs,limit,c.priority)}
    partitions.set(s.number,cached)
   }
   const solution=cached.solution
   if(solution){
    if(s.jobs.every(j=>j.slots===solution.counts.get(j.key)))pool=place(s.jobs,solution.cuts)
    else s.pending=solution.counts
   }
  }
  pool??=pack(s.jobs,limit)
  Object.assign(s,pool,{display:index+1,manufacturing:0,reaction:0,times:{manufacturing:0,reaction:0}})
  s[s.kind]=pool.peak
  s.times[s.kind]=pool.seconds
  queues[s.kind]+=pool.seconds
  peak=Math.max(peak,pool.peak)
 }
 const fees=stages.some(s=>s.fee==null)?null:stages.reduce((n,s)=>n+s.fee,0)
 shopping.sort((a,b)=>db[a.id].name.localeCompare(db[b.id].name))
 // Steady-state production allows both slot pools to operate concurrently.
 const seconds=Math.max(queues.manufacturing,queues.reaction)
 return {stages,fees,shopping,used,surplus,peak,queues,seconds,extra,total,stock,reserve,jobs:stages.flatMap(s=>s.jobs)}
}

// Keep dependencies in order. Only the rows inside a batch can change order.
function batchRow(job,slots,offset){
   const total=slots*job.runs
   const need=Math.min(total,Math.max(0,job.need-offset*job.runs))
   const cost=job.fee.per==null?null:job.fee.per*slots
   return {...job,slots,total,need,extra:total-need,cost,made:total*(job.made/job.total)}
}
export function* scheduleBatches(stage,[key,dir]){
 function sorted(batch){
  if(key)batch.rows.sort((a,b)=>{
   if(a[key]==null||b[key]==null)return Number(a[key]==null)-Number(b[key]==null)
   return dir*(key==='name'?a.name.localeCompare(b.name):a[key]-b[key])
  })
  return batch
 }
 if(stage.pools){
  const pools=stage.pools.map(s=>scheduleBatches(s,[null,1]))
  for(let number=1;number<=stage.waves;number++){
   const active=pools.map(it=>it.next().value).filter(Boolean)
   yield sorted({number,rows:active.flatMap(b=>b.rows),slots:active.reduce((n,b)=>n+b.slots,0),
    seconds:Math.max(...active.map(b=>b.seconds))})
  }
  return
 }
 if(stage.layout){
  for(const {number,slots,seconds,entries,repeat=1} of stage.layout)
   for(let i=0;i<repeat;i++)
    yield sorted({number:number+i,slots,seconds,rows:entries.map(e=>batchRow(e.job,e.slots,e.offset+i*e.slots))})
  return
 }
 let batch
 for(const job of stage.jobs){
  for(let n=job.wave;n<=job.endWave;n++){
   if(batch?.number!==n){
    if(batch)yield sorted(batch)
    batch={number:n,slots:0,seconds:0,rows:[]}
   }
   const offset=Math.max(0,(n-job.wave)*stage.peak-job.startSlot)
   const slots=Math.min(stage.peak-(n===job.wave?job.startSlot:0),job.slots-offset)
   batch.rows.push(batchRow(job,slots,offset))
   batch.slots+=slots
   batch.seconds=Math.max(batch.seconds,job.duration)
  }
 }
 if(batch)yield sorted(batch)
}

export function batchSlots(s,fmt=String){
 const parts=[]
 for(const kind of ['reaction','manufacturing']){
  const pool=(s.pools||[s]).find(p=>p.kind===kind)
  if(!pool)continue
  const total=pool.jobs.reduce((n,j)=>n+j.slots,0)
  const label=n=>'('+fmt(n)+(kind==='reaction'?' R)':' M)')
  if(pool.layout){
   for(let i=0;i<pool.layout.length;){
    const n=pool.layout[i].slots
    let count=0
    while(pool.layout[i]?.slots===n)count+=pool.layout[i++].repeat??1
    if(count>20)parts.push(count+' × '+label(n))
    else for(let k=0;k<count;k++)parts.push(label(n))
   }
   continue
  }
  const full=Math.floor(total/pool.peak)
  if(full>20)parts.push(full+' × '+label(pool.peak))
  else for(let i=0;i<full;i++)parts.push(label(pool.peak))
  if(total%pool.peak)parts.push(label(total%pool.peak))
 }
 return parts.join(' + ')
}
