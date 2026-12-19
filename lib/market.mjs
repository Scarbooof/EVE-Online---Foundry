import {JITA,CJ} from './pricing.mjs'
export const quoteTTL=3600000
export function fresh(at,now=Date.now()){
 return Number.isFinite(at)&&at<=now&&now-at<quoteTTL
}
const positive=x=>Number.isFinite(+x)&&+x>0?+x:null
export const fuzzURL=ids=>'https://market.fuzzwork.co.uk/aggregates/?station='+JITA+'&types='+ids.join(',')
export const historyURL=id=>'https://esi.evetech.net/latest/markets/10000002/history/?datasource=tranquility&type_id='+id

export function fuzzQuotes(data,ids,updated=new Date().toISOString()){
 const rows={}
 for(const id of ids){
  const entry=data?.[id]
  const buy=positive(entry?.buy?.max),sell=positive(entry?.sell?.min)
  if(buy||sell)rows[id]={buy,sell,updated,source:'Fuzzwork'}
 }
 return rows
}
export function cjQuotes(xml,ids){
 const rows={}
 for(const [,id,row] of xml.matchAll(/<type\s+id="(\d+)"[^>]*>([\s\S]*?)<\/type>/g)){
  if(!ids.includes(id))continue
  const val=key=>row.match(new RegExp('<'+key+'>([^<]+)</'+key+'>'))?.[1]
  const buy=positive(val('max')),sell=positive(val('min'))
  if(buy||sell)rows[id]={buy,sell,weekly:positive(val('weekly_movement')),updated:val('updated'),source:'Goonmetrics'}
 }
 return rows
}

// Track each side separately. A missing bid must never erase a valid ask
// or give yesterday's cached bid the timestamp of today's ask.
export function mergeStation(previous,ids,incoming,restoring=false,now=Date.now()){
 const result={...previous}
 for(const id of ids){
  const old=previous[id]||{},next=incoming[id]||{},row={...old}
  // Retrieval time is independent of the timestamp published by the station.
  if(restoring){
   if(fresh(next.fetchedAt,now))row.fetchedAt=next.fetchedAt
  }else if(positive(next.buy)||positive(next.sell))row.fetchedAt=now
  else delete row.fetchedAt
  if(next.weekly!=null)row.weekly=next.weekly
  for(const side of ['buy','sell']){
   const date=side+'At',saved=side+'Saved'
   const oldTime=old[date]||old.updated,newTime=next[date]||next.updated
   const usable=positive(next[side])&&(!oldTime||!positive(old[side])||newTime>=oldTime)
   row[side]=usable?+next[side]:positive(old[side])
   row[date]=row[side]?(usable?newTime:oldTime):null
   row[saved]=!!row[side]&&(restoring||!usable)
  }
  row.updated=[row.buyAt,row.sellAt].filter(Boolean).sort()[0]||null
  row.source=next.source||old.source
  if(row.buy||row.sell||row.weekly!=null)result[id]=row
 }
 return result
}
export function restoreQuotes(snapshot,stored){
 return Object.fromEntries([JITA,CJ].map(st=>{
  const base=snapshot[st]||{},saved=stored?.[st]||{}
  const old=st===JITA?Object.fromEntries(Object.entries(saved).filter(([,q])=>q?.source==='Fuzzwork')):saved
  return [st,mergeStation(base,[...new Set([...Object.keys(base),...Object.keys(old)])],old,true)]
 }))
}
export async function refreshBatch(station,ids,signal,update,checked){
 let data={}
 try{
  const response=await fetch('/api/market?station='+station+'&ids='+ids.join(','),{signal:AbortSignal.any([signal,AbortSignal.timeout(19000)]),cache:'no-store'})
  if(response.status===429)data={}
  else if(!response.ok)throw Error('Quote service unavailable')
  else data=await response.json()
 }catch{
  if(signal.aborted)return false
  if(station===JITA){
   try{
    const response=await fetch(fuzzURL(ids),{signal:AbortSignal.any([signal,AbortSignal.timeout(8000)]),cache:'no-store',credentials:'omit'})
    if(response.ok)data=fuzzQuotes(await response.json(),ids)
   }catch{}
  }
 }
 if(signal.aborted)return false
 const now=Date.now()
 if(checked)for(const id of ids){
  const key=station+':'+id
  if(positive(data[id]?.buy)||positive(data[id]?.sell))checked.set(key,now)
  else checked.delete(key)
 }
 update(prev=>({...prev,[station]:mergeStation(prev[station]||{},ids,data,false,now)}))
 return ids.some(id=>data[id]?.buy||data[id]?.sell)
}

// One instance per planner. Share pending requests as well as completed
// quotes. Cancelling a consumer stops its queue, not another user's batch.
export function quoteLoader(update){
 const checked=new Map(),pending=new Map()
 function remember(cache){
  for(const station of [JITA,CJ]){
   for(const [id,row] of Object.entries(cache[station]||{})){
    const key=station+':'+id
    if(fresh(row.fetchedAt))checked.set(key,row.fetchedAt)
    else checked.delete(key)
   }
  }
 }
 async function load(station,ids,signal,force=false){
  const key=id=>station+':'+id
  const remaining=[...new Set(ids.map(String))].filter(id=>force||!fresh(checked.get(key(id))))
  let ok=true
  while(remaining.length&&!signal.aborted){
   const batch=[],waiting=new Set()
   while(remaining.length&&batch.length<50){
    const id=remaining.shift(),request=pending.get(key(id))
    if(request)waiting.add(request)
    else if(force||!fresh(checked.get(key(id))))batch.push(id)
   }
   if(batch.length){
    const request=refreshBatch(station,batch,new AbortController().signal,update,checked).finally(()=>{for(const id of batch)pending.delete(key(id))})
    for(const id of batch)pending.set(key(id),request)
    waiting.add(request)
   }
   if((await Promise.all(waiting)).includes(false))ok=false
  }
  return ok&&!signal.aborted
 }
 // Revisit when the oldest reused station quote expires, even if it was
 // originally fetched by the planner shortly before the first visit.
 function nextCheck(ids){
  let at=Date.now()
  for(const station of [JITA,CJ])for(const id of ids){
   const stamp=checked.get(station+':'+id)
   if(stamp)at=Math.min(at,stamp)
  }
  return at+quoteTTL
 }
 return {load,remember,nextCheck}
}

// Fetch each type once per station, including saved baskets and custom lists.
export function comparisonIds(market,extra){
 return [...new Set([...market.lists.flat(),...extra.map(String).filter(id=>Object.hasOwn(market.items,id))])]
}
export async function refreshComparison(market,extra,signal,quotes,force=false){
 const ids=comparisonIds(market,extra)
 const failed=new Set()
 await Promise.all([CJ,JITA].map(async station=>{
  if(!await quotes.load(station,ids,signal,force))failed.add(station)
 }))
 return [...failed]
}
