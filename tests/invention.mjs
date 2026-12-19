import test from 'node:test'
import assert from 'node:assert/strict'
import db from '../public/catalog.json' with {type:'json'}
import {defaults,parseOrders} from '../lib/plan.mjs'
import {readSettings,writeSettings} from '../lib/settings.mjs'
import {blueprint,decryptors} from '../lib/industry.mjs'
import {invent,bpcInfo,editOrder,inventionCosts,probability,recipes,items,parseInvention} from '../lib/invention.mjs'
const examples='Cerberus\t2\tAccelerant Decryptor\tx10\n| Tengu | 27 | Optimized Augmentation      Intact | x5 |'
function run(text=examples,inventory='',c=defaults){
 const orders=parseInvention(text,db),stock=parseInvention(inventory,db,true)
 assert.deepEqual([...orders.bad,...stock.bad],[])
 return invent(db,orders,stock,c)
}
test('Cerberus and Tengu take independent slots and use their own decryptors and relics',()=>{
 const p=run(),[cer,tengu]=p.jobs
 assert.deepEqual(p.jobs.map(j=>[j.cap,j.needed,j.attempts,j.me,j.te]),[[2,10,24,4,14],[27,5,16,4,4]])
 assert.ok(Math.abs(cer.chance-.4264)<1e-9)
 assert.ok(Math.abs(tengu.chance-.3198)<1e-9)
 assert.equal(p.seconds,Math.ceil(3*128100*.88))
 assert.equal(cer.required[687],24)
 assert.equal(cer.required[20411],192)
 assert.equal(tengu.required[30752],16)
 assert.equal(tengu.required[34208],16)
 assert.ok(p.fees>0)
})
test('Subtract copies, aggregate duplicate lines before rounding, consume tools once and preserve surplus',()=>{
 const p=run('Cerberus,2,Accelerant,2\nCerberus,2,Accelerant,2','Cerberus,2,Accelerant,x2\nAccelerant Decryptor 8\nDatacore - High Energy Physics 3\nCaracal Blueprint 2')
 assert.equal(p.jobs.length,1)
 assert.equal(p.jobs[0].attempts,5)
 assert.equal(p.jobs[0].required[687],3)
 assert.equal(p.jobs[0].required[20411],37)
 assert.equal(p.surplus[0].qty,3)
 assert.equal(run(examples,examples).jobs.length,0)
 const costs=inventionCosts(p,{[defaults.market]:{20411:{sell:10},25887:{sell:10}}},{...defaults,side:'sell'})
 assert.equal(costs.total,p.fees+770)
 assert.equal(costs.jobs[0].per,costs.total/4)
})
test('Short or mismatched copies cannot cover a longer order or different recipe',()=>{
 const p=run('Tengu,27,Optimized Augmentation,Intact,5','Tengu,20,Optimized Augmentation,Intact,4\nTengu,17,Optimized Augmentation,Malfunctioning,1')
 assert.equal(p.jobs[0].needed,5)
 assert.equal(p.surplus.length,0)
 assert.equal(run('Cerberus,1,Accelerant,1','Cerberus,2,Accelerant,1').surplus.length,0)
})
test('Every catalog BPC has invention data for each relic, including all decryptors',()=>{
 for(const [id,v] of Object.entries(db))if(v.copies){
  for(const relic of Object.keys(v.copies)){
   const a=recipes[id][relic]
   assert.ok(a.sec>0&&a.sources.every(k=>items[k])&&Object.keys(a.mats).every(k=>items[k]))
   for(const decryptor of Object.keys(decryptors)){
    const p=probability(a,decryptor,defaults.invention)
    assert.ok(p>0&&p<=1)
    assert.ok(blueprint(v,{decryptor,relic}).cap>0)
   }
  }
 }
})
test('Editing recognized lines preserves other input, research and valid caps',()=>{
 let text='Rifter,3,8,16,5\nTengu,27,Optimized Augmentation,Intact,x5\nBad item'
 function change(i,patch){text=editOrder(text,db,parseOrders(text,db).rows[i],patch)}
 change(0,{jobs:3});change(1,{relic:'Wrecked'});change(1,{decryptor:'None'})
 assert.equal(text,'Rifter,3,8,16,x3\nTengu,3,None,Wrecked,x5\nBad item')
 assert.equal(parseOrders(text,db).orders[587].me,8)
})
test('Invention settings round-trip and skills affect probability, duration and fees',()=>{
 const c={...defaults,invention:{skills:{21790:1},index:4,industry:5}}
 assert.deepEqual(readSettings(writeSettings(c,db),db),c)
 const p=run(examples,'',c),j=p.jobs[0]
 assert.ok(j.chance<run().jobs[0].chance)
 assert.equal(j.seconds,Math.ceil(128100*Math.ceil(j.attempts/j.slots)*.85))
 assert.ok(j.fee>run().jobs[0].fee)
 c.invention.skills[21790]=0
 assert.throws(()=>run(examples,'',c),/Caldari Encryption/)
})
test('Missing installation data names the inputs and leaves cost unknown',()=>{
 const orders=parseInvention('Cerberus,2,Accelerant,1',db)
 const result=invent(db,orders,parseInvention('',db,true),defaults,{})
 assert.equal(result.fees,null)
 assert.equal(result.jobs[0].relic,'—')
 assert.deepEqual(result.jobs[0].missing,Object.keys(db[11993].mats))
})
test('All inventor outputs can share the same plan without losing queue rows',()=>{
 const all=Object.keys(recipes)
 const p=run(all.map(id=>id+',1').join('\n'))
 assert.equal(p.jobs.length,all.length)
 assert.ok(p.jobs.every(j=>Number.isSafeInteger(j.attempts)&&j.attempts>0&&j.seconds>0))
})
test('Source runs go to Copy, relics stay in Shopping, surplus contains only materials',()=>{
 const p=run(examples,'Caracal Blueprint 4\nAccelerant Decryptor 40\nTengu,1,None,Wrecked,8')
 const out=inventionCosts(p,{},defaults)
 assert.deepEqual(out.copies.map(r=>[r.id,r.buy]),[['687',20]])
 assert.ok(out.shopping.every(r=>!items[r.id].copy))
 assert.ok(out.shopping.some(r=>r.id==='30752'))
 assert.deepEqual(out.jobs.map(j=>bpcInfo(db,j).name),['Caracal BPC','Tengu BPC'])
 assert.deepEqual(out.surplus.map(r=>[items[r.id].name,r.qty]),[['Accelerant Decryptor',16]])
 assert.equal(run(examples,'Caracal Blueprint 100').surplus.length,0)
})
test('Copy jobs use the T1 EIV, licensed runs, copy index, Science and implant, separate from invention',()=>{
 const config={...defaults,scienceSlots:8,scienceLevel:5,copyImplant:5,copyIndex:3,inventionTax:1,scc:4}
 const p=run('Cerberus,2,Accelerant,10','',config)
 const j=p.jobs[0],a=p.copies[0]
 assert.equal(bpcInfo(db,j,true).name,'Cerberus BPC')
 assert.equal(bpcInfo(db,j,true).id,11994)
 assert.equal(bpcInfo(db,a).name,'Caracal BPC')
 assert.deepEqual([j.slots,j.runs],[8,3])
 assert.deepEqual([a.slots,a.runs],[8,3])
 assert.equal(p.copySeconds,Math.ceil(9600*.88*.75*.95*3))
 assert.equal(p.seconds,Math.ceil(128100*.88*3))
 const prices=Object.fromEntries(Object.keys(db).map(k=>[k,100]))
 const q=invent(db,parseInvention('Cerberus,2,Accelerant,10',db),parseInvention('',db,true),config,prices)
 const eiv=Object.values(db[621].mats).reduce((n,q)=>n+100*q,0)
 assert.equal(q.copies[0].fee,8*Math.round(eiv*.02*3*.08))
 const baseline=run('Cerberus,2,Accelerant,10','',{...config,scienceLevel:0,copyImplant:0,copyIndex:0})
 assert.deepEqual(p.jobs,baseline.jobs)
 assert.ok(p.copySeconds<baseline.copySeconds)
 assert.ok(a.fee>baseline.copies[0].fee)
 assert.equal(run('Cerberus,2,Accelerant,10','Caracal Blueprint 24',config).copySeconds,0)
 assert.equal(run('Tengu,27,Optimized Augmentation,Intact,5').copies.length,0)
})
test('Copy-only rigs and invention-only rigs stay isolated',()=>{
 const lab={hull:'Raitaru',security:2,rigs:['','','']}
 const fit=rigs=>run(examples,'',{...defaults,lab:{...lab,rigs},copyIndex:5})
 const plain=fit(lab.rigs),copy=fit(['43890','43892','']),inv=fit(['43879','43880',''])
 assert.deepEqual(copy.jobs,plain.jobs)
 assert.ok(copy.copySeconds<plain.copySeconds&&copy.copies[0].fee<plain.copies[0].fee)
 assert.ok(inv.seconds<plain.seconds)
 assert.equal(inv.copySeconds,plain.copySeconds)
})
test('Shared science stages respect capacity, round each slot up, and charge copy materials per BPC',()=>{
 const text=['11993','11577','11578','29984','12005','28710','22440'].filter(id=>recipes[id]).map(id=>id+',10').join('\n')
 const c={...defaults,scienceSlots:2}
 const p=run(text,'',c)
 assert.ok(p.jobs.length>2)
 assert.equal(p.waves,Math.ceil(p.jobs.length/2))
 for(const [rows,seconds] of [[p.jobs,p.seconds],[p.copies,p.copySeconds]]){
  const waves=Object.groupBy(rows,j=>j.wave)
  let time=0
  for(const group of Object.values(waves)){
   assert.ok(group.reduce((n,j)=>n+j.slots,0)<=2)
   time+=Math.max(...group.map(j=>j.seconds))
   for(const j of group){
    assert.equal(j.runs,Math.ceil((j.buy??j.attempts)/j.slots))
    assert.equal(j.planned,j.slots*j.runs)
   }
  }
  assert.equal(time,seconds)
 }
 const cloak=p.copies.find(x=>x.id==='13000')
 assert.equal(cloak.required[3812],20*cloak.slots*Math.ceil(cloak.runs/40))
 const cache={[c.market]:Object.fromEntries(p.materials.map(r=>[r.id,{sell:10,buy:10}]))}
 const res=inventionCosts(p,cache,{...c,side:'sell'})
 assert.ok(res.shopping.every(r=>r.volume===items[r.id].vol*r.buy))
 assert.equal(res.copyCost+res.total,res.purchase+p.fees+p.copies.reduce((s,j)=>s+j.fee,0))
})
test('Science settings migrate from v9 and retain the selected copy rig and implant',()=>{
 const config={...defaults,copyIndex:6,scienceSlots:23,copyImplant:3,scienceLevel:4,lab:{hull:'Azbel',security:2,rigs:['43729','43723','']}}
 const file=JSON.parse(writeSettings(config,db))
 assert.deepEqual(readSettings(JSON.stringify(file),db),config)
 file.version=9
 for(const key of ['copyIndex','scienceSlots','copyImplant','scienceLevel'])delete file.settings[key]
 const old=readSettings(JSON.stringify(file),db)
 assert.equal(old.scienceSlots,10)
 assert.equal(old.copyIndex,0)
 assert.equal(old.copyImplant,0)
 assert.equal(old.scienceLevel,5)
 assert.throws(()=>writeSettings({...config,scienceSlots:0},db))
})
import {balanceScience} from '../lib/science.mjs'
test('Copy and invention round slots up and fund every extra attempt',()=>{
 const copy={buy:44,sec:2},inv={attempts:22,sec:3}
 balanceScience([copy],6)
 balanceScience([inv],2)
 assert.deepEqual([copy.slots,copy.runs,copy.planned,copy.seconds],[6,8,48,16])
 assert.deepEqual([inv.slots,inv.runs,inv.planned,inv.seconds],[2,11,22,33])
 const plan=run('Cerberus,2,Accelerant,9','',{...defaults,scienceSlots:6})
 const job=plan.jobs[0]
 assert.equal(job.attempts,22)
 assert.equal(job.planned,24)
 assert.equal(job.required[20411],24*8)
 assert.equal(plan.copies[0].qty,24)
 assert.equal(plan.materials.find(r=>items[r.id].name==='Accelerant Decryptor').buy,24)
})
test('Parallel T1 copying rounds remaining demand after owned source runs',()=>{
 const plan=run('Cerberus,2,Accelerant,20','Caracal Blueprint 4',{...defaults,scienceSlots:6})
 const [j]=plan.copies
 assert.deepEqual([j.buy,j.slots,j.runs,j.planned],[44,6,8,48])
 assert.equal(j.seconds,Math.ceil(9600*.88*.75*8))
})
test('The invention multiplier scales net requirements once, before science slot rounding',()=>{
 const order='Cerberus,2,Accelerant,12'
 const stock='Cerberus,2,Accelerant,2\nCaracal Blueprint 3'
 for(const [inventionMultiplier,required] of [[1,24],[1.25,30],[1.5,36]]){
  const c={...defaults,inventionMultiplier,scienceSlots:1}
  const p=run(order,stock,c),j=p.jobs[0]
  assert.equal(j.needed,10)
  assert.equal(j.attempts,24)
  assert.equal(j.requiredRuns,required)
  assert.equal(j.planned,required)
  assert.equal(j.required[20411],required*8)
  assert.equal(p.copies[0].buy,required-3)
  assert.equal(run(order,order,c).jobs.length,0)
  assert.equal(readSettings(writeSettings(c,db),db).inventionMultiplier,inventionMultiplier)
 }
 const t=run('Tengu,27,Optimized Augmentation,Intact,5','',{...defaults,inventionMultiplier:1.25,scienceSlots:3})
 assert.equal(t.jobs[0].attempts,16)
 assert.equal(t.jobs[0].requiredRuns,20)
 assert.equal(t.jobs[0].planned,21)
 assert.equal(t.jobs[0].required[30752],21)
 assert.equal(t.copies.length,0)
 const fractional=run('Cerberus,2,Accelerant,1','',{...defaults,inventionMultiplier:1.25})
 assert.equal(fractional.jobs[0].requiredRuns,3)
 assert.throws(()=>writeSettings({...defaults,inventionMultiplier:2},db))
})
test('Pre-multiplier settings discard cached sale overrides and default to 1x',()=>{
 const file=JSON.parse(writeSettings({...defaults,salePrices:{587:42}},db))
 assert.ok(!('salePrices' in file.settings))
 file.version=11
 delete file.settings.inventionMultiplier
 file.settings.salePrices={587:42}
 const migrated=readSettings(JSON.stringify(file),db)
 assert.equal(migrated.inventionMultiplier,1)
 assert.ok(!('salePrices' in migrated))
})
