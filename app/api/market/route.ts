import {esiHistory} from '../../../lib/trends.mjs'
import {JITA,CJ} from '../../../lib/pricing.mjs'
import {fuzzURL,fuzzQuotes,cjQuotes,historyURL} from '../../../lib/market.mjs'

export async function GET(request:Request) {
 const params=new URL(request.url).searchParams
 const station=params.get('station'),raw=params.get('ids')
 if(!station||![CJ,JITA].includes(station)||!raw||!/^\d{1,9}(,\d{1,9}){0,49}$/.test(raw))
  return new Response('Invalid market request',{status:400})
 const ids=raw.split(',')
 const get=(url:string)=>fetch(url,{signal:AbortSignal.any([request.signal,AbortSignal.timeout(8000)]),headers:{'User-Agent':'Foundry/1.3.2 EVE planner'}})
 const unavailable=()=>Response.json({error:'Market unavailable'},{status:503,headers:{'Cache-Control':'no-store'}})
 const respond=(data:object)=>Object.keys(data).length?Response.json(data,{headers:{'Cache-Control':'no-store'}}):unavailable()
 if(params.get('history')==='1'){
  if(ids.length!==1)return new Response('Request history for one type',{status:400})
  try{
   const res=await get(historyURL(ids[0]))
   if(res.status===429)return new Response(null,{status:429,headers:{'Retry-After':res.headers.get('Retry-After')||'60'}})
   if(!res.ok)return unavailable()
   const rows=await res.json() as {date:string,highest:number}[]
   return Response.json({[ids[0]]:esiHistory(rows)},{headers:{'Cache-Control':'private, max-age=3600'}})
  }catch{return unavailable()}
 }
 if(station===JITA){
  try{
   const res=await get(fuzzURL(ids))
   if(res.status===429)return new Response(null,{status:429,headers:{"Retry-After":res.headers.get("Retry-After")||"60"}})
   if(!res.ok)return unavailable()
   return respond(fuzzQuotes(await res.json(),ids))
  }catch{return unavailable()}
 }
 for(const host of ['goonmetrics.apps.gnf.lt','goonmetrics.apps.goonswarm.org']){
  if(request.signal.aborted)break
  try{
   const res=await get('https://'+host+'/api/price_data/?station_id='+CJ+'&type_id='+raw)
   if(res.status===429)break
   if(!res.ok)continue
   const data=cjQuotes(await res.text(),ids)
   if(Object.keys(data).length)return respond(data)
  }catch{}
 }
 return unavailable()
}
