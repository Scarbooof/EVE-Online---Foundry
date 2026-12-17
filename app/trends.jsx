'use client'
import {useEffect,useState} from 'react'
import {historyWindow,recentHighs,trendPath} from '../lib/trends.mjs'

// Each mounted chart subscribes to one item. Opening a whole list coalesces
// subscriptions into batches with at most two requests in flight.
const waiting=new Map(),cache=new Map()
let active=0,timer
function drain(){
 while(active<2&&waiting.size){
  const group=[...waiting.entries()].slice(0,25)
  for(const [id] of group)waiting.delete(id)
  active++
  fetch('/api/market?station=60003760&history=1&ids='+group.map(([id])=>id).join(','))
   .then(r=>r.ok?r.json():null).catch(()=>null).then(data=>{
    for(const [id,listener] of group){
     const points=data?.[id]
     if(points?.length)cache.set(id,{points,expires:Date.now()+3600000})
     listener(points)
    }
   }).finally(()=>{active--;drain()})
 }
}
// When the regional feed is unreachable and no saved days remain, try
// CCP's public regional history. Keep the individual requests sequential.
let fallback=Promise.resolve()
function useHistory(id){
 const [series,set]=useState(()=>{
  const cached=cache.get(id)
  return cached?.expires>Date.now()?{points:recentHighs(cached.points),status:''}:{points:[],status:'Loading…'}
 })
 const [attempt,retry]=useState(0)
 useEffect(()=>{
  let live=true,done=false,saved=[]
  const cached=cache.get(id)
  if(!attempt&&cached?.expires>Date.now())return
  const snapshot=import('../lib/history.json').then(({default:data})=>{
   if(!live||done)return
   saved=recentHighs(data[id]||[])
   if(saved.length)set(prev=>({points:saved,status:prev.status}))
  }).catch(()=>{})
  const receive=points=>{
   if(!live)return
   if(points?.length){
    done=true
    set({points:recentHighs(points),status:''})
   }else{
    snapshot.then(()=>{
     if(!live)return
     if(saved.length){
      set({points:saved,status:'Refresh unavailable'})
      return
     }
     fallback=fallback.then(async()=>{
      if(!live)return
      try{
       const res=await fetch('https://esi.evetech.net/latest/markets/10000002/history/?type_id='+id,{signal:AbortSignal.timeout(12000)})
       if(!res.ok)throw Error()
       const rows=await res.json()
       const days=recentHighs(rows.map(row=>[row.date,row.highest]))
       if(days.length)cache.set(id,{points:days,expires:Date.now()+3600000})
       if(live)set({points:days,status:days.length?'':'No recent trades reported'})
      }catch{
       if(live)set({points:[],status:points?'No recent trades reported':'Refresh unavailable'})
      }
     })
    })
   }
  }
  waiting.set(id,receive)
  clearTimeout(timer);timer=setTimeout(drain,40)
  return ()=>{live=false;if(waiting.get(id)===receive)waiting.delete(id)}
 },[id,attempt])
 return {...series,retry:()=>{set(prev=>({...prev,status:'Updating…'}));retry(n=>n+1)}}
}
const dateLabel=date=>new Date(date).toLocaleDateString('en-GB',{day:'numeric',month:'short',timeZone:'UTC'})
const price=value=>value.toLocaleString('en-US',{maximumFractionDigits:2})
export default function Trend({id,name}){
 const {points,status,retry}=useHistory(id)
 const [hover,highlight]=useState(null)
 const pending=status.endsWith('…')
 const {start}=historyWindow()
 if(!points.length)return <div className="trend trend-empty" role="status">{status}
 {status&&!pending&&<button className="bare" onClick={retry}>Retry</button>}</div>
 const values=points.map(([,v])=>v),low=Math.min(...values),high=Math.max(...values)
 const pad=(high-low)*.12||high*.03
 const min=Math.max(0,low-pad),max=high+pad
 const x=date=>112+660*(Date.parse(date)-Date.parse(start))/(29*86400000)
 const y=v=>11+126*(max-v)/(max-min)
 const last=points.at(-1)
 const selected=points[hover]||last
 const path=trendPath(points,x,y)
 return <div className="trend">
 {points[hover]&&<span className="trend-tip" style={x(selected[0])>440?{left:12}:{right:12}}>
 {dateLabel(selected[0])} · {price(selected[1])} ISK{status?' · Saved data':''}</span>}
 <svg viewBox="0 0 804 148" role="img" aria-label={name+' daily highs in The Forge, '+points[0][0]+' to '+last[0]+', '+price(low)+' to '+price(high)+' ISK'} onPointerLeave={()=>highlight(null)}>
 {[0,2,4].map(i=>{
  const v=min+(max-min)*i/4
  return <g key={i}><line x1="112" x2="772" y1={y(v)} y2={y(v)} stroke="#dfe5ec"/><text x="101" y={y(v)+4} textAnchor="end">{price(v)}</text></g>
 })}
 <path d={path} fill="none" stroke="#215d94" strokeWidth="2.2"/>
 <line x1={x(selected[0])} x2={x(selected[0])} y1="11" y2="137" stroke="#6885a1" strokeDasharray="3 4"/>
 {points.map(([date,v],i)=><g key={date} onPointerEnter={()=>highlight(i)} onPointerDown={()=>highlight(i)}>
 <circle cx={x(date)} cy={y(v)} r={date===selected[0]?4:1.7} fill="#154f86"/>
 <rect x={x(date)-11.4} y="5" width="22.8" height="138" fill="transparent"/></g>)}
 </svg></div>
}
