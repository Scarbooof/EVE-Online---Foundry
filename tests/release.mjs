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
const setups=[
 {...profile},
 {buyTypes:sourcingTypes,manufacturing:1,reaction:1,saleTax:0},
 {buyTypes:[],manufacturing:7,reaction:4,mSkill:20,rSkill:12,mTax:1,rTax:2,mIndex:2.1,rIndex:4.2,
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
    const kind=s.jobs[0].kind
    for(const batch of scheduleBatches(s,['name',1])){
     assert.ok(batch.slots<=c[kind]&&batch.slots>0)
     totals[kind]+=Math.max(...batch.rows.map(j=>j.duration))
    }
   }
   assert.ok(Math.abs(r.seconds-Math.max(...Object.values(totals)))<0.001)
   if(r.fees!=null)assert.equal(r.fees,r.jobs.reduce((n,j)=>n+j.fee.total,0))
  }catch(e){throw Error(id+' '+db[id].name+' '+e.message,{cause:e})}
 }
})
