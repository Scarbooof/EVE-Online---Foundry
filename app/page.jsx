'use client'
import {useState,useEffect,useMemo,useRef,useSyncExternalStore} from 'react'
import {Plus,Layers,SlidersHorizontal,ChevronDown,ChevronRight,RotateCcw,Boxes,Package,Trash2,Copy,Check,X,Search,Download,ShoppingCart,Clock3,ListChecks,Coins,RefreshCw,TriangleAlert,ChartNoAxesColumn,Warehouse,Box} from 'lucide-react'
import {balancesHull,productionTypes,sourcingTypes} from '../lib/stages.mjs'
import StageEditor from "./stage-editor"
import {batchSlots,scheduleBatches,plan,defaults,empty,example,parseList,parseOrders,orderText} from '../lib/plan.mjs'
import {MarketChoices,Facilities,Taxes} from './industry'
import {adjusted,blueprint,decryptors} from '../lib/industry.mjs'
import {estimates,sortedShopping,purchasePrice,sortedSurplus,summaryISK as money} from '../lib/pricing.mjs'
import Comparison from './comparison'
import PriceLink from './price-link'
import {Overrides} from './item-lists'
import {upgradeHullSettings,currentSettings,validateSettings,readSettings,writeSettings,maxFileBytes} from '../lib/settings.mjs'
import icons from '../lib/icons.json'
import loadout from '../lib/loadout.json'
import {restoreQuotes,refreshBatch} from '../lib/market.mjs'
import snap from '../lib/quotes.json'
const fmt=x=>x?.toLocaleString('en-US',{maximumFractionDigits:2})??'—'
const isk=n=>n>=1e12?fmt(n/1e12)+' T':n>=1e9?fmt(n/1e9)+' B':n>=1e6?fmt(n/1e6)+' M':fmt(n)
const duration=s=>{let m=Math.ceil(s/60);return s<60?Math.ceil(s)+'s':[Math.floor(m/1440)+'d',Math.floor(m%1440/60)+'h',m%60+'m'].filter(x=>x[0]!=='0').join(' ')||'0m'}
const markets={'1049588174021':'C-J6MT Keepstar','60003760':'Jita IV - 4'}
const names=['Job schedule','Shopping list','Surplus']
const local=new Set(icons)
function Item({id,db,sub}){
 const [err,set]=useState(false)
 return <span className="item">{err?<span className="fallback"><Box/></span>:<img alt="" onError={()=>set(true)} src={local.has(id)?'/items/'+id+'.png':'https://images.evetech.net/types/'+id+'/icon?size=64'}/>}<span>{db[id].name}{sub&&<small>{sub}</small>}</span></span>
}
function Num({value,onChange,label,min=1,max=999999999,nullable=false,decimal=false,...props}){
 const [draft,write]=useState(null)
 function valid(s){return s!==''&&Number.isFinite(+s)&&+s>=min&&+s<=max&&(decimal||Number.isInteger(+s))}
 return <input {...props} type="text" inputMode={decimal?'decimal':'numeric'} aria-label={label} title={label} value={draft??(value==null?'':decimal?String(value):fmt(value))}
 onFocus={e=>{write(String(value??''));e.target.select()}} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur()}}
 onChange={e=>{const s=e.target.value.replace(/[, ]/g,'');write(s);if(valid(s))onChange(+s);else if(nullable&&s==='')onChange(undefined)}}
 onBlur={()=>write(null)} aria-invalid={draft!==null&&!(nullable&&!draft)&&!valid(draft)}/>
}
function Field({label,hint,...p}){return <label className="field">{label}<Num label={label} {...p}/>{hint&&<small>{hint}</small>}</label>}
function Modal({title,close,children}){
 const ref=useRef()
 useEffect(()=>{const e=ref.current;e.showModal();e.querySelector("textarea, .find input")?.focus();return ()=>e.close()},[])
 return <dialog ref={ref} aria-label={title} onCancel={e=>e.preventDefault()} closedby="none"><section><div className="row"><h2>{title}</h2><button aria-label="Close" className="icon" onClick={close}><X/></button></div>{children}</section></dialog>
}
function EntryBox({db,label,data,value,write,rows,remove}){
 const [expanded,setExpanded]=useState(true)
 const box=useRef(null)
 const ids=Object.keys(data).sort((a,b)=>db[a].name.localeCompare(db[b].name))
 const count=rows?rows.length:ids.length
 function paste(e){
  const field=e.currentTarget,text=e.clipboardData.getData('text/plain')
  // A selection is an explicit edit. Ordinary pastes add a new batch.
  if(!text||!value||field.selectionStart!==field.selectionEnd)return
  e.preventDefault()
  write(value+(value.endsWith('\n')?'':'\n')+text)
  requestAnimationFrame(()=>{field.setSelectionRange(field.value.length,field.value.length);field.scrollTop=field.scrollHeight})
 }
 function toggle(){
  if(box.current)box.current.style.height=''
  setExpanded(!expanded)
 }
 const button=(id,key)=><button className="icon" aria-label={'Remove '+db[id].name+(rows?' line '+(key+1):'')+' from '+label} onClick={()=>remove(key)}><X/></button>
 return <>
 <textarea aria-label={label} spellCheck={false} value={value}
  placeholder={rows?'Paste products or type one per line…\nIshtar,2,Accelerant,10\nTengu,10,None,Malfunctioning,2':'Paste items from EVE or a spreadsheet…\nTritanium\t100000\nPyerite\t25000'}
  onChange={e=>write(e.target.value)} onPaste={paste}/>
 <div className="row foot">
 <span aria-live="polite">{count} {rows?(count===1?'order':'orders'):(count===1?'item':'items')}</span>
 <div className="actions">
 {rows&&<details><summary>Formats</summary><small>Use commas or tabs. Paste to append or select text to replace it.</small>
 <small>Automatic · product, total runs</small><small>Product, runs per job, jobs</small><small>T1 ships automatically balance runs × jobs across slots.</small>
 <small>Tech I · product, runs, ME, TE, jobs</small><small>Tech II · product, runs, decryptor, jobs</small>
 <small>Tech III · product, runs, decryptor, relic, jobs</small></details>}
 {count>0&&<button className="bare" aria-expanded={expanded} onClick={toggle}>{expanded?'Collapse':'Expand'} list</button>}</div></div>
 {count>0&&<div ref={box} className={'recognized'+(expanded?' expanded':'')}>
 {rows?<table aria-label="Recognized products"><thead><tr><th>Product</th><th title="Runs per job, or total runs for automatic orders">Runs</th><th>Decryptor</th><th>Relic</th><th>Jobs</th><th aria-label="Remove"/></tr></thead>
 <tbody>{rows.map(({line,id,runs,decryptor,relic,jobs})=><tr key={line+'-'+id}>
 <td><Item db={db} id={id}/></td><td>{fmt(runs)}</td><td>{decryptor}</td><td>{relic}</td><td>{jobs==='Auto'?jobs:fmt(jobs)}</td><td>{button(id,line)}</td>
 </tr>)}</tbody></table>:<ul className="entrylist" aria-label={label+' items'}>{ids.map(id=><li key={id}>
 <Item db={db} id={id}/><b>{fmt(data[id])}</b>{button(id,id)}
 </li>)}</ul>}</div>}
 </>
}
function SearchList({db,onPick,all=false,emptyStart=false}){
 const [s,type]=useState('')
 const matches=useMemo(()=>{let q=s.trim().toLowerCase()
 if(emptyStart&&!q)return []
 return Object.keys(db).filter(i=>(all||db[i].kind)&&(db[i].name.toLowerCase().includes(q)||i===q)).sort((a,b)=>Number(db[b].name.toLowerCase().startsWith(q))-Number(db[a].name.toLowerCase().startsWith(q))||db[a].name.localeCompare(db[b].name)).slice(0,60)},[db,s,all,emptyStart])
 return <><div className="find"><Search/><input autoFocus aria-label="Search by item name or type ID" placeholder="Search by item name or type ID" value={s} onChange={e=>type(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&matches.length)onPick(matches[0])}}/></div>
 {(!emptyStart||s.trim())&&<div className="matches">{matches.length?matches.map(id=><button key={id} className="bare row" onClick={()=>onPick(id)}><Item db={db} id={id}/><span>{db[id].kind||'Material'}</span></button>):<p>No matching {all?'items':'recipes'}. Try a product name.</p>}</div>}</>
}
function AddProduct({db,products,add}){
 const [id,pick]=useState(null)
 if(!id)return <SearchList db={db} emptyStart onPick={pick}/>
 return <ProductForm key={id} {...{id,db,products,add}} changeProduct={()=>pick(null)}/>
}
function ProductForm({id,db,products,add,changeProduct}){
 const v=db[id]
 const [fields,setFields]=useState({runs:'1',count:'1',me:String(v.tech>=2?0:10),te:String(v.tech>=2?0:20),decryptor:'None',relic:'Wrecked'})
 const bind=k=>({value:fields[k],onChange:e=>setFields({...fields,[k]:e.target.value})})
 const b=blueprint(v,fields)
 const manual=!b&&v.kind==='manufacturing'
 const o={runs:Number(fields.runs),count:Number(fields.count)}
 if(manual)Object.assign(o,{me:Number(fields.me),te:Number(fields.te)})
 if(b)o.decryptor=b.decryptor
 if(b&&v.tech===3)o.relic=b.relic
 const total=o.runs*o.count
 const line=orderText({targets:{[id]:total},orders:{[id]:o}},db)
 const next=products+(products&&!products.endsWith('\n')?'\n':'')+line
 const valid=(k,min,max)=>/^\d+$/.test(fields[k])&&Number(fields[k])>=min&&Number(fields[k])<=max
 let error=''
 if(!valid('runs',1,Number.MAX_SAFE_INTEGER)||!valid('count',1,Number.MAX_SAFE_INTEGER))error='Runs and jobs must be positive whole numbers.'
 else if(manual&&(!valid('me',0,10)||!valid('te',0,20)))error='Enter whole percentages from 0 to 10 for ME and 0 to 20 for TE.'
 else if(b&&o.runs>b.cap)error='This blueprint allows at most '+b.cap+' runs per job.'
 else if(!Number.isSafeInteger(total*v.out))error='Reduce the number of runs or jobs.'
 else error=parseOrders(next,db).bad.find(msg=>msg.startsWith('Line '+next.split('\n').length+' · '))||''
 const number=(key,label,min,max)=><label className="field">{label}<input type="number" min={min} max={max} step="1" inputMode="numeric" required {...bind(key)}/></label>
 return <form className="product-form" onSubmit={e=>{e.preventDefault();if(!error){add(next)}}}>
 <div className="row"><Item id={id} db={db}/><button type="button" className="bare" onClick={changeProduct}><Search/>Change product</button></div>
 <div className="fields">
 {number('runs','Runs per job',1,b?.cap)}{number('count','Jobs',1)}
 {manual&&<>{number('me','ME (%)',0,10)}{number('te','TE (%)',0,20)}</>}
 {b&&<label className="field">Decryptor<select {...bind('decryptor')}>{Object.keys(decryptors).map(k=><option key={k}>{k}</option>)}</select></label>}
 {b&&v.tech===3&&<label className="field">Relic<select {...bind('relic')}>{Object.keys(v.copies).map(k=><option key={k}>{k}</option>)}</select></label>}
 </div>
 {balancesHull(id,db)&&!error&&<p>{total} total runs · Automatically balanced across manufacturing slots</p>}
 {b&&<p>ME {b.me}% · TE {b.te}% · Maximum {b.cap} {b.cap===1?'run':'runs'} per copy</p>}
 {error?<p className="warn" role="alert">{error}</p>:<p className="order-preview" aria-live="polite"><code>{line}</code></p>}
 <div className="actions end"><button type="submit" className="primary" disabled={!!error}><Plus/>Add to list</button></div>
 </form>
}
function download(filename,rows){
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob(['\uFEFF'+rows.map(r=>r.map(x=>'"'+String(x??'').replaceAll('"','""')+'"').join(',')).join('\r\n')],{type:'text/csv'}))
 a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
const key='foundry-v1'
const subscribe=()=>()=>{}
export default function Page(){
 const client=useSyncExternalStore(subscribe,()=>true,()=>false)
 if(!client)return null
 return new URLSearchParams(location.search).get('priceLink')==='1'?<PriceLink/>:<Planner/>
}
function Planner(){
 const [surplusSort,setSurplusSort]=useState([null,1])
 const [stageSort,setStageSort]=useState({})
 const [db,setDB]=useState(null),[p,setP]=useState(empty),[c,setC]=useState(loadout),[view,show]=useState(false),[tab,select]=useState(0),[stockTab,st]=useState('stock'),[modal,open]=useState(''),[text,edit]=useState(''),[notice,tell]=useState(''),[sortShopping,setShoppingSort]=useState(['name',1]),[folded,fold]=useState({}),[cache,update]=useState(()=>restoreQuotes(snap)),[tick,refresh]=useState(0),[busy,loading]=useState(false),[fail,failed]=useState(false),[saved,save]=useState({}),[fatal,stop]=useState(false)
 const timer=useRef(),fileInput=useRef(),destination=useRef(false)
 const [draft,setDraft]=useState(null),[fileName,setFileName]=useState(''),[issue,report]=useState(''),[incoming,setIncoming]=useState(null)
 const editing=view===true?(draft??c):c
 useEffect(()=>{
  document.documentElement.classList.toggle('black',!!editing.blackTheme)
 },[editing.blackTheme])
 const dirty=!!draft&&JSON.stringify(currentSettings(draft))!==JSON.stringify(currentSettings(c))
 useEffect(()=>{
  if(!dirty)return
  const warn=e=>{e.preventDefault();e.returnValue=''}
  window.addEventListener('beforeunload',warn)
  return ()=>window.removeEventListener('beforeunload',warn)
 },[dirty])
 const products=useMemo(()=>db?orderText(p,db):'',[db,p])
 const recognized=useMemo(()=>db?parseOrders(products,db):null,[db,products])
 function toast(s){tell(s);clearTimeout(timer.current);timer.current=setTimeout(()=>tell(''),3500)}
 useEffect(()=>{
 const ctrl=new AbortController()
 fetch('/catalog.json?v=20261216',{signal:ctrl.signal}).then(r=>r.json()).then(data=>{
 if(ctrl.signal.aborted)return
 try{const state=JSON.parse(localStorage.getItem(key));if(state){const previous=state.p
 const untouched=previous?.demo&&JSON.stringify(previous.targets)===JSON.stringify(example().targets)&&!Object.keys(previous.tune||{}).length
 setP(untouched?{...previous,targets:{},orders:{},demo:false}:previous?{...previous,tune:{}}:empty());setC({...defaults,...upgradeHullSettings(state.c),...(state.c.split===false&&state.c.slots?{manufacturing:state.c.slots,reaction:state.c.slots,split:undefined,slots:undefined}:{})});save(state.saved||{});update(restoreQuotes(snap,state.cache))}}catch{}
 setDB(data)
 }).catch(()=>{if(!ctrl.signal.aborted)stop(true)})
 return ()=>ctrl.abort()
 },[])
 useEffect(()=>{if(db)try{localStorage.setItem(key,JSON.stringify({p,c,saved,cache}))}catch{queueMicrotask(()=>toast('Browser storage is full. Changes could not be saved.'))}},[db,p,c,saved,cache])
 const [ready,submitted]=useState(false),[esi,setEsi]=useState(adjusted)
 const result=useMemo(()=>{
  if(db&&ready)try{return plan(db,p,c,esi.prices)}catch(e){return {error:e.message}}
  return {}
 },[db,p,c,ready,esi])
 const ids=result.shopping?.map(j=>j.id).sort().join(',')||''
 const saleIds=result.jobs?[...new Set([...Object.keys(p.targets),...result.surplus.map(j=>j.id)])].sort().join(','):''
 useEffect(()=>{
  if(!ready||!saleIds)return
  const controller=new AbortController()
  async function prices(){
   try{
    const resp=await fetch('https://esi.evetech.net/latest/markets/prices/?datasource=tranquility',{signal:controller.signal})
    if(!resp.ok)return
    const data=await resp.json(), values={}
    for(const row of data)if(db[row.type_id]&&Number.isFinite(row.adjusted_price))values[row.type_id]=row.adjusted_price
    if(Object.keys(values).length>3000)setEsi({prices:values,stamp:resp.headers.get('last-modified')||new Date().toISOString(),live:true})
   }catch{}
  }
  prices()
  return ()=>controller.abort()
 },[ready,tick,db,saleIds])
 useEffect(()=>{
  if(view==='market'||!saleIds)return
  const controller=new AbortController(),byStation={}
  for(const [station,items] of [[c.market,ids],[c.saleMarket,saleIds]]){
   if(!items)continue
   const set=byStation[station]??=new Set()
   items.split(',').forEach(id=>set.add(id))
  }
  let partial=false
  const fetchPrices=async([station,set])=>{
   const all=Array.from(set)
   for(let i=0;i<all.length;i+=50){
    if(controller.signal.aborted)return
    const list=all.slice(i,i+50)
    if(!await refreshBatch(station,list,controller.signal,update))partial=true
   }
  }
  queueMicrotask(()=>{if(!controller.signal.aborted){loading(true);failed(false)}})
  Promise.all(Object.entries(byStation).map(fetchPrices)).then(()=>{if(!controller.signal.aborted){failed(partial);loading(false)}})
  return ()=>controller.abort()
 },[ids,saleIds,c.market,c.saleMarket,tick,view])
 if(!db)return <center>{fatal?<button onClick={()=>location.reload()}>Retry loading blueprints</button>:'Loading industry data…'}</center>
 const r=result
 const anyClosed=r.stages?.some(s=>folded[s.number]!==false)
 const change=next=>{if(next.targets||'stock' in next||'reserve' in next)submitted(false);setP(last=>({...last,...(next.targets?{demo:false}:{}),...next}))}
 // Planner calculations and browser persistence only observe the committed config.
 const config=next=>{
  if(view===true){setDraft(last=>({...(last??c),...next}));report('')}
  else setC(last=>({...last,...next}))
 }
 const close=()=>{open('');setIncoming(null)}
 const popup=m=>{edit('');open(m)}
 const inventory=r[stockTab]||parseList(p[stockTab],db),jobs=r.jobs||[]
 function editProducts(productText){
  const {data:targets,orders}=parseOrders(productText,db)
  change({productText,targets,orders,tune:{}});select(0);fold({})
 }
 function removeProduct(line){
  editProducts(products.split(/\r?\n/).filter((_,n)=>n!==line).join('\n'))
 }
 function removeStock(id){
  change({[stockTab]:p[stockTab].split(/\r?\n/).filter(line=>!parseList(line,db).data[id]).join('\n')})
 }
 const price=id=>purchasePrice(cache[c.market]?.[id]?.[c.side]||null,c.side,c)
 const shopping=sortedShopping(r.shopping||[],db,price,sortShopping)
 const summary=estimates(p,db,c,{shopping,fees:r.fees,surplus:r.surplus},cache)
 const extra=sortedSurplus(summary.surplusRows,surplusSort)
 const unpriced=summary.outputs.filter(x=>!x.unit).length
 const ratesMissing=jobs.some(j=>j.eff.index===0)
 const missing=shopping.filter(j=>!price(j.id)).length

 const savedSale=j=>cache[c.saleMarket]?.[j.id]?.[c.saleSide+'Saved']
 const savedInput=j=>cache[c.market]?.[j.id]?.[c.side+'Saved']
 const usingSaved=shopping.some(savedInput)||extra.some(savedSale)||summary.outputs.some(j=>c.salePrices[j.id]==null&&savedSale(j))
 const timestamps=shopping.map(j=>cache[c.market]?.[j.id]?.[c.side+'At']).filter(Boolean).sort()
 const rows=()=>[
 [['Stage','Batch','Product','Activity','Required runs','Planned runs','Extra runs','Slots','Runs per slot','Output units','Duration seconds','Facility','ME','TE','Runs per BPC limit','Job ISK each','Job ISK total'],...(r.stages||[]).flatMap(s=>Array.from(scheduleBatches(s,stageSort[s.number]||[null,1]),b=>b.rows.map(j=>[s.display,b.number,j.name,j.kind,j.need,j.total,j.total-j.need,j.slots,j.runs,j.made,Math.ceil(j.duration),j.eff.facility,j.eff.me,j.eff.te,j.eff.bpc?.cap,j.fee.per,j.cost])).flat())],
 [['Material','Required','Total volume (m³)','Reserved','To buy','Unit ISK','Estimated ISK'],...shopping.map(j=>[db[j.id].name,j.gross,+j.volume.toFixed(6),j.keep,j.qty,price(j.id)??'',price(j.id)?(j.qty*price(j.id)).toFixed(2):''])],
 [['Product','Required units','Produced units','Surplus units','Price (ISK)'],...extra.map(j=>[j.name,j.qty,j.made,j.spare,j.price??''])]
 ]
 async function copy(value){try{await navigator.clipboard.writeText(value);toast('Copied to clipboard')}catch{edit(value);open('Copy text')}}
 function clearDraft(){
  setDraft(null);setFileName('');report('');setIncoming(null)
 }
 function go(v){
  clearDraft();close();show(v);window.scrollTo(0,0)
 }
 function switchPage(v){
  if(view===true&&v===true){window.scrollTo(0,0);return}
  if(dirty){destination.current=v;popup('Unsaved settings');return}
  go(v)
 }
 function submitSettings(next=editing){
  let values
  try{values=validateSettings(next,db)}
  catch(e){report(e.message);toast(e.message);return}
  try{localStorage.setItem(key,JSON.stringify({p,c:values,saved,cache}))}
  catch{
   const message='Browser storage is full or unavailable. Settings were not applied. Download the draft to keep a copy.'
   report(message);toast(message);return
  }
  if(JSON.stringify(c.stages)!==JSON.stringify(values.stages)){setStageSort({});fold({})}
  setC(values)
  if(modal==='Unsaved settings')go(destination.current)
  else {clearDraft();if(modal)close()}
  toast('Settings applied and saved')
 }
 function downloadSettings(values,isDraft=false){
  try{
   const blob=new Blob([writeSettings(values,db)],{type:'application/json'})
   const a=document.createElement('a')
   a.href=URL.createObjectURL(blob)
   a.download='foundry-settings'+(isDraft?'-draft':'')+'-'+new Date().toISOString().slice(0,10)+'.json'
   a.click();if(modal==='Download settings')close()
   setTimeout(()=>URL.revokeObjectURL(a.href),1000)
  }catch(e){report(e.message);toast(e.message)}
 }
 async function loadFile(e){
  const input=e.target,file=input.files?.[0]
  input.value=''
  if(!file)return
  report('')
  try{
   if(file.size>maxFileBytes)throw Error('Choose a Foundry settings file under 2 MB.')
   const values=readSettings(await file.text(),db)
   if(!input.isConnected)return
   setIncoming({values,name:file.name});popup('Review settings')
  }catch(err){if(input.isConnected)report(err.message)}
 }
 const actions=<><button onClick={()=>{clearDraft();toast('Draft discarded')}} disabled={!dirty}>Discard changes</button>
 <button className="primary" disabled={!dirty} onClick={()=>submitSettings()}><Check/>Submit</button></>


 const list=Object.keys(p.targets)
 const errors=recognized.bad.slice(0,4)
 for(const kind of ['stock','reserve']){
  const parsedStock=kind===stockTab?inventory:parseList(p[kind],db)
  if(parsedStock.bad.length)errors.push((kind==='stock'?'On hand':'Reserve')+' · Check '+parsedStock.bad.slice(0,3).join(', '))
 }
 const compare=view==='market'

 return <>
 <header id="top"><div className="wrap bar"><div className="logo">Foundry</div><nav><button className={!view?'active':''} onClick={()=>switchPage(false)}><Layers/>Production planner</button><button className={compare?'active':''} onClick={()=>switchPage('market')}>Price comparison</button><button className={view===true?'active':''} onClick={()=>switchPage(true)}><SlidersHorizontal/>Industry config</button></nav>
 </div></header>
 <div className="sky"/><main className="wrap">
 <div className="row heading"><h1>{compare?'Price comparison':view?'Industry config':'Production planner'}</h1>{view===true&&<div className="actions"><label className="theme-choice"><input type="checkbox" checked={!!editing.blackTheme} onChange={e=>config({blackTheme:e.target.checked})}/> Black theme</label><button onClick={()=>popup('Reset config')}><RotateCcw/>Reset config</button>
 <button onClick={()=>dirty?popup('Download settings'):downloadSettings(c)}><Download/>Download settings</button>
 <button onClick={()=>fileInput.current.click()}>Upload settings</button>
 <input hidden type="file" ref={fileInput} aria-label="Settings JSON file" accept=".json,application/json" onChange={loadFile}/>
 {actions}</div>}</div>
 {compare?<Comparison fees={c} {...{db,cache,update,shopping,fmt,copy,Item,Modal,SearchList}}/>:view?<>
 <div className="configstatus" role="status">
 {issue&&<p role="alert" className="warn">{issue}</p>}
 {fileName&&<span>Loaded <b>{fileName}</b>. </span>}
 {dirty?<><strong className="warn">Unsaved changes.</strong> Submit to apply and save in this browser.</>:<>{fileName?'This file matches your current settings. ':''}Edit settings, then select <b>Submit</b> to apply and save. Settings files contain configuration only.</>}
 </div>
 <Config c={editing} {...{config,db}}/></>:<>
 <div className="two">
 <section className="card entries"><div className="row cardtitle"><h2><Package/>Products</h2>
 <div className="actions"><button className="bare" disabled={!list.length&&!products} onClick={()=>popup('Clear all products?')}><Trash2/>Clear All</button><button className="primary" onClick={()=>popup('Add product')}><Plus/>Add product</button></div></div>
 <EntryBox db={db} label="Products" data={p.targets} rows={recognized.rows} value={products} write={editProducts} remove={removeProduct}/>
 </section>
 <section className="card entries"><div className="row cardtitle"><h2><Warehouse/>Inventory</h2><div className="actions"><button className="bare" disabled={!p[stockTab]} onClick={()=>change({[stockTab]:''})}><Trash2/>Clear</button><div className="seg">{['stock','reserve'].map((k,i)=><button key={k} className={stockTab===k?'selected':''} onClick={()=>st(k)}>{i?'Reserve':'On hand'}</button>)}</div>
 </div></div>
 <EntryBox key={stockTab} db={db} label={stockTab==='stock'?'Inventory on hand':'Stock to reserve'} data={inventory.data} value={p[stockTab]} write={value=>change({[stockTab]:value})} remove={removeStock}/></section>
 </div>
 <div className="calcbar"><MarketChoices {...{c,config}}/><button className="primary" disabled={!list.length||errors.length>0} onClick={()=>{submitted(true);refresh(tick+1);select(0);fold({})}}>Calculate</button>
 {!ready&&list.length>0&&<span>Ready for input · press Calculate when finished</span>}</div>
 {errors.length>0&&<p role="alert" className="orders-alert">{errors.join(' ')}</p>}
 {r.error?<div className="card alert"><TriangleAlert/>{r.error}</div>:ready&&list.length?<><section className="card stats">
 {[[Clock3,'Total reaction time',duration(r.queues.reaction)],[Clock3,'Total manufacturing time',duration(r.queues.manufacturing)],[Coins,'Material + job cost',money(summary.expenses)],[ChartNoAxesColumn,'Profit',money(summary.net)]].map(([Icon,label,val])=><div className="metric" key={label}><Icon/><span><small>{label}</small><strong>{val}</strong></span></div>)}
 </section>
 <section className="funds">
 <div className="row">{[['Material purchases',summary.materials],['Job costs',r.fees],['Sales tax',summary.tax],['Sale broker fee',summary.saleBroker],['Total revenue',summary.sales],['Total price of surplus',summary.surplus]].map(([title,value])=><span key={title}>{title} <b>{money(value)}</b></span>)}
 <div className="actions"><button onClick={()=>popup('Sales estimates')}>Sales estimates</button>
 <button disabled={busy} onClick={()=>refresh(tick+1)}>{busy?'Updating…':'Refresh prices'}</button></div></div>
 {(ratesMissing||missing||unpriced||summary.missingSurplus||r.fees==null||fail||(!busy&&usingSaved))?<p className="warn">{ratesMissing&&'Some jobs use a 0% system index. '}{missing>0&&missing+' material prices missing. '}{unpriced>0&&unpriced+' sale prices missing. '}{summary.missingSurplus>0&&summary.missingSurplus+' surplus prices missing. '}{r.fees==null&&'Some jobs lack adjusted prices. '}{!busy&&(usingSaved?'Some estimates use saved market prices.':fail?'Market refresh incomplete.':'')}</p>:null}
 </section>
 <section className="card results">
 <div className="row tools"><div className="tabs">{[Layers,ShoppingCart,Boxes].map((Icon,i)=><button className={tab===i?'active':''} onClick={()=>select(i)} key={i}><Icon/>{names[i]} <b>{[jobs,shopping,extra][i].length}</b></button>)}</div>
 <div className="actions"><button className="bare" onClick={()=>copy(tab===1?shopping.map(j=>db[j.id].name+'\t'+j.qty).join('\n'):rows()[tab].map(v=>v.join('\t')).join('\n'))}><Copy/>{tab===1?'Copy to EVE':'Copy'}</button>{tab!==0&&<button className="bare" onClick={()=>download(names[tab]+'.csv',rows()[tab])}><Download/>CSV</button>}</div></div>
 {tab===0?<>
 {r.stages.length>1&&<div className="stageindex"><span>Jump to</span>{r.stages.map(v=><button key={v.number} className="bare" onClick={()=>{fold({...folded,[v.number]:false});requestAnimationFrame(()=>document.getElementById('stage-'+v.number)?.scrollIntoView({block:'start'}))}}>{v.display}. {stageName(v)}</button>)}<button className="bare" onClick={()=>fold(Object.fromEntries(r.stages.map(s=>[s.number,!anyClosed])))}>{anyClosed?'Expand all':'Collapse all'}</button></div>}
 {r.stages.map(s=><div key={s.number} id={'stage-'+s.number}>
 <button className="stage row bare" aria-expanded={folded[s.number]===false} onClick={()=>fold({...folded,[s.number]:folded[s.number]===false})}><span>{folded[s.number]===false?<ChevronDown/>:<ChevronRight/>}<strong>Stage {s.display}</strong><i/> {stageName(s)} <span className="muted">({s.jobs.length})</span></span><span className="stage-summary"><span title="Job slots"><ListChecks aria-hidden="true"/>{batchSlots(s,fmt)}</span><i/><span title="Job cost"><Coins aria-hidden="true"/>{s.fee==null?'—':isk(s.fee)+' ISK'}</span><i/><span title="Duration"><Clock3 aria-hidden="true"/>{duration(s.seconds)}</span></span></button>
 {folded[s.number]===false&&<JobTable {...{s,db}} jobSort={stageSort[s.number]||[null,1]} sortJobs={sort=>setStageSort(prev=>({...prev,[s.number]:sort}))}/>}</div>)}

 </>:tab===1?<><div className="row strip"><div className="actions"><select aria-label="Order type" value={c.side} onChange={e=>config({side:e.target.value})}><option value="sell">Lowest sell</option><option value="buy">Highest buy</option></select>{<button className="bare" disabled={busy} onClick={()=>refresh(tick+1)}><RefreshCw className={busy?'spin':''}/>{busy?'Updating…':'Refresh'}</button>}</div><span>{fmt(shopping.reduce((x,j)=>x+j.volume,0))} m³</span></div>
 <div className="source">{markets[c.market]} {timestamps.length>0&&' · Oldest quote '+new Date(timestamps[0]).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'UTC'})+' UTC'}{fail&&' · Refresh failed. Showing available cached prices.'} {missing>0&&<span className="warn">{missing} unpriced · total unavailable</span>}</div>

 <div className="scroll"><table className="shopping"><thead><tr>
 <SortHeaders columns={{name:'Material',gross:'Required',volume:'Total volume (m³)',qty:'To buy',unit:'ISK / unit',estimated:'Estimated ISK'}} sort={sortShopping} change={setShoppingSort}/>
 </tr></thead><tbody>{shopping.map(j=><tr key={j.id}><td><Item db={db} id={j.id} sub={j.keep?'Reserve '+fmt(j.keep):''}/></td><td>{fmt(j.gross)}</td><td>{j.volume.toLocaleString('en-US',{maximumFractionDigits:6})}</td><td className="accent">{fmt(j.qty)}</td><td>{fmt(j.unit)}{savedInput(j)&&<small> Saved</small>}</td><td>{fmt(j.estimated)}</td></tr>)}</tbody></table></div>
 {!shopping.length&&<p className="blank">Inventory covers all inputs.</p>}{r.used.length>0&&<details><summary>Stock used ({r.used.length})</summary>{r.used.map(j=><p key={j.id}>{db[j.id].name} · {fmt(j.taken)} of {fmt(j.available)}</p>)}</details>}</>:extra.length?<div className="scroll"><table><thead><tr><SortHeaders columns={{name:'Product',qty:'Units required',made:'Units produced',spare:'Surplus units',price:'Price (ISK)'}} sort={surplusSort} change={setSurplusSort}/></tr></thead><tbody>{extra.map(j=><tr key={j.key}><td><Item id={j.id} db={db}/></td><td>{fmt(j.qty)}</td><td>{fmt(j.made)}</td><td className="accent">+{fmt(j.spare)}</td><td title={j.unit==null?'Quote unavailable':fmt(j.unit)+' ISK per unit'}>{fmt(j.price)}{savedSale(j)&&<small> Saved</small>}</td></tr>)}</tbody></table></div>:<div className="blank">No surplus. Scheduled output matches demand.</div>}
 </section></>:null}
 </>}
 <footer><a href="#top">Back to top</a><span><b>Foundry 1.0.4</b> · Last updated <time dateTime="2026-12-18">18 Dec 2026</time> · Written by G, ideation by Scarbooof</span><a href="https://developers.eveonline.com/docs/services/static-data/" target="_blank" rel="noreferrer">EVE Online data © CCP Games</a></footer>
 </main>
 {modal&&<Modal title={modal} close={close}>
 {issue&&<p className="warn" role="alert">{issue}</p>}
 {modal==='Add product'?<AddProduct {...{db,products}} add={value=>{editProducts(value);close()}}/>:
 modal==='Clear all products?'?<><p>Remove all products from this draft? Inventory, reserves and industry settings will stay intact.</p>
 <div className="actions end"><button className="primary" onClick={()=>{change({productText:'',targets:{},orders:{},tune:{}});select(0);fold({});close()}}>Clear All</button></div></>:
 modal==='Unsaved settings'?<><p>Apply these settings before leaving Industry config?</p><div className="actions end">
 <button onClick={()=>go(destination.current)}>Discard changes</button>
 <button className="primary" onClick={()=>submitSettings(editing)}>Submit changes</button></div></>:
 modal==='Download settings'?<><p>Choose which settings to export. Downloading a draft leaves the active configuration unchanged.</p>
 <div className="actions end"><button onClick={()=>downloadSettings(c)}>Download saved settings</button><button className="primary" onClick={()=>downloadSettings(editing,true)}>Download draft</button></div></>:
 modal==='Review settings'&&incoming?<><p>Load <b>{incoming.name}</b> as a draft? Review the values in Industry config and select <b>Submit</b> to apply them.</p>
 <p>{incoming.values.facilities.length} {incoming.values.facilities.length===1?'structure':'structures'} · {incoming.values.manufacturing} manufacturing slots · {incoming.values.reaction} reaction slots</p>
 <p>Materials · {markets[incoming.values.market]} {incoming.values.side}<br/>Products · {markets[incoming.values.saleMarket]} {incoming.values.saleSide}</p>
 {dirty&&<p className="warn">Loading replaces the current unsaved draft.</p>}
 <div className="actions end"><button className="primary" onClick={()=>{setDraft(incoming.values);setFileName(incoming.name);report('');close();window.scrollTo(0,0)}}>Load draft</button></div></>:
 modal==='Sales estimates'?<Sales {...{db,summary,c,config,copy,savedSale}}/>:
 modal==='Copy text'?<textarea autoFocus onFocus={e=>e.target.select()} readOnly value={text}/>:modal==='Reset config'?<><p>Load defaults into the draft? This resets production stages, structures, slot counts, prices and sourcing. Submit to save these changes.</p><button className="primary" onClick={()=>{setDraft(loadout);setFileName('');report('');close()}}>Restore defaults</button></>:
 null}



 </Modal>}
 {notice&&<div className="toast" role="status">{notice}</div>}
 </>
}
function Sales({db,summary,c,config,copy,savedSale}){
 const headers=['Product','Amount','Unit price (ISK)','Total price (ISK)','Volume (m³)']
 const rows=summary.outputs
 function copySales(){
  const lines=rows.map(x=>[db[x.id].name,x.qty,x.unit??'',x.total??'',+x.volume.toFixed(6)])
  copy([headers,...lines].map(line=>line.join('\t')).join('\n'))
 }
 return <>
 <div className="row"><span>{markets[c.saleMarket]} · {c.saleSide==='sell'?'lowest ask':'highest bid'}</span>
 <div className="actions">{Object.values(c.salePrices).some(Boolean)&&<button onClick={()=>config({salePrices:{}})}>Clear sale overrides</button>}
 <button onClick={copySales}>Copy</button></div></div>
 <div className="scroll"><table><thead><tr>{headers.map(h=><th key={h}>{h}</th>)}</tr></thead>
 <tbody>{rows.map(x=><tr key={x.id}><td><Item db={db} id={x.id}/></td><td>{fmt(x.qty)}</td>
 <td><Num className={'num price '+(c.salePrices[x.id]?'pinned':'')} nullable decimal min={.01} max={1e15} label={db[x.id].name+' sale price'} value={c.salePrices[x.id]} placeholder={fmt(x.unit)} onChange={v=>config({salePrices:{...c.salePrices,[x.id]:v}})}/>{c.salePrices[x.id]==null&&savedSale(x)&&<small>Saved</small>}</td>
 <td>{fmt(x.total)}</td><td>{x.volume.toLocaleString('en-US',{maximumFractionDigits:6})}</td></tr>)}</tbody>
 <tfoot><tr><th>Before fees</th><td/><td/><td>{fmt(summary.gross)}</td><td>{fmt(rows.reduce((n,x)=>n+x.volume,0))}</td></tr></tfoot></table></div></>
}
function stageName(s){return s.name}
function SortHeaders({columns,sort,change}){
 return Object.entries(columns).map(([key,label])=>{
  const active=sort[0]===key,asc=sort[1]===1
  return <th key={key} aria-sort={active?(asc?'ascending':'descending'):'none'}>
   <button className="bare" onClick={()=>change([key,active&&asc?-1:1])}>{label}{active&&(asc?' ▲':' ▼')}</button>
  </th>
 })
}
function JobTable({s,db,jobSort,sortJobs}){
 const [limit,showMore]=useState(50)
 const batches=[]
 for(const b of scheduleBatches(s,jobSort)){
  batches.push(b)
  if(batches.length===limit)break
 }
 const columns={name:'Product',need:'Required runs',total:'Planned runs',extra:'Extra runs',slots:'Slots',runs:'Runs / slot',duration:'Duration',cost:'Job cost (ISK)'}
 return <div className="scroll"><table className="jobs"><thead><tr>
 <SortHeaders columns={columns} sort={jobSort} change={sortJobs}/>
 </tr></thead>
 {batches.map(b=><tbody key={b.number}>
  {s.waves>1&&<tr className="batch"><th scope="rowgroup" colSpan={8}>Batch {b.number} · {s.kind==='mixed'?['manufacturing','reaction'].map(kind=>b.rows.reduce((n,j)=>n+(j.kind===kind?j.slots:0),0)+(kind==='reaction'?' R':' M')).join(' / '):fmt(b.slots)} {b.slots===1?'slot':'slots'} · {duration(b.seconds)}</th></tr>}
  {b.rows.map(j=><Job key={j.key} {...{j,db}} mixed={s.kind==='mixed'}/>)}
 </tbody>)}</table>
 {limit<s.waves&&<button onClick={()=>showMore(limit+50)}>Show next {Math.min(50,s.waves-limit)} batches</button>}
 </div>
}
function Job({j,db,mixed}){

 const blueprint=j.kind==='manufacturing'?((j.eff.bpc?j.eff.bpc.decryptor+' · ':'')+j.eff.me+' ME / '+j.eff.te+' TE'):''
 return <tr><td className="job"><Item db={db} id={j.id} sub={blueprint||(mixed?"Reaction":"")}/></td>
 <td>{fmt(j.need)}</td><td>{fmt(j.total)}</td>
 <td className={j.total>j.need?'accent':'muted'}>{j.total>j.need?'+'+fmt(j.total-j.need):'—'}</td>
 <td>{fmt(j.slots)}</td><td>{fmt(j.runs)}</td><td>{duration(j.duration)}</td><td>{fmt(j.cost)}</td></tr>
}
function Capacity({c,config}){
 return <><div className="fields">{['manufacturing','reaction'].map(k=><Field key={k} label={k==='reaction'?'Reaction slots':'Manufacturing slots'} max={10000} value={c[k]} onChange={n=>config({[k]:n})}/>)}</div><p>Each activity balances its own jobs. Set a capacity to 1 to run those jobs sequentially. Explicit orders and blueprint limits can require multiple batches.</p></>
}
function Config({c,config,db}){
 return <div className="configs"><Facilities {...{c,config,Field,Modal}}/><Taxes {...{c,config,Field}}/><section className="card"><h2>Slot allocation</h2><Capacity {...{c,config}}/></section>
 <section className="card sourcing"><h2 title="Item overrides take priority. Explicit targets are always built."><ShoppingCart/>Buy instead of build</h2>
 <div className="checks">{sourcingTypes.map(type=><label key={type}><input type="checkbox" checked={c.buyTypes.includes(type)} onChange={e=>config({buyTypes:e.target.checked?[...c.buyTypes,type]:c.buyTypes.filter(k=>k!==type)})}/>{productionTypes[type]}</label>)}</div></section>
 <Overrides {...{db,c,config,Item,SearchList}}/>
 <StageEditor stages={c.stages} config={config}/></div>
}
