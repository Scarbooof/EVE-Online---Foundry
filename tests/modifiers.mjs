import test from 'node:test'
import assert from 'node:assert/strict'
import db from '../public/catalog.json' with {type:'json'}
import mod from '../lib/modifiers.json' with {type:'json'}
import {defaults} from '../lib/plan.mjs'
import {efficiency,rigGroup,bonuses,rigs,hulls,canUse,labBonuses,installation} from '../lib/industry.mjs'
import {invent,parseInvention,recipes,items} from '../lib/invention.mjs'
import {writeSettings,readSettings,upgradeHullSettings} from '../lib/settings.mjs'
const products=Object.values(db).filter(v=>v.kind)
const approx=(x,y)=>assert.ok(Math.abs(x-y)<1e-9*Math.max(1,Math.abs(y)),x+' vs '+y)
const prices=Object.fromEntries(Object.keys(db).map(id=>[id,101]))
const base=v=>Object.values(v.mats).reduce((n,q)=>n+101*q,0)
const m={id:'m',name:'M',hull:'Sotiyo',security:2,rigs:['37181','','']}
const r={id:'r',name:'R',hull:'Tatara',security:1,rigs:['46497','','']}
const c={...defaults,mTax:1,reactionTax:2,inventionTax:3,mIndex:4,rIndex:5,scc:6,
 facilities:[m,r],reactionLevel:3,
 manufacturingLevels:Object.fromEntries(Object.keys(mod.rates).filter(k=>k!=='45746').map(k=>[k,4])),
 lab:{hull:'Raitaru',security:2,rigs:['43879','43880','']},
 invention:{skills:{},index:7,industry:5}}
test('Every supported rig matches CCP material and time filters independently for each product',()=>{
 let n=0
 for(const [id,rig] of Object.entries(rigs)){
  if(rig.family.startsWith('Thukker'))continue
  const hull=Object.keys(hulls).find(h=>hulls[h].size===rig.size&&hulls[h].refinery===rig.rx)
  for(const security of rig.rx?[1,2]:[0,1,2]){
   const f={hull,security,rigs:[id,'','']}
   for(const v of products){
    const group=rigGroup(v)
    assert.ok(mod.targets[v.group])
    if(!canUse(f,group))continue
    const b=bonuses(f,group)
    const matches=k=>mod.rigFilters[id][k]?.some(t=>mod.targets[v.group].includes(t))
    const scale=(rig.rx?[0,1,1.1]:[1,1.9,2.1])[security]
    approx(b.material,hulls[hull].me*(1-(matches('material')?rig.me*scale/100:0)))
    approx(b.duration,(rig.rx?hulls[hull].reaction:hulls[hull].te)*(1-(matches('time')?rig.te*scale/100:0)))
    n++
   }
  }
 }
 assert.ok(n>900000)
})
test('Manufacturing and reaction products apply each character, hull, blueprint, rig and fee component once',()=>{
 for(const v of products){
  const rx=v.kind==='reaction',e=efficiency(v,c,{},v.copies?{decryptor:'Accelerant'}:{me:7,te:14})
  const ship=mod.targets[v.group].includes(3)
  const [me,te]=rx?[0,0]:v.copies?[4,14]:[7,14]
  assert.deepEqual([e.me,e.te,e.facility,e.tax,e.index,e.scc],[me,te,rx?'R':'M',rx?2:1,rx?5:4,6])
  const scale=rx?1:ship?2.1:0
  approx(e.factor,(1-me/100)*(rx?1:.99)*(1-.024*scale))
  const specific=(mod.required[v.bp]||[]).reduce((f,id)=>f*(id===81896?.92:.96),1)
  approx(e.sec,v.sec*(1-te/100)*(rx?.75*.88:.7*.84*.88*specific)*(1-.24*scale))
  const fee=installation(v,e,3,2,prices)
  assert.equal(fee.total,2*Math.round(3*base(v)*((rx?5:4*.95)+(rx?2:1)+6)/100))
  const changed=efficiency(v,{...c,inventionTax:92,invention:{...c.invention,index:99},lab:null,
   ...(rx?{mTax:96,mIndex:95,manufacturingLevels:null}:{reactionTax:97,rIndex:96,reactionLevel:5})},{},v.copies?{decryptor:'Accelerant'}:{me:7,te:14})
  assert.deepEqual(e,changed)
 }
})
test('Invention uses only its laboratory, character, index, tax and the shared surcharge for every blueprint',()=>{
 const orders=parseInvention(Object.keys(recipes).map(id=>id+',1').join('\n'),db)
 const stock=parseInvention('',db,true)
 const result=invent(db,orders,stock,c,prices)
 assert.equal(new Set(result.jobs.map(j=>j.id)).size,Object.keys(recipes).length)
 for(const job of result.jobs){
  const time=job.recipe.sec*85*58*85/1000000
  const cost=base(db[job.id])*.02*(7*.97*(1-.1*2.1)+3+6)/100
  const cap=items[job.recipe.sources[0]].limit||1
  if(job.tech===2)assert.equal(job.runs,cap)
  const expected=job.tech===2?job.slots*job.repeat*Math.round(cost*cap):job.planned*Math.round(cost)
  assert.equal(job.seconds,Math.ceil(time*job.runs))
  assert.equal(job.fee,expected)
 }
 const other=invent(db,orders,stock,{...c,facilities:[],mTax:97,reactionTax:96,rIndex:95,mIndex:94,manufacturingLevels:null,reactionLevel:0},prices)
 assert.deepEqual(result,other)
})
test('Explicit zero overrides, old combined tax and legacy levels migrate, invalid laboratory rigs are blocked',()=>{
 assert.deepEqual(readSettings(writeSettings(c,db),db),c)
 const file=JSON.parse(writeSettings(c,db))
 file.version=7
 Object.assign(file.settings,{mSkill:35,rSkill:20})
 for(const k of ['reactionTax','inventionTax','manufacturingLevels','reactionLevel','lab'])delete file.settings[k]
 const restored=readSettings(JSON.stringify(file),db)
 assert.equal(restored.reactionTax,1)
 assert.equal(restored.inventionTax,1)
 assert.deepEqual(restored.manufacturingLevels,{3380:5,3388:5})
 assert.equal(restored.reactionLevel,5)
 assert.equal(upgradeHullSettings(file.settings).reactionTax,1)
 const e=efficiency(db[587],{...c,facilities:[{...m,tax:0,index:0}]})
 assert.deepEqual([e.tax,e.index],[0,0])
 for(const rigs of [['43879','43878',''],['37182','',''],['43867','','']]){
  assert.throws(()=>writeSettings({...c,lab:{...c.lab,rigs}},db))
 }
 for(const [hull,id] of [['Sotiyo','37182'],['Azbel','43723'],['Raitaru','43881']]){
  const b=labBonuses({...c,lab:{hull,security:1,rigs:[id,'','']}})
  approx(b.duration,hulls[hull].te*(1-.24*1.9))
  approx(b.cost,hulls[hull].cost*(1-(hull==='Raitaru'?0:.12*1.9)))
 }
})
test('Only manufacturing applies the selected slot 8 implant, once',()=>{
 for(const n of [0,1,2,4]){
  const cfg={...c,manufacturingImplant:n}
  assert.equal(readSettings(writeSettings(cfg,db),db).manufacturingImplant,n)
  for(const id of [587,17769]){
   const ratio=efficiency(db[id],cfg).sec/efficiency(db[id],c).sec
   assert.ok(Math.abs(ratio-(id===587?1-n/100:1))<1e-10)
  }
 }
 assert.throws(()=>writeSettings({...c,manufacturingImplant:3},db))
})
test('Manufacturing and research skills use independent character profiles',()=>{
 const orders=parseInvention('Cerberus,2,Accelerant,10',db),stock=parseInvention('',db,true)
 const changed={...c,invention:{...c.invention,industry:0,skills:{11433:1}}}
 assert.deepEqual(efficiency(db[11993],c),efficiency(db[11993],changed))
 const inv=config=>invent(db,orders,stock,config,prices)
 assert.deepEqual(inv(c),inv({...c,manufacturingLevels:{3388:0,11433:0}}))
 assert.notEqual(inv(c).seconds,inv(changed).seconds)
 assert.notEqual(inv(c).jobs[0].chance,inv(changed).jobs[0].chance)
})
test('Expedition command uses the advanced medium assignment',()=>{
 const ship=products.find(v=>rigGroup(v)==='Expedition command')
 const second={...m,id:'second',name:'Second'}
 assert.equal(efficiency(ship,{...c,facilities:[m,second],assign:{'Advanced Medium Ship':'second'}}).facility,'Second')
})
import {estimates} from '../lib/pricing.mjs'
test('Gross sales minus fees, untaxed purchases and job cost reconciles for every order side',()=>{
 for(const side of ['buy','sell'])for(const saleSide of ['buy','sell']){
  const cfg={...defaults,side,saleSide,saleTax:3,brokerFee:2}
  const market={34:{sell:10,buy:10},587:{sell:1000,buy:1000}}
  const out=estimates({targets:{587:1}},db,cfg,{shopping:[{id:34,qty:10}],fees:50},{[cfg.market]:market,[cfg.saleMarket]:market})
  assert.equal(out.purchases,100)
  assert.equal(out.broker,(side==='buy'?2:0)+(saleSide==='sell'?20:0))
  assert.equal(out.net,out.gross-out.tax-out.broker-out.purchases-50)
 }
})
