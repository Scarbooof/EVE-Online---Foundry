import {JITA,CJ} from './pricing.mjs'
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
export function mergeStation(previous,ids,incoming,restoring=false){
 const result={...previous}
 for(const id of ids){
  const old=previous[id]||{},next=incoming[id]||{},row={...old}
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
export async function refreshBatch(station,ids,signal,update){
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
 update(prev=>({...prev,[station]:mergeStation(prev[station]||{},ids,data)}))
 return ids.some(id=>data[id]?.buy||data[id]?.sell)
}

// Fetch each type once per station, including saved baskets and custom lists.
export async function refreshComparison(market,extra,signal,update){
 const ids=[...new Set([...market.lists.flat(),...extra.map(String).filter(id=>Object.hasOwn(market.items,id))])]
 const failed=new Set()
 await Promise.all([CJ,JITA].map(async station=>{
  for(let i=0;i<ids.length&&!signal.aborted;i+=50){
   if(!await refreshBatch(station,ids.slice(i,i+50),signal,update))failed.add(station)
  }
 }))
 return [...failed]
}
