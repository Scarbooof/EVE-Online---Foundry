'use client'
import {useEffect,useState} from 'react'
import {historyWindow,recentHighs,trendPath} from '../lib/trends.mjs'

// ESI serves one type per request. Pace Expand all and discard queued
// requests when the corresponding details close.
const waiting=new Map(),cache=new Map()
let active=0,timer,after=0
function schedule(){
 if(timer||!waiting.size||active>=3)return
 timer=setTimeout(async()=>{
  timer=null
  if(!waiting.size)return
  if(Date.now()<after)return schedule()
  const [receive,id]=waiting.entries().next().value
  waiting.delete(receive)
  active++
  after=Date.now()+300
  schedule()
  try{
   const res=await fetch('/api/market?station=60003760&history=1&ids='+id,{signal:AbortSignal.timeout(12000)})
   if(res.status===429)after=Math.max(after,Date.now()+(Number(res.headers.get('Retry-After'))||60)*1000)
   if(!res.ok)throw Error()
   const points=recentHighs((await res.json())[id])
   cache.set(id,{points,expires:Date.now()+3600000})
   receive(points)
  }catch{receive(null)}
  finally{active--;schedule()}
 },Math.max(10,after-Date.now()))
}
function useHistory(id){
 const [series,set]=useState({points:[],status:'Loading…'})
 const [attempt,retry]=useState(0)
 useEffect(()=>{
  let live=true,done=false
  const cached=cache.get(id)
  const receive=points=>{
   if(!live)return
   done=!!points
   if(points)set({points,status:points.length?'':'No recent trades reported'})
   else set(prev=>({...prev,status:'Refresh unavailable'}))
  }
  if(!attempt&&cached?.expires>Date.now()){
   receive(recentHighs(cached.points))
   return
  }
  import('../lib/history.json').then(({default:data})=>{
   if(!live||done)return
   const points=recentHighs(cached?.points||data[id]||[])
   if(points.length)set(prev=>({points,status:prev.status}))
  }).catch(()=>{})
  waiting.set(receive,id)
  schedule()
  return ()=>{live=false;waiting.delete(receive)}
 },[id,attempt])
 return {...series,retry:()=>{set(prev=>({...prev,status:'Updating…'}));retry(n=>n+1)}}
}
const dateLabel=date=>new Date(date).toLocaleDateString('en-GB',{day:'numeric',month:'short',timeZone:'UTC'})
const price=value=>value.toLocaleString('en-US',{maximumFractionDigits:2})
export default function Trend({id,name}){
 const {points,status,retry}=useHistory(id)
 const [hover,highlight]=useState(null)
 const pending=status.endsWith('…')
 const {start,end}=historyWindow()
 if(!points.length)return <div className="trend trend-empty" role="status">{status}
 {status&&!pending&&<button className="bare" onClick={retry}>Retry</button>}</div>
 const values=points.map(([,v])=>v),low=Math.min(...values),high=Math.max(...values)
 const pad=(high-low)*.12||high*.03
 const min=Math.max(0,low-pad),max=high+pad
 const spacing=660*86400000/(Date.parse(end)-Date.parse(start))
 const x=date=>112+spacing*(Date.parse(date)-Date.parse(start))/86400000
 const y=v=>11+126*(max-v)/(max-min)
 const last=points.at(-1)
 const selected=points[hover]||last
 const path=trendPath(points,x,y)
 return <div className="trend" title="The Forge · 3 months of daily highs · CCP ESI">
 {status&&!points[hover]&&<span className="trend-tip" style={{left:12,pointerEvents:"auto"}}>Saved · {pending?status:<button onClick={retry}>Retry</button>}</span>}
 {points[hover]&&<span className="trend-tip" style={x(selected[0])>440?{left:12}:{right:12}}>
 {dateLabel(selected[0])} · {price(selected[1])} ISK{status?' · Saved data':''}</span>}
 <svg viewBox="0 0 804 148" role="img" aria-label={name+' three months of daily highs in The Forge, '+points[0][0]+' to '+last[0]+', '+price(low)+' to '+price(high)+' ISK'} onPointerLeave={()=>highlight(null)}>
 {[0,2,4].map(i=>{
  const v=min+(max-min)*i/4
  return <g key={i}><line x1="112" x2="772" y1={y(v)} y2={y(v)} stroke="#dfe5ec"/><text x="101" y={y(v)+4} textAnchor="end">{price(v)}</text></g>
 })}
 <path d={path} fill="none" stroke="#215d94" strokeWidth="2.2"/>
 <line x1={x(selected[0])} x2={x(selected[0])} y1="11" y2="137" stroke="#6885a1" strokeDasharray="3 4"/>
 {points.map(([date,v],i)=><g key={date} onPointerEnter={()=>highlight(i)} onPointerDown={()=>highlight(i)}>
 <circle cx={x(date)} cy={y(v)} r={date===selected[0]?4:1.2} fill="#154f86"/>
 <rect x={x(date)-spacing/2} y="5" width={spacing} height="138" fill="transparent"/></g>)}
 </svg></div>
}
