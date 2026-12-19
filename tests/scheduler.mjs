import test from 'node:test'
import assert from 'node:assert/strict'
import {plan,defaults,empty,example,parseList,units} from '../lib/plan.mjs'
import catalog from '../public/catalog.json' with {type:'json'}
const run=(parameters={},overrides={})=>plan(catalog,{...empty(),...parameters},{...defaults,...overrides})
const job=(r,i)=>r.jobs.find(j=>j.id===String(i))
const buy=(r,i)=>r.shopping.find(j=>j.id===String(i))?.qty||0
test('Explicit orders consume the actual scheduled inputs, recursively',()=>{
 const r=run({targets:{16670:2296,16678:2067},orders:{16670:{runs:41,count:56},16678:{runs:53,count:39}}})
 assert.equal(job(r,16670).runs,41)
 assert.equal(job(r,16678).runs,53)
 assert.equal(job(r,16670).total,2296)
 assert.equal(job(r,16678).total,2067)
 assert.equal(job(r,16659).need,1148)
 assert.equal(job(r,16665).need,1034)
 assert.equal(buy(r,16633),job(r,16659).total*100)
 assert.equal(buy(r,4247),5*(2296+2067+job(r,16659).total+job(r,16655).total))
})
test('Shared components consume stock once, protect reserves and aggregate demand',()=>{
 const r=run({targets:{16683:8,16678:11},stock:'Hexite\t300\nHexite 200',reserve:'Hexite\t100'},{reaction:2})
 assert.equal(job(r,16665).gross,1900)
 assert.equal(job(r,16665).need,8)
 assert.equal(job(r,16665).spare,100)
 assert.equal(job(r,16665).taken,400)
})
test('Rounding is per slot and enforces one unit per run',()=>{
 assert.equal(units(1,11,.5),11)
 const r=run({targets:{11545:6},orders:{11545:{runs:2,count:3}}},{buyTypes:['composite']})
 assert.equal(buy(r,16678),3*Math.ceil(11*2*.9))
 assert.equal(buy(r,16670),3*Math.ceil(44*2*.9))
})
test('Build overrides, separate capacities and a fully stocked intermediate',()=>{
 const r=run({targets:{11545:18000},stock:'Crystalline Carbonide 900000'},{split:true,reaction:3,manufacturing:9,buyTypes:['composite'],sourcing:{16678:'build'}})
 assert.equal(job(r,11545).slots,9)
 assert.equal(job(r,16678).slots,3)
 assert.equal(buy(r,16670),0)
 assert.equal(job(r,16670),undefined)
})
test('Waves respect capacity and redundant slot release preserves time',()=>{
 const r=run(example(),{manufacturing:2,reaction:2})
 assert.equal(r.stages[0].waves,4)
 assert.equal(r.peak,2)
 const q=run({targets:{16670:451}},{trim:true})
 assert.equal(job(q,16670).slots,226)
 assert.equal(job(q,16670).runs,2)
})
test('EVE and spreadsheet paste',()=>{
 assert.deepEqual(parseList('Tritanium\t100,000\tMineral\t1,000 m³\n2,500 Tritanium\nPyerite 1543\nUnknown 2',catalog),{data:{34:102500,35:1543},bad:['Unknown 2']})
})
test('All recipes resolve and balance materials with no deficit',()=>{
 for(const [id,recipe] of Object.entries(catalog)){
  if(!recipe.kind)continue
  const r=run({targets:{[id]:13}})
  assert.ok(r.shopping.length)
  const inputs={}
  for(const j of r.jobs){
   assert.ok(j.total>=j.need&&j.made>=j.qty)
   for(const v of j.inputs)inputs[v.id]=(inputs[v.id]||0)+v.amount
  }
  for(const [i,qty] of Object.entries(inputs)) assert.ok((job(r,i)?.made||buy(r,i))>=qty,id+' missing '+i)
  assert.ok(r.stages.every(s=>s.manufacturing<=450&&s.reaction<=450))
 }
})
import {profile,subcap,parseOrders} from '../lib/plan.mjs'
import reference from './reference.json' with {type:'json'}
import {CJ,JITA,prices} from '../lib/pricing.mjs'
import watch from '../lib/preset.json' with {type:'json'}
import quotes from '../lib/quotes.json' with {type:'json'}
test('Components auto-balance and both reaction stages beat the sheet times',()=>{
 for(const [group,peak] of [[334,450],[429,450],[428,450]]){
  const rows=Object.entries(reference).filter(([id])=>catalog[id].group===group)
  const targets=Object.fromEntries(rows.map(([i,[n]])=>[i,n]))
  const r=run({targets},profile)
  assert.equal(r.stages.at(-1).peak,peak)
  for(const [id,[n]] of rows){
   const j=job(r,id)
   assert.ok(!j.fixed)
    assert.equal(j.need,n)
    assert.equal(j.runs,Math.ceil(n/j.slots))
    assert.equal(j.total,j.runs*j.slots)
  }
  if(group!==334){
   const stage=r.stages.at(-1)
   const oldDuration=Math.max(...rows.map(([i,[,,runs]])=>runs*job(r,i).eff.sec))
   assert.ok(stage.seconds<oldDuration)
   assert.ok(stage.jobs.some(j=>j.duration<stage.targetDays*86400))
  }
 }
})
test('Ship order, component and both reaction stages are linked',()=>{
 const r=run(subcap(),profile)
 assert.equal(r.stages.length,4)
 assert.equal(r.stages[3].jobs.length,40)
 assert.equal(job(r,11993).runs,2)
 assert.equal(job(r,11993).slots,10)
 assert.equal(job(r,11993).eff.me,4)
 assert.equal(job(r,11993).eff.te,14)
 assert.equal(r.stages[3].jobs.reduce((n,j)=>n+j.made,0),720)
 assert.equal(job(r,11544).runs,Math.ceil(job(r,11544).need/job(r,11544).slots))
 assert.ok(r.stages.every(s=>s.manufacturing<=450&&s.reaction<=450))
 for(const j of r.jobs){
  assert.ok(j.total>=j.need)
  if(j.stage===8)continue
  const used=r.jobs.flatMap(x=>x.inputs).filter(x=>x.id===j.id).reduce((n,x)=>n+x.amount,0)
  assert.equal(j.qty,used)
  assert.ok(j.made>=used)
 }
 for(const q of r.shopping)assert.equal(q.qty,r.jobs.flatMap(x=>x.inputs).filter(x=>x.id===q.id).reduce((n,x)=>n+x.amount,0))
 const changed=run({...subcap(),tune:{11544:{batch:2000}}},profile)
 assert.equal(job(changed,11544).runs,job(r,11544).runs)
 assert.equal(job(changed,16671).qty,job(r,16671).qty)
 assert.ok(changed.peak<=450)
})
test('Four-column orders still work and legacy batch sizes are ignored',()=>{
 const o=parseOrders('Item\tRuns\tDecryptor\tAmount\nCerberus\t2\tAccelerant Decryptor\tx10\nGolem\t2\tAccelerant Decryptor\tx5',catalog)
 assert.deepEqual(o.data,{'11993':20,'28710':10})
 assert.equal(o.orders[11993].count,10)
 const r=run({targets:{11544:9001},tune:{11544:{batch:2000}}},{...profile,manufacturing:2,reaction:2})
 assert.equal(job(r,11544).total,9002)
 assert.equal(r.stages.at(-1).waves,1)
})
test('All reference markets are present and buy/sell are independent of ratio basis',()=>{
 assert.equal(watch.order.length,107)
 for(const i of watch.order)for(const st of [CJ,JITA])assert.ok(quotes[st][i].updated)
 const cache={[CJ]:{1:{sell:170,buy:150}},[JITA]:{1:{sell:130,buy:100}}}
 const r=prices(1,cache,'sell','buy')
 assert.deepEqual([r.ratio,r.local,r.jita],[1.7,170,100])
 assert.equal(prices(1,cache,'buy','sell').ratio,150/130)
 assert.equal(prices(1,{[CJ]:cache[CJ]},'buy','sell').ratio,null)
})

import {hulls,blueprint,bonuses,resolve,fitError,efficiency,installation} from '../lib/industry.mjs'
import {estimates,sortedShopping} from '../lib/pricing.mjs'

test('Mixed CSV and tab orders respect the blueprint for each product',()=>{
 const {data,orders,bad}=parseOrders('Rifter,10,8,16,3\nIshtar\t2\tAccelerant\t2\nTengu,10,None,Malfunctioning,2',catalog)
 assert.deepEqual(bad,[])
 assert.deepEqual(data,{587:30,12005:4,29984:20})
 const r=run({targets:data,orders})
 assert.equal(orders[29984].relic,'Malfunctioning')
 const a=job(r,587),b=job(r,12005),d=job(r,29984)
 assert.deepEqual([a.slots,a.runs,a.eff.me,a.eff.te],[30,1,8,16])
 assert.deepEqual([b.slots,b.runs,b.eff.me,b.eff.te],[2,2,4,14])
 assert.deepEqual([d.slots,d.runs,d.eff.me,d.eff.te],[2,10,2,4])
 assert.equal(r.fees,r.jobs.reduce((s,j)=>s+j.fee.total,0))
})
test('BPC caps use invention output, decryptor and Tech III relic',()=>{
 const o={decryptor:'Accelerant'}
 assert.equal(blueprint(catalog[12005],o).cap,2)
 assert.equal(blueprint(catalog[2048],o).cap,11)
 assert.equal(blueprint(catalog[29984],o).cap,4)
 assert.equal(blueprint(catalog[29984],{...o,relic:'Intact'}).cap,21)
 for(const line of ['Ishtar,3,Accelerant,1','Ishtar,2,1','Tengu,5,Accelerant,1','Rifter,2,11,0,1','Ishtar,1,Unknown,2']){
  assert.equal(parseOrders(line,catalog).bad.length,1,line)
 }
 assert.throws(()=>run({targets:{12005:3},orders:{12005:{...o,count:1,runs:3}}}),/runs per copy/)
 const r=run({targets:{12005:7},orders:{12005:o},tune:{12005:{me:10,te:20}}},{manufacturing:1})
 const j=job(r,12005)
 assert.deepEqual([j.slots,j.runs,j.eff.me,j.eff.te],[7,1,4,14])
 assert.equal(r.stages.at(-1).waves,7)
})
test('Rig compatibility and group-specific selection, then job overrides',()=>{
 const ship={id:'s',hull:'Sotiyo',security:2,rigs:['37181','',''],index:2,tax:.5}
 const component={...ship,id:'c',rigs:['43705','','']}
 const ref={id:'r',hull:'Tatara',security:2,rigs:['46497','','']}
 const c={...defaults,facilities:[component,ship,ref]}
 assert.equal(fitError(ship),'')
 assert.ok(fitError({...ship,rigs:['46497']}))
 assert.ok(fitError({...ship,rigs:['37181','37181']}))
 assert.ok(fitError({...ship,rigs:['37181','43705','37179']}))
 assert.equal(resolve(c,'Advanced Component').facility.id,'c')
 assert.equal(resolve(c,'Advanced Medium Ship').facility.id,'s')
 assert.equal(resolve(c,'Composite').facility.id,'r')
 assert.equal(resolve({...c,assign:{Composite:'manual'}},'Composite').facility.id,'r')
 assert.equal(resolve(c,'Advanced Medium Ship','c').facility.id,'c')
 const fit=bonuses(ship,'Advanced Medium Ship')
 assert.ok(Math.abs(fit.material-.99*(1-.024*2.1))<1e-9)
 assert.ok(Math.abs(fit.duration-.7*(1-.24*2.1))<1e-9)
 const e=efficiency(catalog[587],c,{mat:3,time:4})
 assert.deepEqual([e.mat,e.time,e.tax,e.index,e.indexFactor],[3,4,.5,2,.95])
})
test('Installation costs use base quantities per job, rounding before multiplication',()=>{
 const v=catalog[587],prices={34:1,35:2,36:3,37:4}
 const eff={tax:1,index:2,indexFactor:.95,scc:4}
 const fee=installation(v,eff,5,3,prices)
 assert.equal(fee.eiv,(32000+6000*2+2500*3+500*4)*5)
 assert.equal(fee.total,3*Math.round(fee.eiv*.069))
 assert.equal(installation(v,eff,5,3,{}).total,null)
 const r=run(subcap(),profile)
 assert.ok(r.fees>0)
 assert.ok(r.jobs.every(j=>j.fee.total!=null))
})
test('A single slot per activity still runs both in parallel',()=>{
 const r=run({targets:{587:20,16670:80}},{manufacturing:1,reaction:1,shared:true,balance:false})
 assert.deepEqual(r.stages.map(s=>[s.number,s.manufacturing,s.reaction]),[[1,0,1],[2,0,1],[7,1,0]])
 assert.equal(r.seconds,Math.max(job(r,587).duration,r.jobs.filter(j=>j.kind==='reaction').reduce((t,j)=>t+j.duration,0)))
 assert.ok(r.seconds<r.queues.manufacturing+r.queues.reaction)
})
test('Purchase and sale quotes use independent stations and sides, missing prices suppress net',()=>{
 const p={targets:{587:2}},r={shopping:[{id:34,qty:10}],fees:50}
 const cache={[JITA]:{34:{buy:3,sell:5},587:{buy:400,sell:600}},[CJ]:{34:{buy:6,sell:7},587:{buy:700,sell:800}}}
 const c={...defaults,market:JITA,side:'buy',saleMarket:CJ,saleSide:'sell'}
 assert.equal(estimates(p,catalog,{...c,prices:{34:111}},r,cache).materials,30.6)
 const a=estimates(p,catalog,c,r,cache)
 assert.deepEqual([a.materials,a.sales,a.net],[30.6,1514,1433.4])
 assert.equal(estimates(p,catalog,{...c,side:'sell',saleSide:'buy'},r,cache).net,1252.75)
 assert.equal(estimates(p,catalog,c,r,{[JITA]:cache[JITA]}).net,null)
})

test('Both reaction stages use 450 slots, allowing Fluxed Condensates to finish early',()=>{
 const r=run(subcap(),profile)
 const flux=job(r,17769)
 assert.deepEqual([flux.need,flux.slots,flux.runs,flux.total],[310,2,155,310])
 assert.ok(flux.duration<r.stages.find(s=>s.number===flux.stage).targetDays*86400)
 for(const s of r.stages.slice(0,2)){
  assert.equal(s.reaction,450)
  assert.equal(s.jobs.reduce((sum,j)=>sum+j.slots,0),450)
  // A shorter stage would require more than 450 slots using whole runs.
  const required=s.jobs.reduce((sum,j)=>sum+Math.ceil(j.need/Math.floor((s.seconds-1)/j.eff.sec)),0)
  assert.ok(required>450)
 }
})
test('Balancing skips redundant splits and respects explicit jobs and individual times',()=>{
 for(const sheet of [true,false]){
  for(const reaction of [3,4,6,9,12,15,30]){
   const db={...catalog}
   for(const [id,sec] of [[17769,150],[16659,80],[16661,300]])db[id]={...catalog[id],sec}
   const r=plan(db,{...empty(),targets:{17769:10,16659:9,16661:5}},{...defaults,reaction,sheet})
   const s=r.stages.at(-1)
   const free=reaction-s.reaction
   assert.ok(free>=0)
   for(const j of s.jobs){
    assert.equal(Math.ceil(j.need/(j.slots+free)),j.runs)
    if(j.slots>1)assert.ok(Math.ceil(j.need/(j.slots-1))>j.runs)
   }
   let best=Infinity
   for(let a=1;a<reaction-1;a++)for(let b=1;b<reaction-a;b++){
    best=Math.min(best,Math.max(150*Math.ceil(10/a),80*Math.ceil(9/b),300*Math.ceil(5/(reaction-a-b))))
   }
   assert.equal(s.seconds,best)
  }
 }
 const r=run({targets:{17769:360,16659:50,16661:40},orders:{17769:{runs:180,count:2},16659:{count:2,runs:25}}},{sheet:true,reaction:8})
 assert.deepEqual([job(r,17769).slots,job(r,16659).slots,job(r,16661).slots],[2,2,4])
})
test('Raven components follow ordinary scheduling, even with legacy batch values',()=>{
 const p={targets:{638:1},tune:{57478:{batch:8000}}}
 const r=run(p,{...profile,batch:{57478:4000,57479:8000}})
 for(const [id,required] of [[57478,45],[57479,1],[57486,23]]){
  const j=job(r,id)
  assert.ok(!j.fixed)
  assert.equal(j.size,0)
  assert.equal(j.total,required)
 }
 const t=run({targets:{57483:2,57482:3}},profile)
 for(const j of t.jobs.filter(j=>catalog[j.id].group===334))assert.ok(!j.fixed)
 const a=run({targets:{11547:3,11530:3,11688:3,81068:3}},profile)
 assert.deepEqual([11547,11530,11688,81068].map(i=>job(a,i).runs),[1,1,1,1])
})
test('Legacy global manual bonuses have no effect, while skills and blueprints still apply',()=>{
 const c={...defaults,...profile,rMat:12,mMat:24,rTime:53.2,componentTime:72.596,mTime:25}
 for(const id of [57478,11530,17769]){
  const e=efficiency(catalog[id],c)
  assert.equal(e.mat,0)
  assert.equal(e.time,0)
  assert.equal(e.facility,'No structure')
 }
 const a=efficiency(catalog[57478],{...c,manufacturingLevels:{3380:5}})
 assert.equal(a.sec,catalog[57478].sec*.8*.8)
 const b=efficiency(catalog[17769],{...c,reactionLevel:5})
 assert.equal(b.sec,catalog[17769].sec*.8)
})

import {upgradeHullSettings,readSettings,writeSettings,validateSettings} from '../lib/settings.mjs'
const industryExample=()=>({
 ...defaults,...profile,manufacturing:231,reaction:449,
 facilities:[
  {id:'yard',name:'Shipyard – Α',hull:'Sotiyo',security:2,rigs:['37181','',''],index:3.14,tax:0},
  {id:'moon',name:'Reaction',hull:'Tatara',security:1,rigs:['46497','',''],tax:.25}
 ],
 assign:{'Advanced Medium Ship':'yard',Composite:'moon',Hybrid:'auto'},
 manufacturingLevels:{3380:4},reactionLevel:3,mTax:1.25,mIndex:4,rIndex:3,scc:4,
 sourcing:{587:'build',16670:'buy'},market:JITA,side:'buy',saleMarket:CJ,saleSide:'sell',
 inventionMultiplier:1.25
})
test('Retired citadels drop out of saved structures and assignments only',()=>{
 assert.deepEqual(Object.keys(hulls).sort(),['Athanor','Azbel','Raitaru','Sotiyo','Tatara'])
 const c=industryExample(),file=JSON.parse(writeSettings(c,catalog))
 for(const hull of ['Astrahus','Fortizar','Keepstar']){
  const settings={...c,facilities:[...c.facilities,{...c.facilities[0],id:'old',hull}],assign:{...c.assign,Equipment:'old'}}
  assert.deepEqual(readSettings(JSON.stringify({...file,settings}),catalog),c)
  assert.deepEqual(upgradeHullSettings(settings),c)
 }
})
test('Settings discard retired spreadsheet batches on import and export',()=>{
 const source=industryExample()
 const old={...source,trim:true,sheet:true,batch:{11544:8000}}
 const file=JSON.parse(writeSettings(old,catalog))
 assert.deepEqual(file.settings,source)
 assert.deepEqual(readSettings(JSON.stringify({...file,version:5,settings:old}),catalog),source)
})
test('Manufacturing skips redundant slots and jumps when enough are available',()=>{
 for(const capacity of [5,6,7,8,9,10]){
  const j=job(run({targets:{11544:10}},{manufacturing:capacity}),11544)
  assert.deepEqual([j.slots,j.runs,j.total],capacity===10?[10,1,10]:[5,2,10])
 }
 // A second job can use a slot that cannot shorten the longer one.
 const db={...catalog,11544:{...catalog[11544],sec:100},11531:{...catalog[11531],sec:1}}
 const r=plan(db,{...empty(),targets:{11544:10,11531:2}},{...defaults,manufacturing:7})
 assert.equal(job(r,11544).slots,5)
 assert.equal(job(r,11531).slots,2)
})
test('T2 and T3 copies stay intact with spare slots, stale pins or queued waves',()=>{
 const p=appendOrders(empty(),'Ishtar,2,Accelerant,3\nTengu,10,None,Malfunctioning,2',catalog)
 for(const manufacturing of [1,450]){
  const r=run({...p,tune:{12005:{slots:6,runs:1},29984:{slots:20,runs:1}}},{manufacturing})
  for(const [id,count,runs] of [[12005,3,2],[29984,2,10]]){
   const j=job(r,id)
   assert.deepEqual([j.slots,j.runs,j.total],[count,runs,count*runs])
  }
  assert.equal(r.stages.at(-1).waves,manufacturing===1?5:1)
 }
})
test('JSON restores complete settings independently of stock, plan and market cache',()=>{
 const source=industryExample()
 const file=writeSettings({...source,stock:'private',saved:{},cache:{},targets:{587:10},mTime:75},catalog)
 const data=readSettings('\uFEFF'+file,catalog)
 assert.deepEqual(data,source)
 assert.deepEqual(Object.keys(JSON.parse(file)).sort(),['format','settings','version'])
 const a=run(subcap(),source),b=run(subcap(),data)
 assert.deepEqual(b.shopping,a.shopping)
 assert.equal(b.fees,a.fees)
 data.facilities[0].name='Draft edit'
 assert.equal(source.facilities[0].name,'Shipyard – Α')
 assert.equal(readSettings(file,catalog).facilities[0].name,source.facilities[0].name)
})
test('Settings reject wrong file types, unknown IDs, invalid rates and broken fittings',()=>{
 const c=industryExample()
 const valid=JSON.parse(writeSettings(c,catalog))
 for(const body of ['not JSON','null','{}',JSON.stringify({...valid,version:77}),' '.repeat(2097153)]){
  assert.throws(()=>readSettings(body,catalog))
 }
 for(const patch of [{manufacturing:0},{reaction:1.5},{reaction:10001},{scc:-1},{mTax:101},
  {side:'bid'},{saleMarket:'manual'},{market:'random'},{assign:{Composite:'yard'}},{assign:{Composite:'missing'}},
  {sourcing:{99999999:'buy'}},{prices:{34:-100}},
  {stock:'never import plans'},{buyGroups:[999999]},{buyTypes:['missing']},{buyTypes:['sub1','sub1']},{facilities:[...c.facilities,c.facilities[0]]},
  ...[{hull:'bad'},{security:4},{tax:105},{rigs:['46497','','']},{rigs:['37181','37181','']},{rigs:['x','','']}].map(v=>({facilities:[{...c.facilities[0],...v},c.facilities[1]]}))]){
  const file=JSON.stringify({...valid,settings:{...valid.settings,...patch}})
  assert.throws(()=>readSettings(file,catalog),JSON.stringify(patch))
 }
 assert.deepEqual(validateSettings(c,catalog),industryExample())
})
test('Legacy and cleared preferences produce loadable settings',()=>{
 const c={...defaults,...profile,assign:{Composite:'manual'},prices:{34:undefined},split:false,me2:2}
 const loaded=readSettings(writeSettings(c,catalog),catalog)
 assert.deepEqual(loaded,{...defaults,...profile,assign:{Composite:'auto'}})
})

test('The full chain uses the longer queue, including mixed orders and multiple waves',()=>{
 const sub=run(subcap(),profile)
 assert.deepEqual(sub.queues,{manufacturing:1550700,reaction:3294000})
 assert.equal(sub.seconds,3294000)
 for(const limits of [{reaction:3,manufacturing:1},{reaction:1,manufacturing:30}]){
  const r=run({targets:{587:12,16670:120},orders:{587:{runs:2,count:6}}},limits)
  const final=r.stages.at(-1)
  assert.equal(final.times.manufacturing,Math.ceil(12/limits.manufacturing)*job(r,587).eff.sec)
  assert.equal(final.times.reaction,0)
  assert.equal(r.stages.find(s=>s.number===2).times.reaction,job(r,16670).duration)
  assert.equal(r.queues.reaction,r.stages.reduce((s,stage)=>s+stage.times.reaction,0))
  assert.equal(r.seconds,Math.max(r.queues.manufacturing,r.queues.reaction))
 }
 assert.equal(run().seconds,0)
 assert.equal(run({targets:{587:1}}).queues.reaction,0)
 assert.equal(run({targets:{17769:1}}).queues.manufacturing,0)
})

test('The common hull rule covers Tech I subcapital inputs, except explicit build overrides',()=>{
 const cases=[[11371,587],[22456,16242],[12005,626],[28659,642],[22544,17476],[12729,648]]
 for(const [product,hull] of cases){
  const p={targets:{[product]:1}}
  const r=run(p,profile)
  assert.ok(buy(r,hull)>0,catalog[hull].name)
  assert.equal(job(r,hull),undefined)
  assert.ok(job(run(p,{...profile,buyTypes:profile.buyTypes.filter(t=>t!=='sub1')}),hull))
  assert.ok(job(run(p,{...profile,sourcing:{[hull]:'build'}}),hull))
 }
 assert.ok(job(run({targets:{587:1}},profile),587))
 const stock=run({targets:{11371:2},stock:'Rifter 1'},profile)
 assert.equal(buy(stock,587),1)
})
test('Tech I subcapital sourcing leaves freighters and dreadnoughts in production',()=>{
 for(const [product,hull] of [[28850,20183],[77281,19724]]){
  const p={targets:{[product]:1}}
  const r=run(p,profile)
  assert.ok(job(r,hull))
  assert.equal(buy(r,hull),0)
  assert.ok(buy(run(p,{...profile,sourcing:{[hull]:'buy'}}),hull)>0)
 }
})
test('Advanced, standard capital and advanced capital sourcing operate independently',()=>{
 const p={targets:{12005:1,28850:1}}
 for(const selected of ['advanced','capitalParts','cap2Parts']){
  const r=run(p,{buyTypes:[selected]})
  for(const [group,id] of [['advanced',11531],['capitalParts',21009],['cap2Parts',29039]]){
   assert.equal(buy(r,id)>0,group===selected,catalog[id].name)
   assert.equal(!!job(r,id),group!==selected,catalog[id].name)
  }
  assert.equal(!!job(r,57478),selected!=='advanced') // Same scheduling type.
 }
 const settings={...industryExample(),buyTypes:['advanced','capitalParts','cap2Parts']}
 assert.deepEqual(readSettings(writeSettings(settings,catalog),catalog).buyTypes,settings.buyTypes)
})
test('Earlier Foundry settings import into the unified Tech I hull option',()=>{
 for(const groups of [[],[26],[419],[27],[26,419,27]]){
  const file=JSON.parse(writeSettings(industryExample(),catalog))
  file.version=1
  delete file.settings.buyTypes
  file.settings.buyGroups=[1136,...groups]
  const restored=readSettings(JSON.stringify(file),catalog)
  assert.equal(restored.buyTypes.includes('sub1'),groups.length>0)
  assert.deepEqual(restored.buyTypes.filter(t=>t!=='sub1'),['fuel'])
  assert.deepEqual(restored.sourcing,file.settings.sourcing)
  assert.deepEqual(readSettings(writeSettings(restored,catalog),catalog),restored)
 }
})

test('Mixed capital and T2 production keeps component and hull stages independent',()=>{
 for(const limit of [12,450]){
  const r=run({targets:{19724:1,12005:4,638:3}},{...profile,buyTypes:[],reaction:limit,manufacturing:limit})
  assert.deepEqual(r.stages.map(s=>s.number),[1,2,3,4,5,6,7,8])
  assert.equal(new Set(r.jobs.map(j=>j.id)).size,r.jobs.length)
  const [first,second,molecular,polymer,parts,capital,basic,final]=r.stages
  assert.ok(first.jobs.every(j=>j.kind==='reaction'&&catalog[j.id].group===428))
  assert.ok(second.jobs.every(j=>j.kind==='reaction'&&catalog[j.id].group===429))
  assert.ok(molecular.jobs.every(j=>catalog[j.id].group===4096))
  assert.ok(parts.jobs.every(j=>j.kind==='manufacturing'))
  assert.ok(parts.jobs.some(j=>catalog[j.id].group===334&&!j.fixed))
  assert.equal(parts.waves,Math.ceil(parts.jobs.reduce((n,j)=>n+j.slots,0)/limit))
  assert.equal(job(r,57478).stage,5)
  assert.ok(polymer.jobs.every(j=>catalog[j.id].group===974))
  assert.ok(capital.jobs.every(j=>catalog[j.id].group===873))
  assert.ok(basic.jobs.some(j=>catalog[j.id].group===1136))
  assert.deepEqual(final.jobs.map(j=>j.id),['12005'])
  for(const id of [19724,638,626,11478])assert.equal(job(r,id).stage,7)
  const used={}
  for(const stage of r.stages){
   const waves=new Map()
   for(const j of stage.jobs){
    assert.equal(j.stage,stage.number)
    let left=j.slots
    for(let w=j.wave;w<=j.endWave;w++){
     const running=Math.min(left,limit-(w===j.wave?j.startSlot:0))
     waves.set(w,(waves.get(w)||0)+running)
     left-=running
    }
    assert.equal(left,0)
    for(const input of j.inputs){
     used[input.id]=(used[input.id]||0)+input.amount
     const child=job(r,input.id)
     if(child?.stage===stage.number)assert.ok(child.endWave<=j.wave)
    }
   }
   assert.equal(Math.max(...waves.values()),stage.peak)
   assert.ok(stage.peak<=limit)
  }
  for(const [id,qty] of Object.entries(used)){
   const j=job(r,id)
   if(j){assert.equal(j.gross,qty);assert.ok(j.made>=qty)}
   else assert.equal(buy(r,id),qty)
  }
  assert.equal(r.fees,r.jobs.reduce((s,j)=>s+j.fee.total,0))
  assert.equal(r.seconds,Math.max(r.queues.manufacturing,r.queues.reaction))
 }
})
test('Stage numbers survive skipped tiers and reaction targets join their normal pools',()=>{
 assert.deepEqual(run({targets:{587:1}}).stages.map(s=>s.number),[7])
 assert.deepEqual(run({targets:{638:3}},{buyTypes:['fuel','composite']}).stages.map(s=>s.number),[5,7])
 const r=run({targets:{12005:10,16670:200,17769:10,638:2}},profile)
 assert.equal(job(r,16670).stage,2)
 assert.equal(job(r,17769).stage,1)
 for(const j of r.jobs){
  if(catalog[j.id].group===428)assert.equal(j.stage,1)
  if(catalog[j.id].group===429)assert.equal(j.stage,2)
 }
})

import {appendOrders} from '../lib/plan.mjs'
test('Repeated pastes add jobs without replacing other products or settings',()=>{
 const first=appendOrders(empty(),'Tengu,10,None,Malfunctioning,2\nRifter,5',catalog)
 const next=appendOrders(first,'Tengu,10,None,Malfunctioning,2\nRifter,7',catalog)
 assert.deepEqual(next.targets,{29984:40,587:12})
 assert.equal(next.orders[29984].count,4)
 assert.equal(first.orders[29984].count,2)
 assert.throws(()=>appendOrders(next,'Rifter,5\nUnknown,2',catalog))
 assert.equal(next.targets[587],12)
})
test('Different blueprints for one product retain independent run counts and materials',()=>{
 const p=appendOrders(empty(),'Ishtar,2,Accelerant,3\nIshtar,1,None,2\nIshtar,2,Accelerant,1',catalog)
 const result=run(p)
 const ships=result.jobs.filter(j=>j.id==='12005')
 assert.equal(p.targets[12005],10)
 assert.deepEqual(ships.map(j=>[j.eff.bpc.decryptor,j.runs,j.slots]),[['Accelerant',2,4],['None',1,2]])
 assert.equal(job(result,626).need,10)
})
test('Auto and fixed orders add in either order',()=>{
 for(const lines of ['Rifter,7\nRifter,10,8,16,2','Rifter,10,8,16,2\nRifter,7']){
  const p=appendOrders(empty(),lines,catalog)
  assert.equal(p.targets[587],27)
  assert.deepEqual(run(p).jobs.filter(j=>j.id==='587').map(j=>j.need),[20,7])
 }
})

import {orderText} from '../lib/plan.mjs'
test('Recognized rows retain line numbers, separate job fields and unedited input',()=>{
 const productText='Tengu,10,None,Malfunctioning,2\n\nUnknown,3\nTengu\t1\tAccelerant\t4\nRifter,8\n'
 assert.equal(orderText({productText},catalog),productText)
 const {rows,bad,data}=parseOrders(productText,catalog)
 assert.equal(bad.length,1)
 assert.equal(data[29984],24)
 assert.deepEqual(rows.map(r=>[r.line,r.runs,r.decryptor,r.relic,r.jobs]),[
  [0,10,'None','Malfunctioning',2],[3,1,'Accelerant','Wrecked',4],[4,8,'—','—','Auto']
 ])
})
test('Older drafts reconstruct fixed and automatic orders without double counting',()=>{
 const p=appendOrders(empty(),'Rifter,10,8,16,3\nRifter,5\nTengu,10,None,Malfunctioning,2\nIshtar,2,Accelerant,3',catalog)
 const restored=parseOrders(orderText(p,catalog),catalog)
 assert.deepEqual(restored.data,p.targets)
 assert.deepEqual(restored.orders,p.orders)
})

test('Add product rows preserve blueprint fields for every job type',()=>{
 for(const [id,order,line] of [
  [587,{runs:8,count:3,me:0,te:16},'Rifter,8,0,16,3'],
  [12005,{runs:2,count:5,decryptor:'Accelerant'},'Ishtar,2,Accelerant,5'],
  [29984,{runs:10,count:2,decryptor:'None',relic:'Malfunctioning'},'Tengu,10,None,Malfunctioning,2'],
  [16670,{runs:41,count:56},catalog[16670].name+',41,56']
 ]){
  const text=orderText({targets:{[id]:order.runs*order.count},orders:{[id]:order}},catalog)
  assert.equal(text,line)
  const parsed=parseOrders('Rifter,2\n'+text,catalog)
  assert.deepEqual(parsed.bad,[])
  assert.equal(parsed.data[id],order.runs*order.count+(id===587?2:0))
 }
})

test('Black theme survives config transfers, earlier settings default to light',()=>{
 const file=writeSettings({...industryExample(),blackTheme:true},catalog)
 assert.equal(readSettings(file,catalog).blackTheme,true)
 const legacy=JSON.parse(file)
 delete legacy.settings.blackTheme
 assert.equal(readSettings(JSON.stringify(legacy),catalog).blackTheme,false)
})

test('Eight stage pools are independent and classify explicit and intermediate orders identically',()=>{
 const targets={16659:100,16670:100,25237:10,30303:200,29039:20,21009:100,11478:10,587:10,12005:1,29984:2,53035:20}
 const r=run({targets},{...profile,manufacturing:5,reaction:6})
 assert.deepEqual(r.stages.map(s=>s.number),[1,2,3,4,5,6,7,8])
 for(const [id,stage] of Object.entries({16659:1,16670:2,25237:3,30303:4,29039:5,53035:5,21009:6,11478:7,587:7,12005:8,29984:8}))assert.equal(job(r,id).stage,stage,catalog[id].name)
 for(const s of r.stages){
  assert.ok(s.peak<=(s.number<=4?6:5))
  assert.equal(s.number<=4?s.manufacturing:s.reaction,0)
 }
 assert.equal(job(r,25237).slots,5)
 assert.equal(job(r,21009).slots,5)
})
test('Old row edits cannot silently affect automatic jobs or explicit blueprint specs',()=>{
 const targets={587:10}
 const p={targets,tune:{587:{me:0,te:0,slots:1,runs:99,sec:555}}}
 assert.deepEqual(run(p),run({targets}))
 const j=job(run({...p,orders:{587:{runs:5,count:2,me:7,te:12}}}),587)
 assert.deepEqual([j.eff.me,j.eff.te,j.slots,j.runs],[7,12,10,1])
})
test('Shopping volume uses remaining purchases and numeric sorting keeps missing prices last',()=>{
 const r=run({targets:{12005:3},stock:'Vexor 2',reserve:'Vexor 1'},profile)
 const hull=r.shopping.find(j=>j.id==='626')
 assert.equal(hull.qty,2)
 assert.equal(hull.volume,20000)
 const rows=[{id:34,qty:30,volume:0.3},{id:35,qty:2,volume:0.02},{id:36,qty:100,volume:1}]
 const price=id=>({34:2,35:10})[id]
 for(const [key,direction,expected] of [['volume',1,[35,34,36]],['unit',-1,[35,34,36]],['estimated',-1,[34,35,36]],['unit',1,[34,35,36]]]){
  assert.deepEqual(sortedShopping(rows,catalog,price,[key,direction]).map(r=>r.id),expected)
 }
})
test('Sales tax defaults for old settings, supports zero, and is deducted once on target units',()=>{
 const file=JSON.parse(writeSettings(industryExample(),catalog))
 delete file.settings.saleTax
 assert.equal(readSettings(JSON.stringify(file),catalog).saleTax,3.375)
 const p={targets:{587:2}},r={fees:30,shopping:[]}
 for(const [saleTax,sales] of [[5.375,94625],[0,100000],[100,0]]){
  const result=estimates(p,catalog,{...defaults,saleTax,brokerFee:0,salePrices:{587:50000}},r,{})
  assert.deepEqual([result.sales,result.outputs[0].proceeds,result.net],[sales,sales,sales-30])
 }
 for(const saleTax of [-1,101])assert.throws(()=>validateSettings({...defaults,saleTax},catalog))
})

import {scheduleBatches} from '../lib/plan.mjs'
test('Neurolink precursors share capacity with Meta-Operant inside Molecular-Forged and visible numbering is contiguous',()=>{
 const r=run({targets:{57458:4,57463:3,57466:3,587:1}})
 assert.deepEqual(r.stages.map(s=>[s.number,s.display]),[[3,1],[7,2]])
 for(const id of [57458,57459,57460,57461,57462,57463,57466])assert.equal(job(r,id).stage,3)
 assert.ok(job(r,57461).endWave===job(r,57458).wave)
})
test('Batch rows preserve runs, fees, queue durations and slot limits after sorting',()=>{
 const r=run({targets:{57458:5,16670:12,12005:26},orders:{12005:{runs:2,count:13,decryptor:'Accelerant'}}},{manufacturing:3,reaction:2})
 const sums={reaction:0,manufacturing:0}
 for(const s of r.stages){
  const batches=[...scheduleBatches(s,['name',-1])]
  assert.equal(batches.length,s.waves)
  const rows=batches.flatMap(b=>b.rows)
  for(const b of batches){
   const kind=b.rows[0].kind
   assert.ok(b.slots<=(kind==='reaction'?2:3))
   sums[kind]+=Math.max(...b.rows.map(j=>j.duration))
   assert.deepEqual(b.rows.map(j=>j.name),b.rows.map(j=>j.name).sort((x,y)=>y.localeCompare(x)))
  }
  for(const j of s.jobs){
   const sum=k=>rows.filter(x=>x.key===j.key).reduce((n,x)=>n+x[k],0)
   for(const k of ['slots','total','need','made'])assert.equal(sum(k),j[k])
   assert.equal(sum('cost'),j.fee.total)
  }
 }
 for(const k in sums)assert.ok(Math.abs(sums[k]-r.queues[k])<1e-6)
 assert.ok(Math.abs(Math.max(...Object.values(sums))-r.seconds)<1e-6)
})

test('Mixed blueprint jobs fill each batch before starting the next',()=>{
 const p=appendOrders(empty(),'Ishtar,2,Accelerant,3\nTengu,10,None,Malfunctioning,3',catalog)
 for(const manufacturing of [1,2,3,4,5,6,10]){
  const s=run(p,{manufacturing}).stages.at(-1)
  const batches=[...scheduleBatches(s,['name',1])]
  assert.equal(batches.length,Math.ceil(6/manufacturing))
  assert.ok(batches.slice(0,-1).every(b=>b.slots===manufacturing))
  assert.equal(batches.reduce((n,b)=>n+b.slots,0),6)
  assert.equal(batches.reduce((n,b)=>n+b.seconds,0),s.seconds)
  for(const j of s.jobs){
   const rows=batches.flatMap(b=>b.rows.filter(x=>x.id===j.id))
   assert.equal(rows.reduce((n,row)=>n+row.total,0),j.total)
   assert.ok(rows.every(row=>row.runs===j.runs))
  }
 }
})
test('Five Molecular-Forged products share a pool across dependency depths',()=>{
 for(const reaction of [1,2,4,5,6,12,450]){
  const s=run({targets:{57458:5}},{reaction}).stages[0]
  assert.equal(s.waves,Math.ceil(5/reaction))
  assert.ok(s.peak<=reaction)
  assert.equal(s.jobs.length,5)
 }
})
test('Legacy Tech I defaults no longer affect the planner or exported settings',()=>{
 const eff=job(run({targets:{587:1}},{me:1,te:0}),587).eff
 assert.deepEqual([eff.me,eff.te],[10,20])
 const file=JSON.parse(writeSettings(industryExample(),catalog))
 assert.ok(!('me' in file.settings||'te' in file.settings))
 assert.deepEqual(readSettings(JSON.stringify({...file,version:5,settings:{...file.settings,me:1,te:2}}),catalog),industryExample())
})

import {productionTypes,productionType,defaultStages,stageAssignments} from '../lib/stages.mjs'
test('Every recipe maps to one type and the default eight stages partition all 24 types',()=>{
 const byType=stageAssignments(defaultStages)
 assert.equal(defaultStages.length,8)
 assert.equal(byType.size,24)
 const seen=new Set()
 for(const [id,v] of Object.entries(catalog)){
  const type=productionType(id,catalog)
  if(!v.kind){assert.equal(type,null);continue}
  seen.add(type)
  assert.ok(byType.has(type),v.name)
  assert.equal(byType.get(type)<=4,v.kind==='reaction',v.name)
 }
 assert.deepEqual(seen,new Set(Object.keys(productionTypes)))
 const cases={intermediate:[16659],composite:[16670],biochemical:[25237],molecular:[57458,57461,57463],polymer:[30303],
 sub1:[587],sub2:[12005],capital1:[20183,28352],capital2:[28844,77283],super:[671,23913],
 structure:[35825,21947,35921,37216,37217,47323],t3Parts:[30466],equipment:[2046],module:[2048],ammo1:[209,37846],ammo2:[2629],drone1:[2183,23055],drone2:[2185,40556,47141],
 t3:[34317,45625,29984],ram:[11478],fuel:[4051],advanced:[11531],cap2Parts:[29039,53036],capitalParts:[21009]}
 for(const [type,ids] of Object.entries(cases))for(const id of ids)assert.equal(productionType(id,catalog),type,catalog[id].name)
})
test('Moving a type into a dedicated stage changes actual balancing and stage order',()=>{
 const p={targets:{587:10,2183:10}}
 const stages=[{name:'Drone line',types:['drone1']},...defaultStages.map(s=>({...s,types:s.types.filter(t=>t!=='drone1')}))]
 const separate=run(p,{manufacturing:2,stages})
 const together=run(p,{manufacturing:2})
 assert.equal(together.stages.length,1)
 assert.deepEqual(together.jobs.map(j=>j.slots),[1,1])
 assert.deepEqual(separate.stages.map(s=>[s.name,s.display,s.manufacturing]),[['Drone line',1,2],[defaultStages[6].name,2,2]])
 assert.deepEqual(separate.jobs.map(j=>j.slots),[2,2])
})
test('Mixed custom stage preserves each activity capacity, material demand and queue time',()=>{
 const stages=[{name:'Combined',types:Object.keys(productionTypes)}]
 const r=run({targets:{12005:12,57458:5,587:10,16670:300}},{stages,manufacturing:2,reaction:3})
 assert.equal(r.stages.length,1)
 const [s]=r.stages
 assert.deepEqual(s.times,r.queues)
 assert.equal(s.seconds,Math.max(...Object.values(r.queues)))
 assert.equal(s.seconds,r.seconds)
 const batches=[...scheduleBatches(s,['name',1])]
 assert.equal(batches.length,s.waves)
 for(const b of batches)for(const kind of ['reaction','manufacturing']){
  const slots=b.rows.filter(j=>j.kind===kind).reduce((n,j)=>n+j.slots,0)
  assert.ok(slots<=(kind==='reaction'?3:2))
 }
 for(const j of r.jobs){
  assert.equal(j.stage,1)
  assert.equal(batches.flatMap(b=>b.rows).filter(row=>row.key===j.key).reduce((n,row)=>n+row.total,0),j.total)
  assert.equal(j.gross,r.jobs.flatMap(t=>t.inputs).filter(i=>i.id===j.id).reduce((n,i)=>n+i.amount,0))
 }
})
test('Stage settings survive export, migrate old files, and reject ambiguous or incomplete groups',()=>{
 const stages=defaultStages.slice().reverse()
 const c={...industryExample(),stages}
 const file=JSON.parse(writeSettings(c,catalog))
 assert.deepEqual(readSettings(JSON.stringify(file),catalog),c)
 delete file.settings.stages
 assert.deepEqual(readSettings(JSON.stringify(file),catalog).stages,defaultStages)
 for(const invalid of [[],stages.slice(1),[...stages,stages[0]],[{name:'Bad',types:['unknown']}]]){
  assert.throws(()=>validateSettings({...c,stages:invalid},catalog))
 }
})

test('Scheduling types preserve structure, equipment and advanced component rig eligibility',()=>{
 const config=rig=>({...defaults,facilities:[{id:'site',hull:'Raitaru',security:2,rigs:[rig]}]})
 for(const [id,rig] of [[21947,'43875'],[35921,'43875'],[37217,'43875'],[30466,'43867'],[2048,'43920']]){
  const factor=r=>efficiency(catalog[id],config(r)).factor
  assert.ok(factor(rig)<factor(''),catalog[id].name)
  for(const other of ['43875','43867','43920'])if(other!==rig)assert.equal(factor(other),factor(''),catalog[id].name)
 }
 const recipes=Object.keys(catalog).filter(i=>catalog[i].kind)
 assert.equal(recipes.filter(i=>productionType(i,catalog)==='t3Parts').length,16)
 for(const id of recipes){
  const v=catalog[id]
  if(v.family==='Structure'&&(v.group===536||v.name.includes('Standup ')))assert.equal(productionType(id,catalog),'structure',v.name)
 }
})
test('Old layouts merge structure parts, retain T3 placement and split capital components',()=>{
 for(const version of [2,3]){
  const file=JSON.parse(writeSettings(industryExample(),catalog))
  file.version=version
  const old=file.settings.stages.reverse()
  for(const s of old)s.types=s.types.filter(k=>!['cap2Parts','t3Parts'].includes(k))
  if(version===3)old.push({name:'Structure supplies',types:['structureParts']},{name:'Hybrid parts',types:['t3Parts']})
  const restored=readSettings(JSON.stringify(file),catalog)
  assert.deepEqual(upgradeHullSettings(file.settings).stages,restored.stages)
  const byType=stageAssignments(restored.stages)
  assert.equal(byType.get('structure'),2)
  assert.equal(byType.get('advanced'),byType.get('cap2Parts'))
  assert.equal(byType.get('t3Parts'),version===3?9:byType.get('advanced'))
  assert.equal(restored.stages.length,version===3?9:8)
  assert.deepEqual(readSettings(writeSettings(restored,catalog),catalog),restored)
 }
})
test('T2 capital parts can balance separately, including capital Triglavian components',()=>{
 const stages=defaultStages.map(s=>({...s,types:s.types.filter(k=>k!=='cap2Parts')}))
 stages.push({name:'Capital line',types:['cap2Parts']})
 const settings=readSettings(writeSettings({...industryExample(),stages},catalog),catalog)
 const r=run({targets:{11531:1,29039:1,53035:1,53036:1,53037:1,21009:1}},settings)
 for(const id of [29039,53035,53036,53037])assert.equal(job(r,id).stage,9)
 assert.equal(job(r,11531).stage,5)
 assert.equal(job(r,21009).stage,6)
 assert.equal(Object.keys(catalog).filter(i=>productionType(i,catalog)==='cap2Parts').length,43)
})
test('Booster, Molecular-Forged and Polymer reactions have independently assignable types',()=>{
 const selected={biochemical:712,molecular:4096,polymer:974}
 for(const [type,group] of Object.entries(selected)){
  const ids=Object.keys(catalog).filter(i=>productionType(i,catalog)===type)
  assert.equal(ids.length,{biochemical:32,molecular:12,polymer:9}[type])
  for(const i of ids){
   assert.equal(catalog[i].group,group)
   if(group===712)assert.match(catalog[i].name,/Booster$/)
  }
 }
 const stages=defaultStages.map(s=>({...s,types:s.types.filter(k=>k!=='molecular')}))
 stages.push({name:'Neurolinks',types:['molecular']})
 const r=run({targets:{25237:2,57461:8,57463:2,30303:2}},{stages})
 assert.deepEqual(r.stages.map(s=>s.name),['Biochemical reactions','Polymer reactions','Neurolinks'])
 for(const id of [57461,57463])assert.equal(job(r,id).stage,9)
 assert.equal(job(r,30303).stage,4)
 assert.equal(job(r,25237).stage,3)
 assert.equal(run({targets:{57461:1}}).stages[0].name,'Molecular-Forged reactions')
 const bought=run({targets:{57458:1}},{buyTypes:['molecular']})
 assert.ok(buy(bought,57461)>0)
})
test('Version 4 layouts migrate Hybrid to Polymer and add Molecular-Forged once',()=>{
 const file=JSON.parse(writeSettings(industryExample(),catalog))
 file.version=4
 file.settings.stages[2]={name:'Gas line',types:['biochemical']}
 file.settings.stages[3]={name:'Hybrid reactions',types:['hybrid']}
 const restored=readSettings(JSON.stringify(file),catalog)
 assert.deepEqual(restored.stages[2],{name:'Gas line',types:['biochemical','molecular']})
 assert.deepEqual(restored.stages[3],defaultStages[3])
 assert.deepEqual(upgradeHullSettings(file.settings).stages,restored.stages)
 assert.deepEqual(readSettings(writeSettings(restored,catalog),catalog),restored)
})

test('T1 ship orders balance across slots with the entered ME and TE',()=>{
 for(const [id,name] of [[23773,'Ragnarok'],[19720,'Revelation'],[587,'Rifter']]){
  for(const line of [name+',25',name+',25,1',name+',25,10,20,1',name+',5,10,20,5']){
   const r=run(appendOrders(empty(),line,catalog),{manufacturing:450})
   const j=job(r,id)
   assert.deepEqual([j.slots,j.runs,j.total,j.total-j.need,j.duration],[25,1,25,0,j.eff.sec],line)
  }
  for(const slots of [1,5]){
   const j=job(run(appendOrders(empty(),name+',25,7,14,1',catalog),{manufacturing:slots}),id)
   assert.deepEqual([j.slots,j.runs,j.eff.me,j.eff.te],[slots,25/slots,7,14])
  }
 }
})
test('Invented T2 and T3 ships keep their requested runs even with spare slots',()=>{
 const r=run(appendOrders(empty(),'Ishtar,2,Accelerant,3\nTengu,10,None,Malfunctioning,2',catalog),{manufacturing:450})
 for(const [id,count,runs] of [[12005,3,2],[29984,2,10]]){
  const j=job(r,id)
  assert.deepEqual([j.slots,j.runs],[count,runs])
 }
})
