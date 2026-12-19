import test from 'node:test'
import assert from 'node:assert/strict'
import {JITA,CJ} from '../lib/pricing.mjs'
import {quoteLoader,quoteTTL,fresh,fuzzQuotes,cjQuotes,mergeStation,restoreQuotes,refreshBatch,refreshComparison} from '../lib/market.mjs'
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
 const quotes=quoteLoader(fn=>cache=fn(cache))
 const cycle=force=>refreshComparison(market,['75','100','101','102','bad','100'],new AbortController().signal,quotes,force)
 assert.deepEqual(await cycle(),[])
 for(const station of [JITA,CJ])assert.deepEqual(seen[station],ids)
 assert.equal(mock.mock.callCount(),6)
 assert.deepEqual(await cycle(),[])
 assert.equal(mock.mock.callCount(),6)
 assert.deepEqual(await cycle(true),[])
 assert.equal(mock.mock.callCount(),12)
})
test('A C-J outage is reported separately and leaves Jita usable',async t=>{
 t.mock.method(globalThis,'fetch',async path=>path.includes('station='+CJ)?new Response(null,{status:503}):Response.json(prior))
 let cache={}
 assert.deepEqual(await refreshComparison({lists:[ids],items:{}},[],new AbortController().signal,quoteLoader(fn=>cache=fn(cache))),[CJ])
 assert.equal(cache[JITA][34].sell,4)
})
test('Planner and comparison share station prices across reloads until exactly one hour',async t=>{
 let now=1800000000000,cache={}
 t.mock.method(Date,'now',()=>now)
 const traffic=[]
 t.mock.method(globalThis,'fetch',async path=>{
  const q=new URL(path,'https://test').searchParams
  traffic.push([q.get('station'),q.get('ids')])
  return Response.json(Object.fromEntries(q.get('ids').split(',').map(id=>[id,prior[34]])))
 })
 const update=fn=>cache=fn(cache),signal=new AbortController().signal
 const quotes=quoteLoader(update),market={lists:[['34','35']],items:{}}
 assert.equal(traffic.length,0)
 await quotes.load(JITA,['34'],signal)
 const expiry=now+3600000
 now+=3500000
 await refreshComparison(market,[],signal,quotes)
 assert.deepEqual(traffic,[[JITA,'34'],[CJ,'34,35'],[JITA,'35']])
 assert.equal(quotes.nextCheck(['34','35']),expiry)
 cache=restoreQuotes({},JSON.parse(JSON.stringify(cache)))
 const again=quoteLoader(update)
 again.remember(cache)
 now=expiry-1
 await again.load(JITA,['34','35'],signal)
 assert.equal(traffic.length,3)
 now++
 await refreshComparison(market,[],signal,again)
 assert.deepEqual(traffic.slice(3),[[JITA,'34']])
 await again.load(CJ,['34'],signal,true)
 assert.deepEqual(traffic.at(-1),[CJ,'34'])
 assert.equal(quoteTTL,3600000)
 assert.equal(fresh(now+1000),false)
})
test('Overlapping requests share a fetch, failed refreshes stay eligible to retry',async t=>{
 let cache={},offline=false
 const mock=t.mock.method(globalThis,'fetch',async()=>offline?new Response(null,{status:429}):Response.json(prior))
 const q=quoteLoader(fn=>cache=fn(cache)),ctl=new AbortController(),signal=new AbortController().signal
 const a=q.load(JITA,ids,ctl.signal),b=q.load(JITA,ids,signal)
 ctl.abort()
 await Promise.all([a,b])
 assert.equal(mock.mock.callCount(),1)
 assert.equal(cache[JITA][34].sell,4)
 offline=true
 assert.equal(await q.load(JITA,ids,signal,true),false)
 assert.equal(cache[JITA][34].sellSaved,true)
 offline=false
 await q.load(JITA,ids,signal)
 assert.equal(mock.mock.callCount(),3)
 assert.equal(cache[JITA][34].sellSaved,false)
})
