'use client'
import {useEffect,useMemo,useRef,useState} from 'react'
import {ChevronDown,ChevronRight,Coins,Clock3,ListChecks} from "lucide-react"
import {items,recipes,bpcInfo,invent,inventionCosts,parseInvention,editOrder} from '../lib/invention.mjs'
import {blueprint,decryptors} from '../lib/industry.mjs'
import {sortedResults,summaryISK as money} from '../lib/pricing.mjs'
import {SortHeaders} from './sort-headers'
import {MarketChoices} from './industry'

function Blueprint({Item,db,row,sub,output}){
 const {id,name}=bpcInfo(db,row,output)
 return <span title={row.qty?name:db[row.id].name}><Item key={id} id={id} bpc={name} sub={sub}/></span>
}

export function OrderRows({db,rows,value,write,button,Item,Num,mode}){
 const inventing=!!mode,stock=mode==='stock'
 return <table className="order-edit" aria-label={stock?'Recognized inventory':inventing?'Required BPCs':'Recognized products'}>
 <thead><tr><th>{stock?'Item':inventing?'BPC':'Product'}</th>{!inventing&&<th>Runs</th>}<th>Decryptor</th><th>Relic</th><th>{stock?'Owned':'Jobs'}</th><th aria-label="Remove"/></tr></thead>
 <tbody>{rows.map(r=>{
  const {line,id,runs,jobs,decryptor,relic}=r,v=r.qty?items[id]:db[id]
  const set=patch=>write(editOrder(value,db,r,patch,inventing))
  const label=k=>v.name+' '+k+' · line '+(line+1)
  const select=(k,val,options)=><select aria-label={label(k)} value={val} onChange={e=>set({[k]:e.target.value})}>{options.map(o=><option key={o}>{o}</option>)}</select>
  return <tr key={line+'-'+id}>
   <td>{inventing&&(!r.qty||v.copy)?<Blueprint {...{Item,db}} row={r} sub={r.qty?'Source runs':runs+' runs / BPC'}/>:<Item db={r.qty?items:db} id={id}/>}</td>
   {!inventing&&<td><Num clamp label={label('runs')} value={runs} max={blueprint(v,r)?.cap??999999999} onChange={runs=>set({runs})}/></td>}
   <td>{!stock&&v.copies?select('decryptor',decryptor,Object.keys(decryptors)):decryptor||'—'}</td>
   <td>{!stock&&v.copies&&v.tech===3?select('relic',relic,Object.keys(v.copies)):relic||'—'}</td>
   <td>{stock?r.qty||jobs:<Num label={label('jobs')} value={jobs==='Auto'?null:jobs} placeholder="Auto" nullable={jobs==='Auto'} onChange={jobs=>set({jobs:jobs??'Auto'})}/>}</td>
   <td>{button(id,line, v.name)}</td>
  </tr>
 })}</tbody></table>
}

const store='foundry-invention'
function saved(){
 try{return JSON.parse(localStorage.getItem(store))||{}}catch{return {}}
}
export function Invention({db,c,config,quotes,cache,esi,adjust,EntryBox,AddProduct,Modal,Item,setInventionText,volumeText,totalVolume,copy,fmt,duration}){
 const [adding,open]=useState(false)
 const choices=useMemo(()=>Object.fromEntries(Object.keys(recipes).filter(id=>[2,3].includes(db[id]?.tech)).map(id=>[id,db[id]])),[db])
 const [inputs,set]=useState(saved),[tab,select]=useState(0),[tick,run]=useState(0)
 const [busy,loading]=useState(false),[failure,fail]=useState(false),force=useRef(false)
 const {orders='',stock=''}=inputs
 useEffect(()=>{try{localStorage.setItem(store,JSON.stringify({orders,stock}))}catch{}},[orders,stock])
 const desired=useMemo(()=>parseInvention(orders,db),[orders,db])
 const held=useMemo(()=>parseInvention(stock,db,true),[stock,db])
 const valid=desired.rows.length&&!desired.bad.length&&!held.bad.length
 const plan=useMemo(()=>{
  if(!tick||!valid)return null
  try{return invent(db,desired,held,c,esi.prices)}catch(e){return {error:e.message}}
 },[desired,held,c,esi,tick,valid,db])
 useEffect(()=>{
  const rows=plan?.materials?.filter(r=>r.buy&&!items[r.id].copy)??[]
  setInventionText(rows.map(r=>items[r.id].name+'\t'+r.buy).join('\n'))
 },[plan,setInventionText])
 const ids=plan?.materials?.filter(r=>r.buy&&!items[r.id].copy).map(r=>r.id).join(',')||''
 const saleIds=plan?.surplus?.map(r=>r.id).join(',')||''
 useEffect(()=>{
  const ctrl=new AbortController(),manual=force.current
  force.current=false
  const requests=new Map()
  for(const [market,list] of [[c.market,ids],[c.saleMarket,saleIds]]){
   if(list)requests.set(market,new Set([...(requests.get(market)||[]),...list.split(',')]))
  }
  queueMicrotask(()=>{if(!ctrl.signal.aborted){loading(requests.size>0);fail(false)}})
  if(!requests.size)return ()=>ctrl.abort()
  Promise.all([...requests].map(([market,set])=>quotes.load(market,[...set],ctrl.signal,manual)))
   .then(results=>{if(!ctrl.signal.aborted){loading(false);fail(results.includes(false))}})
  return ()=>ctrl.abort()
 },[ids,saleIds,tick,c.market,c.saleMarket,quotes])
 function calculate(manual){
  force.current=manual
  if(!manual)select(0)
  run(n=>n+1);adjust(manual)
 }
 function box(k,label,parsed){
  const value=inputs[k]||''
  function write(value){set({...inputs,[k]:value});run(0)}
  return <section className="card entries">
   <div className="row cardtitle"><h2>{label}</h2><div className="actions"><button className="bare" disabled={!value} onClick={()=>write('')}>Clear All</button>
   {k==='orders'&&<button className="primary" onClick={()=>open(true)}>Add product</button>}</div></div>
   {k==='orders'&&adding&&<Modal title="Add invention product" close={()=>open(false)}><AddProduct inventing db={choices} products={value} add={next=>{write(next);open(false)}}/></Modal>}
   <EntryBox {...{db,label,value,write}} mode={k} data={{}} rows={parsed.rows} warning={parsed.bad.slice(0,4)} remove={line=>write(value.split(/\r?\n/).filter((_,n)=>n!==line).join('\n'))}>
   {k==='orders'&&<button className="primary" disabled={!valid} onClick={()=>calculate(false)}>Calculate</button>}
   </EntryBox>
  </section>
 }
 const result=useMemo(()=>plan&&!plan.error?inventionCosts(plan,cache,c):null,[plan,cache,c])
 return <>
 <div className="two">{box('orders','Invention orders',desired)}{box('stock','Invention inventory',held)}</div>
 <div className="calcbar"><MarketChoices c={c} config={config}/><button disabled={!result||busy} onClick={()=>calculate(true)}>{busy?'Updating…':'Refresh prices'}</button>
 {result&&<PlanMessages {...{result,db,c,cache,esi,busy,failure}}/>}</div>
 {plan?.error&&<p className="warn" role="alert">{plan.error}</p>}
 {result&&<Results {...{result,db,tab,select,copy,fmt,duration,Item,volumeText,totalVolume}}/>}
 </>
}
const whole=v=>v==null?'—':Math.round(v).toLocaleString('en-US')
const slotLabel=n=>n+(n===1?' slot':' slots')
const batchLabel=row=>row.repeat>1?row.wave+'–'+(row.wave+row.repeat-1):row.wave
function slotText(batches){
 const parts=[]
 for(let i=0;i<batches.length;){
  const slots=batches[i].slots
  let count=0
  while(batches[i]?.slots===slots)count+=batches[i++].repeat
  const label=slotLabel(slots)
  if(count>3)parts.push(count+' × '+label)
  else parts.push(...Array(count).fill(label))
 }
 return parts.join(' + ')
}
function Stage({stage,index,db,Item,duration}){
 const [open,toggle]=useState(false)
 const {name,rows,headers,values,cost,time,output}=stage
 const batches=[]
 for(const row of rows){
  if(batches.at(-1)?.wave!==row.wave)batches.push({wave:row.wave,repeat:row.repeat??1,rows:[],slots:0,time:0})
  const batch=batches.at(-1)
  batch.rows.push(row)
  batch.slots+=row.slots
  batch.time=Math.max(batch.time,row.seconds)
 }
 return <>
 <button className="stage row bare" aria-expanded={open} onClick={()=>toggle(!open)}>
 <span>{open?<ChevronDown/>:<ChevronRight/>}<strong>Stage {index+1}</strong><i/>{name} <span className="muted">({rows.length})</span></span>
 <span className="stage-summary"><span title="Science slots by batch"><ListChecks/>{slotText(batches)}</span><i/>
 <span title="Stage cost"><Coins/>{cost==null?'—':whole(cost)+' ISK'}</span><i/><span title="Duration"><Clock3/>{duration(time)}</span></span>
 </button>
 {open&&<div className="scroll"><table className={'inv-table '+(output?'invention-queue':'copy-queue')}>
 <colgroup>{(output?[17,10,10,4,4,8,8,8,4,9,9,9]:[23,11,11,11,11,11,11,11]).map((w,i)=><col key={i} style={{width:w+'%'}}/>)}</colgroup>
 <thead><tr><SortHeaders columns={stage.columns} {...stage.sorting}/></tr></thead>
 {batches.map((b,i)=><tbody key={i}>
 {(batches.length>1||b.repeat>1)&&<tr className="batch"><th scope="rowgroup" colSpan={headers.length}>{b.repeat>1?'Batches':'Batch'} {batchLabel(b)} · {slotLabel(b.slots)} · {duration(b.time)}{b.repeat>1?' each':''}</th></tr>}
 {b.rows.map((r,pos)=><tr key={(r.group||r.id)+'/'+pos}>{values(r).map((val,k)=><td key={k}>{k===0?<Blueprint {...{Item,db,output}} row={r}/>:val}</td>)}</tr>)}
 </tbody>)}</table></div>}
 </>
}
function PlanMessages({result,db,c,cache,esi,busy,failure}){
 const {jobs,copies,shopping,purchase}=result
 const missing=[...new Set([...jobs,...copies].flatMap(j=>j.missing))].map(id=>db[id]?.name||id)
 const savedQuote=shopping.some(r=>cache[c.market]?.[r.id]?.[c.side+'Saved'])
 return <div className="inv-info planner-warning">
 {!jobs.length&&<span>Inventory covers all requested copies.</span>}
 {jobs.length>0&&!c.invention.index&&<span className="warn">Invention index is 0%.</span>}
 {copies.length>0&&!c.copyIndex&&<span className="warn">Copying index is 0%.</span>}
 {jobs.length>0&&!esi.live&&<span>Using bundled adjusted prices.</span>}
 {!busy&&(failure||purchase==null||savedQuote)&&<span className="warn">{purchase==null?'Missing material prices. Totals are incomplete.':failure?'Market refresh incomplete.':'Some estimates use saved prices.'}</span>}
 {!busy&&result.surplus.some(r=>r.unit==null)&&<span className="warn">Missing surplus prices.</span>}
 {missing.length>0&&<span className="warn">Missing adjusted prices for {missing.join(', ')}. Installation costs are incomplete.</span>}
 </div>
}
function Results({result,db,tab,select,copy,fmt,duration,Item,volumeText,totalVolume}){
 const {jobs,shopping,copies,surplus,seconds,copySeconds,copyCost,purchase,fees}=result
 const stages=[
  {name:'Copy',rows:copies,time:copySeconds,cost:copyCost,output:false,
   headers:['Source BPC','Planned runs','Runs / copy','Copies / slot','Slots','Time','Job cost','Cost / run'],
   values:r=>[bpcInfo(db,r).name,r.planned,r.perCopy,r.copiesPerSlot,r.slots,duration(r.seconds),whole(r.fee),whole(r.fee==null?null:r.fee/r.planned)]},
  {name:'Invention',rows:jobs,time:seconds,cost:fees,output:true,
   headers:['BPC','Decryptor','Relic','ME','TE','Expected','Chance','Runs / slot','Slots','Time','Job cost','Cost / run'],
   values:r=>[bpcInfo(db,r,true).name,r.decryptor,r.relic,r.me+'%',r.te+'%',r.attempts,(100*r.chance).toFixed(2)+'%',r.runs,r.slots,duration(r.seconds),whole(r.total),whole(r.per)]}
 ].filter(s=>s.rows.length)
 const [sorts,setSorts]=useState({})
 const sortProps=key=>({sort:sorts[key]||[null,1],change:value=>setSorts(prev=>({...prev,[key]:value}))})
 for(const stage of stages){
  const keys=stage.output?['name','decryptor','relic','me','te','attempts','chance','runs','slots','seconds','total','per']:
   ['name','planned','perCopy','copiesPerSlot','slots','seconds','fee','costPerRun']
  stage.columns=Object.fromEntries(keys.map((k,i)=>[k,stage.headers[i]]))
  stage.sorting=sortProps(stage.name)
  const rows=stage.rows.map(r=>({...r,name:bpcInfo(db,r,stage.output).name,
   ...(!stage.output&&{costPerRun:r.fee==null?null:r.fee/r.planned})}))
  stage.rows=sortedResults(rows,stage.sorting.sort).sort((a,b)=>a.wave-b.wave)
 }
 const titles=['Job queue','Shopping list','Surplus']
 const lists=[[...copies,...jobs],sortedResults(shopping,sortProps('shopping').sort),sortedResults(surplus,sortProps('surplus').sort)]
 const columns={name:'Material',...(tab===1?{qty:'Required',buy:'To buy'}:{qty:'Surplus amount'}),volume:'Volume (m³)',unit:'Unit price (ISK)',total:'Total price (ISK)'}
 const values=r=>[r.name,r.qty,...(tab===1?[r.buy]:[]),volumeText(r.volume),whole(r.unit),tab===1?fmt(r.total):whole(r.total)]
 const tsv=rows=>rows.map(a=>a.join('\t')).join('\n')
 const text=()=>tab===0?stages.map((s,i)=>tsv([['Stage '+(i+1),s.name],['Batch',...s.headers],...s.rows.map(r=>[batchLabel(r),...s.values(r)])])).join('\n\n'):
 tab===1?tsv(lists[1].map(r=>[r.name,r.buy])):tsv([Object.values(columns),...lists[2].map(values)])
 return <>
 <section className="card stats science-stats">{[['Total copy time',duration(copySeconds)],['Total invention time',duration(seconds)],['Material cost',money(purchase)],['Copy cost',money(copyCost)],['Invention cost',money(fees)]].map(([k,v])=><div key={k} className="metric"><span><small>{k}</small><strong>{v}</strong></span></div>)}</section>
 <section className="card results"><div className="row tools"><div className="tabs">{titles.map((t,i)=><button key={t} className={tab===i?'active':''} onClick={()=>select(i)}>{t} <b>{lists[i].length}</b></button>)}</div>
 <button className="bare" aria-label="Copy results" disabled={!lists[tab].length} onClick={()=>copy(text())}>Copy</button></div>
 {tab!==0&&<div className="row strip">Total volume · {totalVolume(lists[tab])} m³</div>}
 {!lists[tab].length?<p className="blank">{['No invention required.','No purchases needed.','No surplus materials.'][tab]}</p>:
 tab===0?stages.map((stage,index)=><Stage key={stage.name} {...{stage,index,db,Item,duration}}/>):
 <div className="scroll"><table className="inv-table"><thead><tr><SortHeaders columns={columns} {...sortProps(tab===1?'shopping':'surplus')}/></tr></thead>
 <tbody>{lists[tab].map(r=><tr key={r.id}>{values(r).map((val,k)=><td key={k}>{k===0?<Item id={r.id} db={items}/>:val}</td>)}</tr>)}</tbody></table></div>}
 </section></>
}
