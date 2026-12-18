import test from 'node:test'
import assert from 'node:assert/strict'
import {partition,workload,minimumJobs,place} from '../lib/partition.mjs'
import {fixedCopy,balancesHull,sourcingTypes} from '../lib/stages.mjs'
import {defaults,plan,empty,parseOrders,appendOrders,scheduleBatches,batchSlots} from '../lib/plan.mjs'
import db from '../public/catalog.json' with {type:'json'}

function run(text,manufacturing){
 const order=appendOrders(empty(),text,db)
 return plan(db,{...empty(),...order},{...defaults,manufacturing,buyTypes:sourcingTypes})
}
test('Navy and pirate hulls including capitals retain fixed job sizes and research',()=>{
 for(const name of ['Tempest Fleet Issue','Phoenix Navy Issue','Worm','Caldari Navy Hookbill','Caiman','Vendetta','Azariel','Sarathiel','Dagon','Molok','Tholos','Gila','Barghest','Revenant']){
  for(const limit of [1,4,450]){
   const r=run(name+',2,7,14,5',limit)
   const j=r.jobs[0]
   assert.deepEqual([j.slots,j.runs,j.eff.me,j.eff.te],[5,2,7,14],name)
   assert.equal(r.stages[0].waves,Math.ceil(5/limit))
   assert.ok(!balancesHull(j.id,db))
  }
 }
})
test('All fixed recipes interpret quantity as one run per copy, including automatic plans',()=>{
 for(const [id,v] of Object.entries(db)){
  if(!fixedCopy(id,db))continue
  const q=parseOrders(id+',10',db)
  assert.deepEqual([q.rows[0].jobs,q.rows[0].runs],[10,1],v.name)
  const r=run(id+',10',4)
  assert.deepEqual([r.jobs[0].slots,r.jobs[0].runs,r.stages[0].waves],[10,1,3],v.name)
 }
 for(const id of [587,23773,19720,11544,29039,30466]){
  const j=run(id+',10',2).jobs[0]
  assert.deepEqual([j.slots,j.runs],[2,5],j.name)
 }
})
test('A quantity-only copy order remains separate from a specified runs and jobs line',()=>{
 const r=run('Worm,10\nWorm,2,4',5)
 assert.deepEqual(r.jobs.map(j=>[j.runs,j.slots]),[[2,4],[1,10]])
 assert.equal(r.stages[0].waves,3)
 assert.equal(r.total,18)
})
test('Four slots, five products reduce a 13-hour plan to four hours',()=>{
 const mock={},targets={}
 for(const [i,need] of [120,10,10,10,10].entries()){
  mock[i+1]={...db[587],name:'Ship '+i,sec:450,mats:{}}
  targets[i+1]=need
 }
 const r=plan(mock,{...empty(),targets},{...defaults,manufacturing:4})
 assert.equal(r.seconds,4*3600)
 assert.deepEqual([...scheduleBatches(r.stages[0],[null,1])].map(b=>[b.slots,b.seconds]),[[4,10800],[4,3600]])
 assert.equal(batchSlots(r.stages[0],String),'(4 M) + (4 M)')
})
test('Whole BPCs may cross a cut as separate copies, with all materials and fees preserved',()=>{
 const r=run('Worm,2,5\nRifter,100\nTempest,3\nPhoenix Navy Issue,1,4',4)
 for(const s of r.stages){
  const batches=[...scheduleBatches(s,['name',1])]
  assert.equal(s.seconds,batches.reduce((sum,b)=>sum+b.seconds,0))
  assert.ok(batches.every(b=>b.slots<=4))
  for(const j of s.jobs){
   const rows=batches.flatMap(b=>b.rows.filter(v=>v.key===j.key))
   for(const field of ['slots','total','need','made'])assert.equal(rows.reduce((sum,v)=>sum+v[field],0),j[field])
   assert.ok(rows.every(v=>v.runs===j.runs))
   assert.equal(rows.reduce((sum,v)=>sum+v.cost,0),j.fee.total)
  }
 }
 for(const row of r.shopping)assert.equal(row.qty,r.jobs.reduce((sum,j)=>sum+(j.inputs.find(i=>i.id===row.id)?.amount||0),0))
})

// Independent brute force over both cuts and all slot allocations.
function brute(items,limit,freeWaves=false){
 function cost(i,end,free){
  if(i===end)return 0
  const j=items[i]
  let best=Infinity
  for(let n=1;n<=Math.min(j.fixed?1:j.need,free-(end-i-1));n++){
   best=Math.min(best,Math.max((j.fixed||Math.ceil(j.need/n))*j.eff.sec,cost(i+1,end,free-n)))
  }
  return best
 }
 function search(i,left){
  if(!left)return i===items.length?0:Infinity
  let best=Infinity
  for(let j=Math.max(i+1,items.length-(left-1)*limit);j<=Math.min(items.length,i+limit);j++)
   best=Math.min(best,cost(i,j,limit)+search(j,left-1))
  return best
 }
 if(freeWaves){
  const times=[0]
  for(let end=1;end<=items.length;end++){
   times[end]=Infinity
   for(let i=Math.max(0,end-limit);i<end;i++)times[end]=Math.min(times[end],times[i]+cost(i,end,limit))
  }
  return times.at(-1)
 }
 return search(0,Math.ceil(items.length/limit))
}
test('Small sorted partitions match exhaustive cuts and integer allocations',()=>{
 let seed=43
 const random=n=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)%n)+1
 for(let k=0;k<400;k++){
  const limit=1+random(4)
  const jobs=Array.from({length:limit+random(5)},(_,key)=>{
   const fixed=random(4)===1?random(3):0
   return {key,eff:{sec:random(20)/7},fixed,need:fixed?fixed*random(3):random(25)}
  }).sort((a,b)=>workload(b)-workload(a))
  const items=jobs.flatMap(j=>Array(minimumJobs(j)).fill(j))
  for(const priority of ['batches','time']){
  const answer=partition(jobs,limit,priority)
  if(!answer)continue
  for(const j of jobs){
   j.slots=answer.counts.get(j.key)
   j.duration=(j.fixed||Math.ceil(j.need/j.slots))*j.eff.sec
  }
  const actual=place(jobs,answer.cuts)
  assert.ok(actual.peak<=limit)
  assert.ok(Math.abs(actual.seconds-brute(items,limit,priority==='time'))<1e-8,JSON.stringify({limit,jobs}))
  }
 }
})
test('Triglavian, EDENCOM and CONCORD copies stay intact across batches',()=>{
 for(const id of [47269,47270,47271,49710,49711,49712,52907,54731,54732,54733,44993,44995,44996,47272,47924,47908,49770,54739,54769,54973]){
  assert.ok(fixedCopy(id,db)&&!balancesHull(id,db),db[id].name)
  const stage=run(id+',10',4).stages[0]
  assert.deepEqual([...scheduleBatches(stage,[null,1])].map(b=>b.slots),[4,4,2])
  assert.equal(stage.jobs[0].runs,1)
  if(!db[id].copies){
   const j=run(id+',2,6,12,5',450).jobs[0]
   assert.deepEqual([j.runs,j.slots,j.eff.me,j.eff.te],[2,5,6,12])
  }
 }
 for(const id of [53035,53036,53037,11544,30466,587,41459])assert.equal(fixedCopy(id,db),false)
})

test('Time priority can split a fitting stage and breaks duration ties by batch count',()=>{
 const mock={}
 for(let i=1;i<=4;i++)mock[i]={...db[587],name:'Ship '+i,sec:4500,mats:{}}
 function stage(priority,need){
  return plan(mock,{...empty(),targets:{1:need,2:1,3:1,4:1}},{...defaults,manufacturing:4,priority}).stages[0]
 }
 const regular=stage('batches',100),fast=stage('time',100)
 assert.deepEqual([regular.waves,regular.seconds],[1,100*3600])
 assert.deepEqual([fast.waves,fast.seconds],[2,26*3600])
 assert.equal(batchSlots(fast),'(4 M) + (3 M)')
 assert.equal(stage('time',2).waves,1)
})
test('Large mixed orders preserve repeated BPC waves and offsets',()=>{
 const jobs=[{key:1,need:400003,fixed:1,eff:{sec:3}},{key:2,need:100,eff:{sec:1}}]
 const solution=partition(jobs,4,'time')
 for(const j of jobs){
  j.slots=solution.counts.get(j.key)
  j.duration=Math.ceil(j.need/j.slots)*j.eff.sec
 }
 const stage=place(jobs,solution.cuts)
 assert.equal(stage.seconds,300028)
 assert.ok(stage.layout.length<10)
 assert.equal(stage.peak,4)
 assert.equal(stage.waves,100002)
 assert.equal(batchSlots({...stage,jobs,kind:'manufacturing'}),'100000 × (4 M) + (3 M) + (4 M)')
})
