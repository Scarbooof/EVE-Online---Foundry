import {scheduleCopies,scheduleInvention} from './science.mjs'
import data from './invention.json' with {type:'json'}
import {parseOrders,parseList} from './plan.mjs'
import {adjusted,blueprint,installation,inventionBonuses,copyBonuses} from './industry.mjs'
import {purchasePrice,quote} from './pricing.mjs'
export const {recipes,skills,items,decrypt}=data
export function bpcInfo(db,row,output=false){
 const v=db[row.id]
 if(output)return {id:v.bp,name:v.name+" BPC"}
 if(row.qty)return {id:row.id,name:items[row.id].name.replace(/ Blueprint$/,' BPC')}
 const source=recipes[row.id][blueprint(v,row).relic].sources[0]
 if(items[source].copy)return {id:source,name:items[source].name.replace(/ Blueprint$/,' BPC')}
 // Ancient relics are not blueprints. Identify the resulting T3 copy instead.
 return {id:v.bp,name:v.name+' BPC'}
}
export const skill=(cfg,id)=>cfg.skills[id]??4

// Replace just the selected line. Preserve manual ME/TE and every other line.
export function editOrder(text,db,row,patch,invent=false){
 const lines=text.split(/\r?\n/),v=db[row.id]
 const r={...row,...patch}
 const b=blueprint(v,r)
 if(b&&(patch.decryptor||patch.relic)){
  r.runs=invent||row.runs===blueprint(v,row).cap?b.cap:Math.min(row.runs,b.cap)
 }
 const name=v.name.replaceAll('"','""')
 const fields=[name.includes(',')?'"'+name+'"':name,r.runs]
 if(r.jobs!=='Auto'){
  if(b){
   fields.push(r.decryptor==='None'?'None':r.decryptor+' Decryptor')
   if(v.tech===3)fields.push(r.relic)
  }else{
   const o=parseOrders(lines[row.line],db).orders[row.id]
   if(o?.me!=null)fields.push(o.me,o.te)
  }
  fields.push('x'+r.jobs)
 }
 lines[row.line]=fields.join(',')
 return lines.join('\n')
}

export function parseInvention(text,db,stock=false){
 const rows=[],bad=[],materials={}
 for(const [line,s] of text.split(/\r?\n/).entries()){
  if(!s.trim())continue
  const error=reason=>bad.push('Line '+(line+1)+' · '+reason)
  if(stock){
   const parsed=parseList(s,items)
   if(!parsed.bad.length){
    for(const [id,qty] of Object.entries(parsed.data)){
     materials[id]=(materials[id]||0)+qty
     rows.push({line,id,qty})
    }
    continue
   }
  }
  const parsed=parseOrders(s.replace(/ Blueprint(?: Copy)?(?=[,\t|])/i,''),db)
  if(parsed.bad.length){error(parsed.bad[0].replace(/^Line 1 · /,''));continue}
  for(const row of parsed.rows){
   if(!recipes[row.id]){error(db[row.id].name+' has no invention recipe.');continue}
   rows.push({...row,line})
  }
 }
 return {rows,bad,materials}
}
export function probability(recipe,decryptor,cfg){
 const science=recipe.science.map(id=>skill(cfg,id))
 const encryption=recipe.enc?skill(cfg,recipe.enc):0
 if(science.includes(0)||(recipe.enc&&!encryption))return 0
 const bonus=1+(science[0]+science[1])/30+encryption/40
 return Math.min(1,recipe.prob*bonus*(decrypt[decryptor]?.[1]??1))
}
const ceilRuns=value=>Math.ceil(value-Number.EPSILON*value*2)
const sum=(a,b)=>a==null||b==null?null:a+b
export function invent(db,orders,stock,c,prices=adjusted.prices){
 const cfg=c.invention,lab=inventionBonuses(c),groups=new Map(),surplus=[],packs=[],relics=[],requirements={}
 const inventory={...stock.materials}
 function take(id,qty){
  if(!Number.isSafeInteger(qty+(requirements[id]||0)))throw Error('Quantity too large for '+items[id].name)
  requirements[id]=(requirements[id]||0)+qty
  const used=Math.min(qty,inventory[id]||0)
  inventory[id]=(inventory[id]||0)-used
  return qty-used
 }
 const key=r=>[r.id,r.decryptor,r.relic].join('/')
 for(const r of orders.rows){
  if(!groups.has(key(r)))groups.set(key(r),[])
  groups.get(key(r)).push(r)
 }
 const owned=stock.rows.filter(r=>!r.qty).map(r=>({...r})).sort((a,b)=>a.runs-b.runs)
 const requests=new Map(),copying=copyBonuses(c)
 for(const [group,rows] of groups){
  const r=rows[0],v=db[r.id],b=blueprint(v,r),recipe=recipes[r.id][b.relic]
  let needed=0
  // Match the largest requirements first, using the smallest sufficient copy.
  for(const demand of rows.slice().sort((a,b)=>b.runs-a.runs)){
   let count=demand.jobs
   for(const held of owned){
    if(!count)break
    if(!held.jobs||key(held)!==group||held.runs<demand.runs)continue
    const used=Math.min(count,held.jobs)
    count-=used;held.jobs-=used
   }
   needed+=count
  }
  if(!needed)continue
  const chance=probability(recipe,r.decryptor,cfg)
  if(!chance)throw Error(v.name+' requires trained skills: '+[...recipe.science,recipe.enc].filter(Boolean).map(id=>skills[id]).join(', '))
  // Buffer the unrounded expectation once, after deducting owned BPCs.
  const mean=needed/chance,attempts=ceilRuns(mean)
  const requiredRuns=ceilRuns(mean*(c.inventionMultiplier??1))
  if(!Number.isSafeInteger(requiredRuns))throw Error('Order is too large for '+v.name)
  const job={...r,...b,relic:r.relic,group,needed,mean,attempts,requiredRuns,chance,sec:recipe.sec*lab.duration,recipe}
  const id=recipe.sources[0],source=items[id]
  if(!source.copy){
   relics.push({...job,tech:3,required:{}})
   continue
  }
  // Credit the pooled inventory first. Only newly made BPCs round up.
  let left=requiredRuns
  for(const key of recipe.sources){
   const held=Math.min(left,inventory[key]||0)
   if(!held)continue
   take(key,held)
   left-=held
   const cap=items[key].limit,count=Math.floor(held/cap)
   if(count)packs.push({...job,tech:2,runs:cap,count})
   if(held%cap)packs.push({...job,tech:2,runs:held%cap,count:1})
  }
  if(!left)continue
  const perCopy=source.limit,count=Math.ceil(left/perCopy)
  const row=requests.get(id)??{id,buy:0,copyCount:0,perCopy,
   maxSlots:c.bpoOverrides?.[id]??c.bpoDefault??1,sec:source.sec*copying.duration}
  row.buy+=left;row.copyCount+=count
  requests.set(id,row)
  take(id,count*perCopy)
  packs.push({...job,tech:2,runs:perCopy,count,sourceId:id})
 }
 const schedule=scheduleInvention(packs,relics,c.scienceSlots)
 const {jobs}=schedule
 const {copies,copySeconds}=scheduleCopies([...requests.values()],c.scienceSlots)
 const charges=(v,index,bonus,runs,count)=>installation(v,{index,indexFactor:bonus.cost,tax:c.inventionTax,scc:c.scc},runs*.02,count,prices)
 for(const j of jobs){
  const {recipe,planned,slots,runs,required}=j
  function consume(id,qty){
   required[id]=(required[id]||0)+take(id,qty)
  }
  for(const [id,n] of Object.entries(recipe.mats))consume(id,planned*n)
  if(decrypt[j.decryptor])consume(decrypt[j.decryptor][0],planned)
  if(j.tech===3)consume(recipe.sources[0],planned)
  else if(j.sourceId)required[j.sourceId]=planned
  const fee=j.tech===2?charges(db[j.id],cfg.index,lab,runs,slots*j.repeat):charges(db[j.id],cfg.index,lab,1,planned)
  j.fee=fee.total
  j.missing=fee.missing
 }
 copies.sort((a,b)=>a.wave-b.wave||b.seconds-a.seconds)
 for(const row of copies){
  const input=items[row.id]
  const job=charges(db[input.target],c.copyIndex,copying,row.runs,row.slots)
  row.fee=job.total
  row.missing=job.missing
  // Copy materials scale with physical copies, including rounded extras.
  const count=row.slots*row.copiesPerSlot
  for(const [k,n] of Object.entries(input.mats||{}))row.required[k]=take(k,n*count)
 }
 for(const [id,qty] of Object.entries(inventory))if(qty&&!items[id].copy)surplus.push({id,qty})
 const materials=Object.entries(requirements).map(([id,qty])=>({id,qty,buy:Math.max(0,qty-(stock.materials[id]||0))}))
 return {materials,surplus,...schedule,copies,copySeconds,fees:jobs.map(j=>j.fee).reduce(sum,0)}
}
export function inventionCosts(plan,cache,c){
 const prices={},shopping=[]
 for(const row of plan.materials){
  if(!row.buy||items[row.id].copy)continue
  const {id,buy}=row
  const unit=purchasePrice(quote(cache[c.market]?.[id],c.side),c.side,c)
  prices[id]=unit
  shopping.push({...row,name:items[id].name,volume:buy*items[id].vol,unit,total:unit==null?null:unit*buy})
 }
 function priced(j){
  const materials=Object.entries(j.required).reduce((value,[id,n])=>sum(value,!n||items[id].copy?0:prices[id]==null?null:n*prices[id]),0)
  const total=sum(materials,j.fee)
  return {...j,materials,total}
 }
 const jobs=plan.jobs.map(priced).sort((a,b)=>a.wave-b.wave||b.seconds-a.seconds)
 // Expected runs belong to the whole order. Show them once
 // and keep the cost per requested output run consistent across batches.
 const totals=new Map(),seen=new Set()
 for(const j of jobs)totals.set(j.group,sum(totals.has(j.group)?totals.get(j.group):0,j.total))
 for(const j of jobs){
  const cost=totals.get(j.group)
  j.per=cost==null?null:cost/(j.needed*j.cap)
  if(seen.has(j.group))j.attempts=null
  seen.add(j.group)
 }
 const copies=plan.copies.map(priced)
 const purchase=shopping.map(r=>r.total).reduce(sum,0)
 const copyCost=copies.map(j=>j.fee).reduce(sum,0)
 const surplus=plan.surplus.map(({id,qty})=>{
  const unit=quote(cache[c.saleMarket]?.[id],c.saleSide)
  return {id,qty,name:items[id].name,volume:qty*items[id].vol,unit,total:unit==null?null:qty*unit}
 })
 return {...plan,jobs,shopping,surplus,copies,purchase,copyCost,total:sum(purchase,plan.fees)}
}

const originals=Object.fromEntries(Object.entries(items).filter(([,v])=>v.copy))
export function parseBpos(text){
 const {data,bad}=parseList(text,originals)
 for(const [id,n] of Object.entries(data))if(n>10000)bad.push(originals[id].name+' (maximum 10,000)')
 return {data,bad}
}
