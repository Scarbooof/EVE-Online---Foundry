import {parseHistory} from '../../../lib/trends.mjs'
export async function GET(request:Request) {
 const params=new URL(request.url).searchParams
 const station=params.get('station'),ids=params.get('ids')
 if(!station||!['1049588174021','60003760'].includes(station)||!ids||!/^\d{1,9}(,\d{1,9}){0,49}$/.test(ids))return new Response('Invalid market request',{status:400})
 const history=params.get('history')==='1'
 const path=history?'price_history/?region_id=10000002':'price_data/?station_id='+station
 const hosts=['goonmetrics.apps.gnf.lt','goonmetrics.apps.goonswarm.org']
 for(const host of hosts){
  if(request.signal.aborted)break
  try{
   const resp=await fetch('https://'+host+'/api/'+path+'&type_id='+ids,{signal:AbortSignal.any([request.signal,AbortSignal.timeout(12000)])})
   if(resp.status===429)break
   if(!resp.ok)continue
   const xml=await resp.text()
   if(history){
    const quotes=parseHistory(xml,ids.split(','))
    if(Object.keys(quotes).length)return Response.json(quotes,{headers:{'Cache-Control':'private, max-age=3600'}})
    continue
   }
   if(!xml.includes('<price_data>'))continue
   const data:Record<string,unknown>={}
   for(const [,i,row] of xml.matchAll(/<type\s+id="(\d+)">([\s\S]*?)<\/type>/g)){
    const val=(key:string)=>row.match(new RegExp('<'+key+'>([^<]+)</'+key+'>'))?.[1]
    data[i]={sell:Number(val('min'))||null,buy:Number(val('max'))||null,weekly:val('weekly_movement')!=null?Number(val('weekly_movement')):null,updated:val('updated')}
   }
   if(!Object.keys(data).length)continue
   return Response.json(data,{headers:{'Cache-Control':'private, max-age=300'}})
  }catch{}
 }
 return Response.json({error:'Market unavailable'},{status:503})
}
