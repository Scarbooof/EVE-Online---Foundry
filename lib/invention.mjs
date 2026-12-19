import {balanceScience} from './science.mjs'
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
 const cfg=c.invention,lab=inventionBonuses(c),groups=new Map(),surplus=[],jobs=[],requirements={}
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
  jobs.push({...r,...b,relic:r.relic,group,needed,mean,attempts,requiredRuns,chance,sec:recipe.sec*lab.duration,required:{},recipe})
 }
 const schedule=balanceScience(jobs,c.scienceSlots)
 const copying=copyBonuses(c)
 const charges=(v,index,bonus,runs,count)=>installation(v,{index,indexFactor:bonus.cost,tax:c.inventionTax,scc:c.scc},runs*.02,count,prices)
 for(const j of jobs){
  const {recipe,planned,slots,runs,required}=j
  function consume(id,qty){
   required[id]=(required[id]||0)+take(id,qty)
  }
  for(const [id,n] of Object.entries(recipe.mats))consume(id,planned*n)
  if(decrypt[j.decryptor])consume(decrypt[j.decryptor][0],planned)
  let left=planned
  for(const id of recipe.sources){
   const use=Math.min(left,inventory[id]||0)
   if(use){consume(id,use);left-=use}
  }
  if(left)consume(recipe.sources[0],left)
  // A slot may need consecutive installations when a source BPC runs out.
  const cap=items[recipe.sources[0]].limit||1
  j.fee=0
  for(const [count,size] of [[slots*Math.floor(runs/cap),cap],[slots,runs%cap]]){
   if(!count||!size)continue
   const fee=charges(db[j.id],cfg.index,lab,size,count)
   j.fee=sum(j.fee,fee.total)
   j.missing=fee.missing
  }
 }
 const copies=[]
 for(const [id,qty] of Object.entries(requirements)){
  const input=items[id],buy=qty-(stock.materials[id]||0)
  if(input.copy&&buy>0)copies.push({id,qty,buy,sec:input.sec*copying.duration,required:{}})
 }
 const {seconds:copySeconds}=balanceScience(copies,c.scienceSlots)
 copies.sort((a,b)=>a.wave-b.wave||b.seconds-a.seconds)
 for(const row of copies){
  const input=items[row.id]
  const job=charges(db[input.target],c.copyIndex,copying,row.runs,row.slots)
  row.fee=job.total
  row.missing=job.missing
  // Each original produces equal total runs. Count partial copies for
  // the few blueprints that consume materials per physical copy.
  const count=row.slots*Math.ceil(row.runs/input.limit)
  for(const [k,n] of Object.entries(input.mats||{}))row.required[k]=take(k,n*count)
 }
 for(const [id,qty] of Object.entries(inventory))if(qty&&!items[id].copy)surplus.push({id,qty})
 const materials=Object.entries(requirements).map(([id,qty])=>({id,qty,buy:Math.max(0,qty-(stock.materials[id]||0))}))
 return {jobs,materials,surplus,...schedule,copies,copySeconds,fees:jobs.map(j=>j.fee).reduce(sum,0)}
}
export function inventionCosts(plan,cache,c){
 const prices={},shopping=[]
 for(const row of plan.materials){
  if(!row.buy||items[row.id].copy)continue
  const {id,buy}=row
  const unit=purchasePrice(quote(cache[c.market]?.[id],c.side),c.side,c)
  prices[id]=unit
  shopping.push({...row,volume:buy*items[id].vol,unit,total:unit==null?null:unit*buy})
 }
 function priced(j){
  const materials=Object.entries(j.required).reduce((value,[id,n])=>sum(value,!n||items[id].copy?0:prices[id]==null?null:n*prices[id]),0)
  const total=sum(materials,j.fee)
  return {...j,materials,total,per:total==null?null:total/(j.buy?j.planned:j.needed*j.cap)}
 }
 const jobs=plan.jobs.map(priced).sort((a,b)=>a.wave-b.wave||b.seconds-a.seconds)
 const copies=plan.copies.map(priced)
 const purchase=shopping.map(r=>r.total).reduce(sum,0)
 const copyCost=copies.map(j=>j.fee).reduce(sum,0)
 return {...plan,jobs,shopping,copies,purchase,copyCost,total:sum(purchase,plan.fees)}
}
