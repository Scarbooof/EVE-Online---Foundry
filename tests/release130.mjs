import test from 'node:test'
import assert from 'node:assert/strict'
import db from '../public/catalog.json' with {type:'json'}
import cfg from '../lib/loadout.json' with {type:'json'}
import {empty,plan,appendOrders,scheduleBatches} from '../lib/plan.mjs'
import {productionType,productionTypes} from '../lib/stages.mjs'
import {invent,parseInvention} from '../lib/invention.mjs'
import {copyBonuses,inventionBonuses,labs,efficiency} from '../lib/industry.mjs'

test('Production scheduling priority never changes copying or invention',()=>{
 const text='Cerberus,2,Accelerant,120\nIshtar,1\nVulture,1\nPaladin,1\nTengu,27,Optimized Augmentation,Intact,5'
 const orders=parseInvention(text,db),stock=parseInvention('',db,true)
 assert.deepEqual(orders.bad,[])
 for(const scienceSlots of [1,2,4,5,10]){
  const run=priority=>invent(db,orders,stock,{...cfg,scienceSlots,priority})
  const p=run('batches')
  assert.deepEqual(p,run('time'))
  for(const [rows,seconds] of [[p.copies,p.copySeconds],[p.jobs,p.seconds]]){
   const waves=rows===p.jobs?[2,3].reduce((n,t)=>n+Math.ceil(rows.filter(r=>r.tech===t).reduce((n,r)=>n+(t===2?r.slots*r.repeat:1),0)/scienceSlots),0):Math.ceil(rows.length/scienceSlots)
   assert.equal(Math.max(...rows.map(r=>r.wave+(r.repeat??1)-1)),waves)
   let time=0
   for(let i=1;i<=waves;i++){
    const batch=rows.filter(r=>r.wave<=i&&i<r.wave+(r.repeat??1))
    assert.ok(batch.reduce((a,b)=>a+b.slots,0)<=scienceSlots)
    time+=Math.max(...batch.map(r=>r.seconds))
    for(const r of batch){
     const required=r.requiredRuns??r.buy
     if(r.tech===2){
      assert.equal(r.planned,r.runs*r.slots*r.repeat)
      continue
     }
     assert.equal(r.runs,r.perCopy?Math.ceil(r.copyCount/r.slots)*r.perCopy:Math.ceil(required/r.slots))
     assert.ok(r.planned>=required)
     assert.equal(r.planned,r.runs*r.slots)
    }
   }
   assert.equal(time,seconds)
  }
 }
})

test('All research rigs, security bands and implants isolate copy and invention effects',()=>{
 const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,a+' versus '+b)
 for(const [id,r] of Object.entries(labs))for(const security of [0,1,2])for(const copyImplant of [0,1,3,5]){
  const [hull,te,cost]=({2:['Raitaru',.85,.97],3:['Azbel',.8,.96],4:['Sotiyo',.7,.95]})[r.size]
  const c={...cfg,lab:{hull,security,rigs:[id,'','']},copyImplant,scienceLevel:3,invention:{...cfg.invention,industry:2}}
  for(const copy of [true,false]){
   const actual=copy?copyBonuses(c):inventionBonuses(c)
   const scale=r.activities.includes(copy?'copying':'invention')?[1,1.9,2.1][security]:0
   close(actual.duration,te*.94*(copy ? .85*(1-copyImplant/100):1)*(1-r.time*scale/100))
   close(actual.cost,cost*(1-r.cost*scale/100))
  }
 }
})

test('Each product type reconciles its inputs, cost and wave time under both production priorities',()=>{
 const found=new Map()
 for(const id in db)if(db[id].kind)found.set(productionType(id,db),id)
 assert.deepEqual([...found.keys()].sort(),Object.keys(productionTypes).sort())
 const text=[...found.values()].map(id=>id+',7').join('\n')
 const order={...empty(),...appendOrders(empty(),text,db)}
 const prices=Object.fromEntries(Object.keys(db).map(id=>[id,789.123]))
 for(const priority of ['batches','time']){
  const c={...cfg,priority,manufacturing:6,reaction:4}
  const p=plan(db,order,c,prices)
  const queues={reaction:0,manufacturing:0},demand={}
  let fees=0
  for(const stage of p.stages){
   let time=0
   for(const b of scheduleBatches(stage,[null,1])){
    assert.ok(b.slots<=c[stage.kind])
    time+=Math.max(...b.rows.map(r=>r.duration))
   }
   assert.ok(Math.abs(stage.seconds-time)<.001)
   queues[stage.kind]+=time
   for(const j of stage.jobs){
    const v=db[j.id],e=efficiency(v,c,{},j.order)
    assert.equal(j.total,j.slots*j.runs)
    assert.equal(j.spare,j.total*v.out-j.qty)
    assert.ok(j.total>=j.need)
    const eiv=Object.values(v.mats).reduce((s,q)=>s+q*789.123,0)*j.runs
    fees+=Math.round(eiv*(e.index*e.indexFactor+e.tax+e.scc)/100)*j.slots
    for(const [id,q] of Object.entries(v.mats)){
     const per=Math.max(j.runs,Math.ceil(Math.round(q*j.runs*e.factor*100)/100))
     demand[id]=(demand[id]||0)+per*j.slots
    }
   }
  }
  assert.equal(p.fees,fees)
  assert.ok(Math.abs(p.seconds-Math.max(...Object.values(queues)))<.001)
  for(const r of [...p.jobs,...p.shopping])demand[r.id]=(demand[r.id]||0)-r.qty+(r.target||0)
  assert.deepEqual(Object.entries(demand).filter(([,qty])=>qty),[])
 }
})
