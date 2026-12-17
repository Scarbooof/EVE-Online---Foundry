'use client'
import {useEffect,useState} from 'react'
import {CJ,JITA} from '../lib/pricing.mjs'

// Only serve public market data. No access to the hosted planner's browser state.
export default function PriceLink(){
 const [status,set]=useState(()=>window.opener?'Connected · Ready for market requests':'Open this link from the local Foundry file to request prices.')
 useEffect(()=>{
  const source=window.opener
  if(!source)return
  let stopped=false
  let total=0,requests=0
  const controller=new AbortController()
  async function receive(event){
   const msg=event.data
   if(event.source!==source||event.origin!=='null'||msg?.kind!=='foundry-quotes-v1')return
   const {station,ids,history}=msg
   const port=event.ports[0]
   if(!port||![CJ,JITA].includes(station)||typeof ids!=='string'||!/^\d{1,9}(,\d{1,9}){0,49}$/.test(ids)||typeof history!=='boolean')return
   if(requests>=6){port.postMessage(null);port.close();return}
   requests++
   set('Updating '+(history?'regional history':station===CJ?'C-J6MT':'Jita 4-4')+'…')
   try{
    const response=await fetch('/api/market?station='+station+'&ids='+ids+(history?'&history=1':''),{signal:controller.signal,cache:'no-store'})
    if(!response.ok)throw Error()
    const result=await response.json()
    total+=Object.keys(result).length
    port.postMessage(result)
    if(!stopped)set('Connected · '+total+' market records returned')
   }catch{
    port.postMessage(null)
    if(!stopped)set('Market request failed. Retry from the local file.')
   }finally{port.close();requests--}
  }
  window.addEventListener('message',receive)
  source.postMessage('foundry-ready-v1','*')
  return ()=>{stopped=true;controller.abort();window.removeEventListener('message',receive)}
 },[])
 return <main className="wrap"><h1>Foundry · Online updates</h1>
 <p role="status">{status}</p>
 <p>Keep this window open while using online prices in Foundry.html. Only item IDs, station IDs and history requests are used.</p>
 <button onClick={()=>window.close()}>Disconnect</button></main>
}
