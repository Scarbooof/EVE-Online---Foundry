'use client'
import {refreshComparison} from '../lib/market.mjs'
import {Fragment,useRef,useEffect,useState,useMemo} from 'react'
import {categories,catalog,parseBasket,comparisonRow,ratioBand} from '../lib/comparison.mjs'
import {CategoryEditor} from './item-lists'
import {categoryData,readCategory,writeCategory} from '../lib/item-lists.mjs'
import Trend from './trends'
import {CJ,JITA,quote,salePrice} from '../lib/pricing.mjs'
const dbKey='foundry-prices'
const dates=stamp=>stamp?stamp.slice(0,16).replace('T',' ')+' UTC':'No quote'
const choices=[...categories,'Shopping list']
// Keep the catalog and quote cycle mounted above navigation. Only page load
// and an explicit refresh start a comparison quote request.
export function useComparison(db,update){
 const [market,setMarket]=useState(null),[attempt,retry]=useState(0),[failed,fail]=useState(false)
 const [requested,request]=useState(null),[busy,load]=useState(false),[error,report]=useState('')
 useEffect(()=>{
  if(!db)return
  const ctl=new AbortController()
  fetch('/market-types.json?v=3851707',{signal:ctl.signal}).then(r=>{if(!r.ok)throw Error();return r.json()}).then(data=>{
   if(!ctl.signal.aborted)setMarket(catalog(data,db))
  }).catch(()=>{if(!ctl.signal.aborted)fail(true)})
  return ()=>ctl.abort()
 },[attempt,db])
 useEffect(()=>{
  if(!market)return
  const ctl=new AbortController()
  let extra=requested
  if(!extra){
   extra=[]
   try{
    const basket=JSON.parse(localStorage.getItem(dbKey)||'{}').basket||''
    extra.push(...parseBasket(basket,market).quantities.keys())
    for(const entry of JSON.parse(localStorage.getItem('foundry-price-categories')||'[]'))extra.push(...entry.ids)
   }catch{}
  }
  queueMicrotask(()=>{if(!ctl.signal.aborted){load(true);report('')}})
  refreshComparison(market,extra,ctl.signal,update).then(unavailable=>{
   if(!ctl.signal.aborted){load(false);report(unavailable.map(st=>st===CJ?'C-J6MT':'Jita 4-4').join(' and '))}
  })
  return ()=>ctl.abort()
 },[market,requested,update])
 return {market,failed,retry:()=>{fail(false);retry(n=>n+1)},busy,error,request}
}
export default function Comparison({comparison,...props}){
 const {market,failed,retry}=comparison
 if(!market)return failed?<button onClick={retry}>Retry loading market items</button>:<p>Loading market items…</p>
 return <Markets {...props} {...comparison}/>
}
function Markets({fees,market,cache,busy,error,request,shopping,fmt,copy,Item,Modal,SearchList}){
 const [mode,choose]=useState(0),[search,query]=useState(''),[group,filter]=useState(''),[sort,order]=useState(['',1]),[opened,open]=useState(()=>new Set())
 const [prefs,save]=useState(()=>{try{return JSON.parse(localStorage.getItem(dbKey))||{}}catch{return {}}})
 function set(v){const next={...prefs,...v};save(next);try{localStorage.setItem(dbKey,JSON.stringify(next))}catch{}}
 const [custom,setCustom]=useState(()=>{
  try{
   const entries=JSON.parse(localStorage.getItem('foundry-price-categories')||'[]')
   const used=new Set(choices.map(name=>name.toLowerCase()))
   return entries.map(({id,name,ids})=>{
    let label=name.trim(),i=1
    while(used.has(label.toLowerCase()))label=name.slice(0,65)+' (custom '+(i++)+')'
    used.add(label.toLowerCase())
    return {id,...categoryData(label,ids,market.items)}
   })
  }catch{return []}
 })
 const [editor,edit]=useState(null),[removing,confirmRemoval]=useState(false),[notice,notify]=useState('')
 const upload=useRef(null)
 const current=custom.find(entry=>entry.id===mode)
 function selectTab(id){
  choose(id);query('');filter('');order(['',1]);open(new Set());notify('')
 }
 function persist(entries){
  try{localStorage.setItem('foundry-price-categories',JSON.stringify(entries))}
  catch{throw Error('Browser storage is unavailable. Free some space and try again.')}
  setCustom(entries)
 }
 function saveCategory(data){
  const entry={...data,id:editor.id||crypto.randomUUID()}
  persist(editor.id?custom.map(v=>v.id===entry.id?entry:v):[...custom,entry])
  edit(null);selectTab(entry.id)
 }
 function removeCategory(){
  try{persist(custom.filter(v=>v.id!==mode));selectTab(0);confirmRemoval(false)}
  catch(e){notify(e.message)}
 }
 function downloadCategory(){
  const url=URL.createObjectURL(new Blob([writeCategory(current)],{type:'application/json'}))
  const a=document.createElement('a')
  a.href=url;a.download='Foundry-'+current.name.replace(/[^\p{L}\p{N} _-]/gu,'_')+'.json'
  a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
 }
 async function importCategory(e){
  const file=e.target.files?.[0];e.target.value=''
  if(!file)return
  notify('')
  try{
   if(file.size>2*1024*1024)throw Error('Choose a category file under 2 MB.')
   const next=readCategory(await file.text(),market.items)
   const original=next.name
   let n=2
   while(custom.some(v=>v.name.toLowerCase()===next.name.toLowerCase()))next.name=original.slice(0,70)+' ('+(n++)+')'
   edit({...next,uploaded:true})
  }catch(err){notify(err.message)}
 }
 const buying=mode===categories.length
 // Keep existing saved subcap quote preferences across tab reordering.
 const sideKey=current?.id??[0,'PI','Ice',1,'Invention',2,'Shopping'][mode]
 const text=prefs.basket||''
 const {quantities,bad}=useMemo(()=>parseBasket(text,market),[text,market])
 const {items,lists}=market
 const rateText=prefs.freight??'700'
 const rate=rateText===''?null:Number(rateText)
 const valid=Number.isFinite(rate)&&rate>=0
 const localSide=prefs['cjSide'+sideKey]||'sell',jitaSide=prefs['jitaSide'+sideKey]||'sell'
 const all=buying?[...quantities.keys()]:current?.ids??lists[mode]
 const category=i=>items[i].category
 const plannerText=shopping.map(j=>items[j.id]?.name+'\t'+j.qty).join('\n')
 const refreshAll=()=>request([...quantities.keys(),...custom.flatMap(entry=>entry.ids)])
 const modifier=prefs.modifier??(prefs.purpose==='quote'?'none':'broker')
 const complete=all.map(i=>comparisonRow(items[i],cache,rate,quantities.get(i),localSide,jitaSide,fees,modifier))
 const rows=complete.filter(r=>(!group||r.category===group||r.role===group)&&[r.name,r.category,r.id].join(' ').toLowerCase().includes(search.toLowerCase().trim()))
 const allOpen=rows.length>0&&rows.every(r=>opened.has(r.id))
 function toggle(id){
  open(prev=>{
   const next=new Set(prev)
   if(next.has(id))next.delete(id)
   else next.add(id)
   return next
  })
 }
 const [key,dir]=sort
 if(key)rows.sort((a,b)=>a[key]==null?Number(b[key]!=null):b[key]==null?-1:dir*(typeof a[key]==='string'?a[key].localeCompare(b[key]):a[key]-b[key]))
 const columns={name:'Item',...(buying?{qty:'Quantity'}:{category:'Category'}),volume:'m³ / unit',local:'C-J6MT',jita:'Jita 4-4',ratio:'C-J / Jita',delivered:'Jita import price',importRatio:'C-J / Jita Import',...(buying?{destination:'Buy in'}:{})}
 const ratioCell=value=><td className={ratioBand(value)}>{value==null?'—':(100*value).toFixed(2)+'%'}</td>
 const money=n=>n==null?'—':n.toLocaleString('en-US',{maximumFractionDigits:5})
 const unresolved=complete.filter(r=>r.destination==='Unresolved')
 function marketItem(r){
  return <><Item id={r.id} db={items}/>{buying&&r.tier&&<small className="moon-tier">{r.tier}</small>}</>
 }
 function proceeds(station,side){
  if(bad.length||!complete.length)return '—'
  let total=0
  for(const row of complete){
   const unit=quote(cache[station]?.[row.id],side)
   if(unit==null)return '—'
   total+=row.qty*unit
  }
  return fmt(salePrice(total,side,fees))+' ISK'
 }
 function basketList(station){
  const list=complete.filter(r=>r.destination===station),local=station==='C-J6MT'
  const amount=list.reduce((sum,r)=>sum+r.qty*(local?r.local:r.delivered),0)
  const lines=list.map(r=>r.name+'\t'+r.qty).join('\n')
  return <section className="card"><div className="row cardtitle"><h2>Buy in {station} ({list.length})</h2>
  <button className="bare" disabled={!list.length||busy} onClick={()=>copy(lines)}>Copy for EVE</button></div>
  <ul className="entrylist market-basket" aria-label={'Buy in '+station}>
  {list.map(r=><li key={r.id}><span className="market-item">{marketItem(r)}</span><b>{fmt(r.qty)}</b></li>)}
  {!list.length&&<li>No items assigned</li>}</ul>
  <div className="foot"><b>{fmt(amount)} ISK</b>{!local&&' · includes '+fmt(list.reduce((sum,r)=>sum+r.qty*r.freight,0))+' ISK freight'}</div></section>
 }
 const oldest=st=>dates(all.map(i=>cache[st]?.[i]?.[(st===CJ?localSide:jitaSide)+'At']).filter(Boolean).sort()[0])
 const picker=(k,title,value)=><label>{title} <select value={value} onChange={e=>set({[k+sideKey]:e.target.value})}><option value="sell">Sell · lowest ask</option><option value="buy">Buy · highest bid</option></select></label>
 return <section className="comparison">
 <div className="marketnav">
 {choices.map((v,i)=><button key={v} className={mode===i?'chosen':''} onClick={()=>selectTab(i)}>{v} ({i===categories.length?quantities.size:lists[i].length})</button>)}
 {custom.map(v=><button key={v.id} className={mode===v.id?'chosen':''} onClick={()=>selectTab(v.id)}>{v.name} ({v.ids.length})</button>)}
 </div>
 <div className="actions category-tools">
 <button onClick={()=>edit({name:'',ids:[]})}>+ New category</button>
 <button onClick={()=>upload.current.click()}>Upload category</button>
 <input hidden ref={upload} type="file" accept=".json,application/json" aria-label="Category file" onChange={importCategory}/>
 {current&&<><button onClick={()=>edit(current)}>Edit category</button><button onClick={downloadCategory}>Download category</button><button className="bare" onClick={()=>confirmRemoval(true)}>Delete category</button></>}
 </div>
 {notice&&<p className="warn" role="alert">{notice}</p>}
 {editor&&<Modal title={editor.id?'Edit category':editor.uploaded?'Review category':'New category'} close={()=>edit(null)}>
 <CategoryEditor {...{market,Item,SearchList}} initial={editor} others={custom.filter(v=>v.id!==editor.id).map(v=>v.name)} save={saveCategory}/>
 </Modal>}
 {removing&&<Modal title="Delete category" close={()=>confirmRemoval(false)}><p>Remove <b>{current.name}</b> from this browser?</p><div className="actions end"><button className="primary" onClick={removeCategory}>Delete</button></div></Modal>}
 <div className="marketform">
 <>{picker('cjSide','C-J6MT',localSide)}{picker('jitaSide','Jita 4-4',jitaSide)}</>
 <label>Modifier <select value={modifier} onChange={e=>set({modifier:e.target.value})}><option value="none">None</option><option value="broker">+ Broker fee</option></select></label>
 <label>Import rate (ISK/m³) <input className="rate" type="number" min="0" step="any" value={rateText} onChange={e=>set({freight:e.target.value})}/></label>
 <button onClick={refreshAll} disabled={busy}>{busy?'Updating…':'Refresh both markets'}</button>
 </div>
 {buying&&<section className="card basket-input"><div className="row cardtitle"><h2>Shopping list</h2><div className="actions">
 {shopping.length>0&&<button className="bare" onClick={()=>set({basket:[text.trimEnd(),plannerText].filter(Boolean).join('\n')})}>Append planner list</button>}
 <button className="bare" disabled={!text} onClick={()=>set({basket:''})}>Clear</button></div></div>
 <textarea aria-label="Shopping list" value={text} onChange={e=>set({basket:e.target.value})} placeholder={'Paste names or type IDs with quantities, one per line. Repeated items are added together.\nTritanium\t100000\nIshtar\t2'}/>
 {bad.length>0&&<p className="warn" role="alert">Excluded lines · {bad.join(' · ')}</p>}</section>}
 {!valid&&<p className="warn" role="alert">Enter a nonnegative import rate.</p>}
 {buying&&<><p>{modifier==='broker'&&'Bid purchases include the '+fees.brokerFee+'% broker fee. '}Buy orders may take time to fill. Jita wins only when cheaper after freight. Ties go to C-J. Filters affect the comparison table only. Check order depth before buying.</p>
 {complete.length>0&&<div className="row basket-sales"><b>Whole list · sale after fees</b><span>C-J6MT {proceeds(CJ,localSide)}</span><span>Jita {proceeds(JITA,jitaSide)}</span></div>}
 <div className="two purchases">{basketList('C-J6MT')}{basketList('Jita')}</div>
 {unresolved.length>0&&<p className="warn">Unassigned · {unresolved.map(r=>r.name+' × '+fmt(r.qty)+' ('+[!r.local&&'C-J quote',!r.jita&&'Jita quote',!r.volume&&'volume',!valid&&'rate'].filter(Boolean).join(', ')+' missing)').join(' · ')}</p>}</>}
 <div className="quoteinfo">C-J6MT · Goonmetrics {oldest(CJ)} · Jita 4-4 · Fuzzwork checked {oldest(JITA)} {error&&<b className="warn"> · {error} refresh incomplete. Saved quotes shown where available.</b>}</div>
 <div className="marketform filter"><input aria-label="Search market items" placeholder="Item name or type ID" value={search} onChange={e=>query(e.target.value)}/><select aria-label="Filter category" value={group} onChange={e=>filter(e.target.value)}><option value="">All categories</option>{Array.from(new Set([...(mode===5?['Combat','Hauling','Mining']:mode===0?['Moon goo']:[]),...all.map(category)])).map(v=><option key={v}>{v}</option>)}</select><span>{rows.length} items · {rows.filter(r=>!r.ratio).length} missing comparisons</span><button className="bare" disabled={!rows.length} onClick={()=>open(allOpen?new Set():new Set(rows.map(r=>r.id)))}>{allOpen?'Collapse all':'Expand all'}</button></div>
 <div className="scroll expanded"><table className={buying?'basket-prices':'category-prices'}>
 <colgroup>{Object.keys(columns).map(k=><col key={k} className={'price-'+k}/>)}</colgroup>
 <thead><tr>{Object.entries(columns).map(([k,title])=><th key={k}><button className="bare" onClick={()=>order([k,k===key?-dir:1])}>{title}{key===k?(dir===1?' ▲':' ▼'):''}</button></th>)}</tr></thead>
 <tbody>{rows.map(r=><Fragment key={r.id}><tr><td><button className="bare quote-toggle" aria-expanded={opened.has(r.id)} onClick={()=>toggle(r.id)}><span aria-hidden="true">{opened.has(r.id)?'−':'+'}</span>{marketItem(r)}</button></td><td>{buying?fmt(r.qty):r.category}</td><td>{money(r.volume)}</td><td>{money(r.local)}{cache[CJ]?.[r.id]?.[localSide+'Saved']&&<small> Saved</small>}</td><td>{money(r.jita)}{cache[JITA]?.[r.id]?.[jitaSide+'Saved']&&<small> Saved</small>}</td>{ratioCell(r.ratio)}<td>{money(r.delivered)}</td>{ratioCell(r.importRatio)}{buying&&<td>{r.destination}</td>}</tr>
 {opened.has(r.id)&&<tr><td colSpan={Object.keys(columns).length} className="detail"><div className="quote-detail">
 <div className="station-quotes">
 <div className="quote-labels"><b>Type {r.id}</b><span>Bid</span><span>Ask</span><span>Weekly volume</span></div>
 {[CJ,JITA].map(st=>{const q=cache[st]?.[r.id];return <div key={st}>
 <span><b>{st===CJ?'C-J6MT':'Jita 4-4'}</b><small>{dates(q?.updated)}</small></span>
 <span>{fmt(q?.buy||null)}{q?.buySaved&&<small> Saved</small>}</span><span>{fmt(q?.sell||null)}{q?.sellSaved&&<small> Saved</small>}</span><span>{fmt(q?.weekly)}</span></div>})}
 </div>
 <Trend id={r.id} name={r.name}/>
 </div></td></tr>}</Fragment>)}</tbody></table></div>
 {!rows.length&&<p>No matching items. Check the filters or paste a shopping list.</p>}
 </section>
}
