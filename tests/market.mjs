import test from 'node:test'
import assert from 'node:assert/strict'
import {JITA,CJ} from '../lib/pricing.mjs'
import {fuzzQuotes,cjQuotes,mergeStation,restoreQuotes,refreshBatch,refreshComparison} from '../lib/market.mjs'
import {GET} from '../app/api/market/route.ts'
const ids=['34'],prior={34:{buy:2,sell:4,updated:'2026-10-01',source:'Fuzzwork'}}
const raw={34:{buy:{max:'3.76'},sell:{min:'3.87'}}}
test('Station feeds extract highest bid and lowest ask and reject empty books',()=>{
 assert.equal(fuzzQuotes(raw,ids)[34].buy,3.76)
 assert.deepEqual(fuzzQuotes({34:{buy:{max:0},sell:{min:'0'}}},ids),{})
 assert.deepEqual(cjQuotes('<type id="34"><max>0</max><min>0</min></type>',ids),{})
})
test('A failed side retains its own price and date even across reloads',()=>{
 const q=mergeStation(prior,ids,{34:{buy:3,sell:null,updated:'2026-12-01'}})
 assert.equal(q[34].buySaved,false)
 assert.equal(q[34].sellSaved,true)
 assert.equal(q[34].sell,4)
 assert.equal(q[34].sellAt,'2026-10-01')
 const saved=restoreQuotes({[JITA]:prior},{[JITA]:q})
 assert.equal(saved[JITA][34].buyAt,'2026-12-01')
 assert.equal(saved[JITA][34].buySaved,true)
 assert.equal(saved[CJ][34],undefined)
 assert.equal(mergeStation(q,ids,prior)[34].buy,3)
})
test('Legacy Jita rows never overwrite Fuzzwork',()=>{
 const old={34:{buy:99,updated:'2026-12-02'}}
 assert.equal(restoreQuotes({[JITA]:prior},{[JITA]:old})[JITA][34].buy,2)
})
test('Jita and regional history never request Goonmetrics, including failures',async t=>{
 const request=q=>GET(new Request('https://test/api/market?station='+JITA+'&ids=34'+q))
 const mock=t.mock.method(globalThis,'fetch',async()=>Response.json(raw))
 assert.equal((await (await request('')).json())[34].sell,3.87)
 assert.match(mock.mock.calls[0].arguments[0],/market\.fuzzwork\.co\.uk.*station=60003760&types=34/)
 mock.mock.mockImplementation(async()=>Response.json([]))
 await request('&history=1')
 assert.match(mock.mock.calls[1].arguments[0],/esi\.evetech\.net.*10000002\/history/)
 mock.mock.mockImplementation(async()=>new Response(null,{status:503}))
 assert.equal((await request('')).status,503)
 assert.equal(mock.mock.callCount(),3)
})
test('Failed refresh leaves last good estimates identified as saved',async t=>{
 t.mock.method(globalThis,'fetch',async()=>{throw Error('offline')})
 let cache={[JITA]:prior}
 assert.equal(await refreshBatch(JITA,ids,new AbortController().signal,fn=>cache=fn(cache)),false)
 assert.equal(cache[JITA][34].sell,4)
 assert.equal(cache[JITA][34].sellSaved,true)
})
test('A comparison cycle deduplicates presets and saved IDs across both markets',async t=>{
 const ids=Array.from({length:102},(_,i)=>String(i+1))
 const market={lists:[ids.slice(0,30),ids.slice(30,99)],items:Object.fromEntries(ids.map(id=>[id,{}]))}
 const seen={[JITA]:[],[CJ]:[]}
 const mock=t.mock.method(globalThis,'fetch',async path=>{
  const q=new URL(path,'https://test').searchParams
  const list=q.get('ids').split(',')
  assert.ok(list.length<=50)
  seen[q.get('station')].push(...list)
  return Response.json(Object.fromEntries(list.map(id=>[id,{buy:3,sell:4}])))
 })
 let cache={}
 const cycle=()=>refreshComparison(market,['75','100','101','102','bad','100'],new AbortController().signal,fn=>cache=fn(cache))
 assert.deepEqual(await cycle(),[])
 for(const station of [JITA,CJ])assert.deepEqual(seen[station],ids)
 assert.equal(mock.mock.callCount(),6)
 assert.deepEqual(await cycle(),[])
 assert.equal(mock.mock.callCount(),12)
})
test('A C-J outage is reported separately and leaves Jita usable',async t=>{
 t.mock.method(globalThis,'fetch',async path=>path.includes('station='+CJ)?new Response(null,{status:503}):Response.json(prior))
 let cache={}
 assert.deepEqual(await refreshComparison({lists:[ids],items:{}},[],new AbortController().signal,fn=>cache=fn(cache)),[CJ])
 assert.equal(cache[JITA][34].sell,4)
})
