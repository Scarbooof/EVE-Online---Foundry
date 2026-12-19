import test from 'node:test'
import assert from 'node:assert/strict'
import db from '../public/catalog.json' with {type:'json'}
import {productionType,productionTypes,sourcingTypes} from '../lib/stages.mjs'
import {plan,defaults,profile,empty,shouldBuild,scheduleBatches} from '../lib/plan.mjs'
import {writeSettings,readSettings} from '../lib/settings.mjs'
const ids=Object.keys(db).filter(i=>db[i].kind)
test('Every buildable recipe uses exactly its own sourcing checkbox, with override and target precedence',()=>{
 assert.equal(sourcingTypes.length,24)
 assert.deepEqual(new Set(sourcingTypes),new Set(Object.keys(productionTypes)))
 for(const type of sourcingTypes){
  const c={...defaults,buyTypes:[type]}
  assert.deepEqual(readSettings(writeSettings(c,db),db),c)
  for(const id of ids){
   assert.equal(shouldBuild(id,db,{},c),productionType(id,db)!==type,db[id].name)
   if(productionType(id,db)!==type)continue
   assert.equal(shouldBuild(id,db,{[id]:1},c),true)
   assert.equal(shouldBuild(id,db,{},{...c,sourcing:{[id]:'build'}}),true)
   assert.equal(shouldBuild(id,db,{},{...defaults,sourcing:{[id]:'buy'}}),false)
  }
 }
})
test('Legacy settings map to 24-type sourcing without losing exceptions',()=>{
 const file=JSON.parse(writeSettings({...defaults,sourcing:{587:'build'}},db))
 file.version=5
 delete file.settings.buyTypes
 Object.assign(file.settings,{buyGroups:[1136,332,873,913,334,4096,974],buyT1Hulls:true,prices:{}})
 const migrated=readSettings(JSON.stringify(file),db)
 assert.deepEqual(migrated.buyTypes,['sub1','fuel','ram','capitalParts','cap2Parts','advanced','molecular','polymer'])
 assert.equal(migrated.sourcing[587],'build')
})
import loadout from '../lib/loadout.json' with {type:'json'}
const setups=[
 {...profile},loadout,
 {buyTypes:sourcingTypes,manufacturing:1,reaction:1,saleTax:0},
 {buyTypes:[],manufacturing:7,reaction:4,manufacturingLevels:{3380:5},reactionLevel:3,mTax:1,mIndex:2.1,rIndex:4.2,
  facilities:[{id:'m',hull:'Sotiyo',security:2,rigs:['43704','','']},{id:'r',hull:'Tatara',security:1,rigs:['46497','','']}]}]
for(const [index,config] of setups.entries())test('Catalog balance and batch accounting for '+ids.length+' recipes, setup '+index,()=>{
 const c={...defaults,...config}
 for(const id of ids){
  const orders=index===0?1:3
  try{
   const r=plan(db,{...empty(),targets:{[id]:orders}},c)
   const balance=new Map([[id,-orders*db[id].out]])
   function add(i,n){balance.set(i,(balance.get(i)||0)+n)}
   assert.ok(r.jobs.some(j=>j.id===id))
   for(const j of r.jobs){
    assert.equal(j.made,j.slots*j.runs*db[j.id].out)
    assert.ok(j.made>=j.qty&&j.duration>0&&Number.isFinite(j.duration))
    assert.ok(!j.eff.bpc||j.runs<=j.eff.bpc.cap)
    add(j.id,j.made-j.spare)
    for(const [i,q] of Object.entries(db[j.id].mats)){
     const per=Math.max(j.runs,Math.ceil(Math.round(q*j.runs*j.eff.factor*100)/100))
     add(i,-per*j.slots)
    }
   }
   for(const row of r.shopping){
    assert.equal(row.volume,row.qty*db[row.id].vol)
    add(row.id,row.qty)
   }
   for(const [i,n] of balance)assert.equal(n,0,db[i].name)
   const totals={manufacturing:0,reaction:0}
   for(const s of r.stages){
    for(const batch of scheduleBatches(s,['name',1])){
     assert.ok(batch.slots>0)
     for(const kind of Object.keys(totals)){
      const rows=batch.rows.filter(j=>j.kind===kind)
      assert.ok(rows.reduce((n,j)=>n+j.slots,0)<=c[kind])
      totals[kind]+=Math.max(0,...rows.map(j=>j.duration))
     }
    }
   }
   for(const k of Object.keys(totals))assert.ok(Math.abs(r.queues[k]-totals[k])<.001)
   assert.ok(Math.abs(r.seconds-Math.max(...Object.values(totals)))<0.001)
   if(r.fees!=null)assert.equal(r.fees,r.jobs.reduce((n,j)=>n+j.fee.total,0))
  }catch(e){throw Error(id+' '+db[id].name+' '+e.message,{cause:e})}
 }
})

import {appendOrders,batchSlots} from '../lib/plan.mjs'
import {estimates,CJ,JITA} from '../lib/pricing.mjs'
import {comparisonRow} from '../lib/comparison.mjs'

test('Default structure order, draft persistence and mixed batch counts',()=>{
 assert.equal(loadout.lab.hull,'Sotiyo')
 assert.deepEqual(loadout.facilities.map(f=>f.name),['Small','Medium','Large','T1 Capital','Supercapital','Equipment/Drone','Ammo/Structure','Advanced Component','Capital Component','Composite','Biochemical','Hybrid'])
 assert.deepEqual(readSettings(writeSettings(loadout,db),db),loadout)
 const inputs=appendOrders(empty(),'Ishtar,2,Accelerant,23\nTengu,10,None,Malfunctioning,12\nRagnarok,25',db)
 const r=plan(db,{...empty(),...inputs},loadout)
 assert.deepEqual(loadout.stages[0].types,['intermediate'])
 assert.ok(r.stages.some(s=>s.name==='Intermediate reactions'))
 const combined=structuredClone(loadout)
 combined.stages[6].types.push(...combined.stages.shift().types)
 const mixed=plan(db,{...empty(),...inputs},combined).stages.find(s=>s.kind==='mixed')
 assert.ok(mixed)
 for(const stage of r.stages){
  const expected=[]
  for(const kind of ['reaction','manufacturing']){
   for(const batch of scheduleBatches(stage,[null,1])){
    const count=batch.rows.reduce((n,row)=>n+(row.kind===kind?row.slots:0),0)
    if(count)expected.push('('+count+(kind==='reaction'?' R)':' M)'))
   }
  }
  const expanded=batchSlots(stage).split(' + ').flatMap(part=>{
   const match=part.match(/^(\d+) × (.+)$/)
   return match?Array(Number(match[1])).fill(match[2]):[part]
  })
  assert.deepEqual(expanded,expected)
 }
})

test('Both market stations and sides charge fees once, excluding freight and surplus from profit',()=>{
 const p={targets:{587:2}},r={fees:100,shopping:[{id:34,qty:3}],surplus:[{id:35,spare:4}]}
 for(const [market,saleMarket] of [[JITA,CJ],[CJ,JITA]]){
  const q={buy:10000,sell:12000}
  const cache={[market]:{34:q},[saleMarket]:{587:q,35:q}}
  for(const side of ['buy','sell'])for(const saleSide of ['buy','sell']){
   const c={...loadout,side,saleSide,market,saleMarket}
   const a=estimates(p,db,c,r,cache)
   assert.equal(a.materials,side==='buy'?30600:36000)
   assert.equal(a.sales,saleSide==='buy'?19325:22710)
   assert.equal(a.net,a.sales-a.materials-100)
   assert.equal(a.surplus,q[saleSide]*4)
   assert.equal(a.outputs[0].volume,db[587].vol*2)
   assert.equal(a.outputs[0].total,a.gross)
   const quotes={[CJ]:{34:q},[JITA]:{34:q}}
   const row=comparisonRow({id:34,volume:2},quotes,700,3,side,saleSide,c,'broker')
   assert.equal(row.local,a.materials/3)
   assert.equal(row.delivered,(saleSide==='buy'?10200:12000)+1400)
   const raw=comparisonRow({id:34,volume:2},quotes,700,3,side,saleSide,c,'none')
   assert.equal(raw.jita,q[saleSide])
   assert.equal(raw.local,q[side])
  }
  delete cache[saleMarket][35]
  const a=estimates(p,db,{...loadout,market,saleMarket},r,cache)
  assert.equal(a.surplus,null)
  assert.equal(a.missingSurplus,1)
  assert.ok(Number.isFinite(a.net))
 }
})
test('Legacy combined fees and different reaction taxes migrate without changing existing refinery costs',()=>{
 const old={...loadout,rTax:2,saleTax:6}
 delete old.brokerFee
 const c=readSettings(JSON.stringify({format:'foundry-industry-settings',version:6,settings:old}),db)
 assert.equal(c.saleTax+c.brokerFee,6)
 assert.equal(c.facilities.at(-1).tax,2)
 assert.equal(c.mTax,1)
})

import {summaryISK,sortedResults} from '../lib/pricing.mjs'
test('Summary rounds only displayed ISK and scales negative profits and large values',()=>{
 assert.equal(summaryISK(1937287409),'1,937,287,409 ISK (1.94 Bil)')
 assert.equal(summaryISK(-2300000.52),'-2,300,001 ISK (-2.30 Mil)')
 assert.equal(summaryISK(1e12),'1,000,000,000,000 ISK (1.00 Tril)')
 assert.equal(summaryISK(123.5),'124 ISK')
 assert.equal(summaryISK(null),'—')
})
test('Surplus sorts both ways without reordering the schedule',()=>{
 const rows=[{name:'Z',qty:2,made:20,spare:18},{name:'A',qty:10,made:12,spare:2}]
 for(const key of ['name','qty','made','spare']){
  const first=key==='qty'?'Z':'A'
  assert.equal(sortedResults(rows,[key,1])[0].name,first)
  assert.equal(sortedResults(rows,[key,-1])[1].name,first)
 }
 assert.equal(rows[0].name,'Z')
})
test('Surplus row prices use spare units at the selected market and missing prices sort last',()=>{
 const c={...loadout,saleMarket:JITA,saleSide:'buy'}
 const cache={[JITA]:{34:{buy:3,sell:7},35:{buy:4}},[CJ]:{34:{buy:6}}}
 const surplus=[{id:34,spare:2},{id:35,spare:4}]
 const calc=()=>estimates({targets:{}},db,c,{shopping:[],surplus,fees:0},cache)
 assert.equal(calc().surplus,22)
 surplus.push({id:36,spare:1})
 const {surplusRows}=calc()
 assert.deepEqual(surplusRows.map(j=>j.volume),surplus.map(j=>j.spare*db[j.id].vol))
 assert.deepEqual(sortedResults(surplusRows,["unit",1]).map(j=>j.unit),[3,4,null])
 assert.deepEqual(sortedResults(surplusRows,['price',1]).map(j=>j.price),[6,16,null])
 assert.deepEqual(sortedResults(surplusRows,['price',-1]).map(j=>j.price),[16,6,null])
})

import {defaultStages,stageAssignments,moveProductionType,reorderStage,restoreStageDefaults} from '../lib/stages.mjs'
test('Only the previous default layout receives the intermediate stage repair',()=>{
 assert.deepEqual(loadout.stages,defaultStages)
 const prior=structuredClone(loadout)
 prior.stages.shift()
 prior.stages[5].types.push('intermediate')
 assert.deepEqual(restoreStageDefaults(prior),loadout)
 prior.stages[5].name='Custom'
 assert.equal(restoreStageDefaults(prior),prior)
})
test('Every possible card transfer and stage reorder keeps one assignment per type',()=>{
 const rows=[...defaultStages,{name:'Empty',types:[]}]
 for(const type of Object.keys(productionTypes))for(const i of rows.keys()){
  const next=moveProductionType(rows,type,i)
  assert.equal(stageAssignments(next).get(type),i+1)
  assert.deepEqual(reorderStage(next,i,0)[0],next[i])
 }
 assert.equal(moveProductionType(rows,'intermediate',99),rows)
})
test('Empty stages survive settings round trips and do not consume schedule time or numbers',()=>{
 const settings={...loadout,stages:[{name:'Empty',types:[]},...loadout.stages]}
 const restored=readSettings(writeSettings(settings,db),db)
 assert.deepEqual(restored.stages,settings.stages)
 const order={...empty(),...appendOrders(empty(),'Ishtar,2,Accelerant,3',db)}
 const before=plan(db,order,loadout),after=plan(db,order,restored)
 assert.deepEqual(after.queues,before.queues)
 assert.deepEqual(after.stages.map(s=>[s.display,s.name]),before.stages.map(s=>[s.display,s.name]))
})
test('Sales sort by all five fields without changing the plan',()=>{
 const rows=[{name:'Z',qty:2,unit:null,total:null,volume:3},{name:'A',qty:1,unit:5,total:5,volume:1}]
 for(const key of Object.keys(rows[0]))assert.equal(sortedResults(rows,[key,1])[0].name,'A')
 assert.equal(rows[0].name,'Z')
})

test('Scheduling priority survives export and defaults to batches for existing settings',()=>{
 const file=JSON.parse(writeSettings({...defaults,priority:'time'},db))
 assert.equal(readSettings(JSON.stringify(file),db).priority,'time')
 delete file.settings.priority
 assert.equal(readSettings(JSON.stringify(file),db).priority,'batches')
})
