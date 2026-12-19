'use client'
import {useState,useEffect,useMemo,useRef,useSyncExternalStore} from 'react'
import {Plus,Layers,SlidersHorizontal,ChevronDown,ChevronRight,RotateCcw,Boxes,Package,Trash2,Copy,Check,X,Search,Download,ShoppingCart,Clock3,ListChecks,Coins,TriangleAlert,Warehouse,Box} from 'lucide-react'
import {restoreStageDefaults,balancesHull,fixedCopy,productionTypes,sourcingTypes} from '../lib/stages.mjs'
import {Invention,OrderRows} from './invention'
import StageEditor from "./stage-editor"
import {batchSlots,scheduleBatches,plan,defaults,empty,example,parseList,parseOrders,orderText} from '../lib/plan.mjs'
import {MarketChoices,Activity,Taxes} from './industry'
import {adjusted,blueprint,decryptors} from '../lib/industry.mjs'
import {estimates,sortedShopping,purchasePrice,sortedResults,summaryISK as money} from '../lib/pricing.mjs'
import TreeView from './tree-view'
import Comparison,{useComparison} from './comparison'
import PriceLink from './price-link'
import {Overrides} from './item-lists'
import {upgradeHullSettings,currentSettings,validateSettings,readSettings,writeSettings,maxFileBytes} from '../lib/settings.mjs'
import icons from '../lib/icons.json'
import loadout from '../lib/loadout.json'
import {restoreQuotes,quoteLoader,fresh} from '../lib/market.mjs'
import snap from '../lib/quotes.json'
const fmt=x=>x?.toLocaleString('en-US',{maximumFractionDigits:2})??'—'
const isk=n=>n==null?'—':fmt(Math.round(n))
const duration=s=>{let m=Math.ceil(s/60);return s<60?Math.ceil(s)+'s':[Math.floor(m/1440)+'d',Math.floor(m%1440/60)+'h',m%60+'m'].filter(x=>x[0]!=='0').join(' ')||'0m'}
const markets={'1049588174021':'C-J6MT Keepstar','60003760':'Jita IV - 4'}
const names=['Job queue','Shopping list','Sales estimates','Surplus']
const local=new Set(icons)
function Item({id,db,sub,bpc}){
 const [err,set]=useState(false)
 return <span className="item">{err?<span className="fallback"><Box/></span>:<img alt="" onError={()=>set(true)} src={bpc?'https://images.evetech.net/types/'+id+'/bpc?size=64':local.has(id)?'/items/'+id+'.png':'https://images.evetech.net/types/'+id+'/icon?size=64'}/>}<span>{bpc||db[id].name}{sub&&<small>{sub}</small>}</span></span>
}
function Num({value,onChange,label,min=1,max=999999999,nullable=false,decimal=false,clamp=false,wholePrice=false,...props}){
 const [draft,write]=useState(null)
 function valid(s){return s!==''&&Number.isFinite(+s)&&+s>=min&&+s<=max&&(decimal||Number.isInteger(+s))}
 return <input {...props} type="text" inputMode={decimal?'decimal':'numeric'} aria-label={label} title={label} value={draft??(value==null?'':wholePrice?isk(value):decimal?String(value):fmt(value))}
 onFocus={e=>{write(String(value??''));e.target.select()}} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur()}}
 onChange={e=>{const s=e.target.value.replace(/[, ]/g,'');write(s);if(valid(s))onChange(+s);else if(nullable&&s==='')onChange(undefined)}}
 onBlur={()=>{
  if(clamp&&draft&&Number.isFinite(+draft)&&(+draft<min||+draft>max))onChange(Math.max(min,Math.min(max,+draft)))
  write(null)
 }} aria-invalid={draft!==null&&!(nullable&&!draft)&&!valid(draft)}/>
}
function Field({label,hint,...p}){return <label className="field">{label}<Num label={label} {...p}/>{hint&&<small>{hint}</small>}</label>}
function Modal({title,close,children}){
 const ref=useRef()
 useEffect(()=>{const e=ref.current;e.showModal();e.querySelector("textarea, .find input")?.focus();return ()=>e.close()},[])
 return <dialog ref={ref} aria-label={title} onCancel={e=>e.preventDefault()} closedby="none"><section><div className="row"><h2>{title}</h2><button aria-label="Close" className="icon" onClick={close}><X/></button></div>{children}</section></dialog>
}
function EntryBox({db,label,data,value,write,rows,remove,children,warning,mode}){
 const [expanded,setExpanded]=useState(false)
 const [formats,showFormats]=useState(false)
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
 const button=(id,key,name)=><button className="icon" aria-label={'Remove '+(name||db[id].name)+(rows?' line '+(key+1):'')+' from '+label} onClick={()=>remove(key)}><X/></button>
 return <>
 <textarea aria-label={label} spellCheck={false} value={value}
  placeholder={mode==='orders'?'Paste the BPCs you need…\nCerberus,2,Accelerant Decryptor,x10\nTengu,27,Optimized Augmentation,Intact,x5':mode==='stock'?'Paste owned BPCs, source runs and materials…\nCerberus,2,Accelerant Decryptor,x3\nCaracal Blueprint  20\nAccelerant Decryptor  10':rows?'Paste products or type one per line…\nIshtar,2,Accelerant,10\nTengu,10,None,Malfunctioning,2':'Paste items from EVE or a spreadsheet…\nTritanium\t100000\nPyerite\t25000'}
  onChange={e=>write(e.target.value)} onPaste={paste}/>
 {warning?.length>0&&<p role="alert" className="orders-alert">{warning.join(' ')}</p>}
 <div className="row foot">
 <div className="actions">{children}<span aria-live="polite">{count} {rows&&mode!=='stock'?(count===1?'order':'orders'):(count===1?'item':'items')}</span></div>
 <div className="actions">
 {(mode||rows)&&<details onToggle={e=>showFormats(e.currentTarget.open)}><summary>Formats</summary></details>}
 {count>0&&<button className="bare" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>{expanded?'Collapse':'Expand'} list</button>}</div></div>
 {formats&&<div className="entry-formats">
 {mode?<><small>Product, runs per copy, decryptor, relic (T3 only), jobs</small>{mode==='stock'&&<><small>For datacores, decryptors and relics, paste item and quantity.</small><small>For T1 blueprints, use blueprint name and available runs.</small></>}</>:rows&&<>
 <small>Automatic · product, total runs</small><small>Product, runs per job, jobs</small>
 <small>Tech I · product, runs, ME, TE, jobs</small><small>Tech II · product, runs, decryptor, jobs</small>
 <small>Tech III · product, runs, decryptor, relic, jobs</small></>}
 </div>}
 {count>0&&expanded&&<div className="recognized expanded">
 {rows?<OrderRows {...{db,rows,value,write,button,Item,Num,mode}}/>:<ul className="entrylist" aria-label={label+' items'}>{ids.map(id=><li key={id}>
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
function AddProduct({db,products,add,inventing=false}){
 const [id,pick]=useState(null)
 if(!id)return <SearchList db={db} emptyStart onPick={pick}/>
 return <ProductForm key={id} {...{id,db,products,add,inventing}} changeProduct={()=>pick(null)}/>
}
function ProductForm({id,db,products,add,inventing,changeProduct}){
 const v=db[id]
 const [fields,setFields]=useState({runs:'1',count:'1',me:String(v.tech>=2?0:10),te:String(v.tech>=2?0:20),decryptor:'None',relic:'Wrecked'})
 const bind=k=>({value:fields[k],onChange:e=>setFields({...fields,[k]:e.target.value})})
 const b=blueprint(v,fields)
 const manual=!b&&v.kind==='manufacturing'
 const o={runs:inventing?b.cap:Number(fields.runs),count:Number(fields.count)}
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
 {inventing?<label className="field">Runs per BPC<input readOnly value={b.cap}/></label>:number('runs','Runs per job',1,b?.cap)}{number('count','Jobs',1)}
 {manual&&<>{number('me','ME (%)',0,10)}{number('te','TE (%)',0,20)}</>}
 {b&&<label className="field">Decryptor<select {...bind('decryptor')}>{Object.keys(decryptors).map(k=><option key={k}>{k}</option>)}</select></label>}
 {b&&v.tech===3&&<label className="field">Relic<select {...bind('relic')}>{Object.keys(v.copies).map(k=><option key={k}>{k}</option>)}</select></label>}
 </div>
 {fixedCopy(id,db)&&!error&&<p>{o.count} {o.count===1?'copy':'copies'} · {o.runs} {o.runs===1?'run':'runs'} per copy</p>}
 {balancesHull(id,db)&&!error&&<p>{total} total runs · Automatically balanced across manufacturing slots</p>}
 {b&&<p>ME {b.me}% · TE {b.te}% · Maximum {b.cap} {b.cap===1?'run':'runs'} per copy</p>}
 {error?<p className="warn" role="alert">{error}</p>:<p className="order-preview" aria-live="polite"><code>{line}</code></p>}
 <div className="actions end"><button type="submit" className="primary" disabled={!!error}><Plus/>Add to list</button></div>
 </form>
}
const volumeText=value=>value.toLocaleString('en-US',{maximumFractionDigits:6})
const totalVolume=rows=>volumeText(rows.reduce((sum,j)=>sum+j.volume,0))
const key='foundry-v1'
const subscribe=()=>()=>{}
export default function Page(){
 const client=useSyncExternalStore(subscribe,()=>true,()=>false)
 if(!client)return null
 return new URLSearchParams(location.search).get('priceLink')==='1'?<PriceLink/>:<Planner/>
}
function Planner(){
 const [saleSort,setSaleSort]=useState([null,1])
 const [surplusSort,setSurplusSort]=useState([null,1])
 // Scenario prices belong to this calculation only, never to saved settings.
 const [salePrices,setSalePrices]=useState({})
 const [stageSort,setStageSort]=useState({})
 const [db,setDB]=useState(null),[p,setP]=useState(empty),[c,setC]=useState(loadout),[view,show]=useState(false),[tab,select]=useState(0),[stockTab,st]=useState('stock'),[modal,open]=useState(''),[text,edit]=useState(''),[notice,tell]=useState(''),[sortShopping,setShoppingSort]=useState(['name',1]),[folded,fold]=useState({}),[cache,update]=useState(()=>restoreQuotes(snap)),[tick,refresh]=useState(0),[busy,loading]=useState(false),[fail,failed]=useState(false),[saved,save]=useState({}),[fatal,stop]=useState(false)
 const [quotes]=useState(()=>quoteLoader(update))
 const manual=useRef(false),adjustedRequest=useRef(null)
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
 if(previous)delete previous.tune
 setP(untouched?{...previous,targets:{},orders:{},demo:false}:previous??empty());setC({...defaults,...upgradeHullSettings(state.stageLayoutVersion?state.c:restoreStageDefaults(state.c)),...(state.c.split===false&&state.c.slots?{manufacturing:state.c.slots,reaction:state.c.slots,split:undefined,slots:undefined}:{})});save(state.saved||{})
 const restored=restoreQuotes(snap,state.cache)
 quotes.remember(restored)
 update(restored)}}catch{}
 setDB(data)
 }).catch(()=>{if(!ctrl.signal.aborted)stop(true)})
 return ()=>ctrl.abort()
 },[])
 useEffect(()=>{if(db)try{localStorage.setItem(key,JSON.stringify({p,c,saved,cache,stageLayoutVersion:1}))}catch{queueMicrotask(()=>toast('Browser storage is full. Changes could not be saved.'))}},[db,p,c,saved,cache])
 const [inventionText,setInventionText]=useState('')
 const [invTick,adjustTick]=useState(0),invManual=useRef(false)
 const [ready,submitted]=useState(false),[esi,setEsi]=useState(adjusted)
 const result=useMemo(()=>{
  if(db&&ready)try{return plan(db,p,c,esi.prices)}catch(e){return {error:e.message}}
  return {}
 },[db,p,c,ready,esi])
 const ids=result.shopping?.map(j=>j.id).sort().join(',')||''
 const saleIds=result.jobs?[...new Set([...Object.keys(p.targets),...result.surplus.map(j=>j.id)])].sort().join(','):''
 useEffect(()=>{
  if(!invTick&&(!ready||!saleIds))return
  const force=manual.current||invManual.current
  invManual.current=false
  if(!force){
   if(fresh(esi.fetchedAt))return
   try{
    const saved=JSON.parse(localStorage.getItem('foundry-adjusted'))
    if(fresh(saved?.fetchedAt)&&saved.prices){setEsi(saved);return}
   }catch{}
  }
  if(adjustedRequest.current)return
  async function prices(){
   try{
    const resp=await fetch('https://esi.evetech.net/latest/markets/prices/?datasource=tranquility',{signal:AbortSignal.timeout(19000)})
    if(!resp.ok)return
    const data=await resp.json(),values={}
    for(const row of data)if(db[row.type_id]&&Number.isFinite(row.adjusted_price))values[row.type_id]=row.adjusted_price
    if(Object.keys(values).length>3000){
     const next={prices:values,stamp:resp.headers.get('last-modified')||new Date().toISOString(),live:true,fetchedAt:Date.now()}
     setEsi(next)
     try{localStorage.setItem('foundry-adjusted',JSON.stringify(next))}catch{}
    }
   }catch{}
  }
  adjustedRequest.current=prices().finally(()=>{adjustedRequest.current=null})
 },[ready,tick,db,saleIds,invTick])
 useEffect(()=>{
  const force=manual.current
  manual.current=false
  if(!saleIds)return
  const controller=new AbortController(),byStation={}
  for(const [station,items] of [[c.market,ids],[c.saleMarket,saleIds]]){
   if(!items)continue
   const set=byStation[station]??=new Set()
   items.split(',').forEach(id=>set.add(id))
  }
  let partial=false
  const fetchPrices=async([station,set])=>{
   if(!await quotes.load(station,[...set],controller.signal,force))partial=true
  }
  queueMicrotask(()=>{if(!controller.signal.aborted){loading(true);failed(false)}})
  Promise.all(Object.entries(byStation).map(fetchPrices)).then(()=>{if(!controller.signal.aborted){failed(partial);loading(false)}})
  return ()=>controller.abort()
 },[ids,saleIds,c.market,c.saleMarket,tick])
 const comparison=useComparison(db,quotes,view==='market')
 if(!db)return <center>{fatal?<button onClick={()=>location.reload()}>Retry loading blueprints</button>:'Loading industry data…'}</center>
 const r=result
 const anyClosed=r.stages?.some(s=>folded[s.number]!==false)
 const change=next=>{if(next.targets||'stock' in next||'reserve' in next)submitted(false);setP(last=>({...last,...(next.targets?{demo:false}:{}),...next}))}
 // Planner calculations and browser persistence only observe the committed config.
 const config=next=>{
  if(next.saleMarket||next.saleSide)setSalePrices({})
  if(view===true){setDraft(last=>({...(last??c),...next}));report('')}
  else setC(last=>({...last,...next}))
 }
 const close=()=>{open('');setIncoming(null)}
 const popup=m=>{edit('');open(m)}
 const inventory=r[stockTab]||parseList(p[stockTab],db),jobs=r.jobs||[]
 function editProducts(productText){
  const {data:targets,orders}=parseOrders(productText,db)
  change({productText,targets,orders});select(0);fold({})
 }
 function removeProduct(line){
  editProducts(products.split(/\r?\n/).filter((_,n)=>n!==line).join('\n'))
 }
 function removeStock(id){
  change({[stockTab]:p[stockTab].split(/\r?\n/).filter(line=>!parseList(line,db).data[id]).join('\n')})
 }
 const price=id=>purchasePrice(cache[c.market]?.[id]?.[c.side]||null,c.side,c)
 const shopping=sortedShopping(r.shopping||[],db,price,sortShopping)
 const summary=estimates(p,db,{...c,salePrices},{shopping,fees:r.fees,surplus:r.surplus},cache)
 const sales=sortedResults(summary.outputs.map(j=>({...j,name:db[j.id].name})),saleSort)
 const extra=sortedResults(summary.surplusRows,surplusSort)
 const unpriced=summary.outputs.filter(x=>!x.unit).length
 const ratesMissing=jobs.some(j=>j.eff.index===0)
 const missing=shopping.filter(j=>!price(j.id)).length

 const savedSale=j=>cache[c.saleMarket]?.[j.id]?.[c.saleSide+'Saved']
 const savedInput=j=>cache[c.market]?.[j.id]?.[c.side+'Saved']
 const usingSaved=shopping.some(savedInput)||extra.some(savedSale)||summary.outputs.some(j=>salePrices[j.id]==null&&savedSale(j))
 const copyRows=[
 ()=>[['Stage','Batch','Product','Activity','Required runs','Planned runs','Extra runs','Slots','Runs per slot','Output units','Duration seconds','Facility','ME','TE','Runs per BPC limit','Job ISK each','Job ISK total'],...(r.stages||[]).flatMap(s=>Array.from(scheduleBatches(s,stageSort[s.number]||[null,1]),b=>b.rows.map(j=>[s.display,b.number,j.name,j.kind,j.need,j.total,j.total-j.need,j.slots,j.runs,j.made,Math.ceil(j.duration),j.eff.facility,j.eff.me,j.eff.te,j.eff.bpc?.cap,j.fee.per,j.cost])).flat())],
 ()=>shopping.map(j=>[db[j.id].name,j.qty]),
 ()=>[Object.values(saleHeaders),...sales.map(j=>[db[j.id].name,j.qty,+j.volume.toFixed(6),j.unit??'',j.total??''])],
 ()=>[Object.values(surplusHeaders),...extra.map(j=>[j.name,j.spare,+j.volume.toFixed(6),j.unit??'',j.price??''])]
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
  try{localStorage.setItem(key,JSON.stringify({p,c:values,saved,cache,stageLayoutVersion:1}))}
  catch{
   const message='Browser storage is full or unavailable. Settings were not applied. Download the draft to keep a copy.'
   report(message);toast(message);return
  }
  if(JSON.stringify(c.stages)!==JSON.stringify(values.stages)){setStageSort({});fold({})}
  setSalePrices({});setC(values)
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
 const errors=recognized.bad.slice(0,4),stockErrors=[]
 for(const kind of ['stock','reserve']){
  const parsedStock=kind===stockTab?inventory:parseList(p[kind],db)
  if(parsedStock.bad.length)stockErrors.push((kind==='stock'?'On hand':'Reserve')+' · Check '+parsedStock.bad.slice(0,3).join(', '))
 }
 const tree=view==='tree',compare=view==='market',invention=view==='invention'

 return <>
 <header id="top"><div className="wrap bar"><div className="logo">Foundry</div><nav><button className={!view?'active':''} onClick={()=>switchPage(false)}><Layers/>Production planner</button><button className={invention?'active':''} onClick={()=>switchPage('invention')}>Invention planner</button><button className={compare?'active':''} onClick={()=>switchPage('market')}>Price comparison</button><button className={tree?'active':''} onClick={()=>switchPage('tree')}>Tree view</button><button className={view===true?'active':''} onClick={()=>switchPage(true)}><SlidersHorizontal/>Industry config</button></nav>
 </div></header>
 <div className="sky"/><main className="wrap">
 <div className="row heading"><h1>{invention?'Invention planner':compare?'Price comparison':tree?'Tree view':view?'Industry config':'Production planner'}</h1>{view===true&&<div className="actions"><label className="theme-choice"><input type="checkbox" checked={!!editing.blackTheme} onChange={e=>config({blackTheme:e.target.checked})}/> Black theme</label><button onClick={()=>popup('Reset config')}><RotateCcw/>Reset config</button>
 <button onClick={()=>dirty?popup('Download settings'):downloadSettings(c)}><Download/>Download settings</button>
 <button onClick={()=>fileInput.current.click()}>Upload settings</button>
 <input hidden type="file" ref={fileInput} aria-label="Settings JSON file" accept=".json,application/json" onChange={loadFile}/>
 {actions}</div>}</div>
 <div hidden={!invention}><Invention {...{db,c,config,quotes,cache,esi,EntryBox,AddProduct,Modal,Item,setInventionText,volumeText,totalVolume,copy,fmt,duration}} adjust={force=>{invManual.current=force;adjustTick(n=>n+1)}}/></div>
 <div hidden={!tree}><TreeView active={tree} {...{db,Item,SearchList}}/></div>
 {invention||tree?null:compare?<Comparison fees={c} {...{comparison,cache,shopping,inventionText,fmt,copy,Item,Modal,SearchList}}/>:view?<>
 <div className="configstatus" role="status">
 {issue&&<p role="alert" className="warn">{issue}</p>}
 {fileName&&<span>Loaded <b>{fileName}</b>. </span>}
 {dirty?<><strong className="warn">Unsaved changes.</strong> Submit to apply and save in this browser.</>:<>{fileName?'This file matches your current settings. ':''}Edit settings, then select <b>Submit</b> to apply and save. Settings files contain configuration only.</>}
 </div>
 <Config c={editing} {...{config,db}}/></>:<>
 <div className="two">
 <section className="card entries"><div className="row cardtitle"><h2><Package/>Products</h2>
 <div className="actions"><button className="bare" disabled={!list.length&&!products} onClick={()=>{change({productText:'',targets:{},orders:{}});select(0);fold({})}}><Trash2/>Clear All</button><button className="primary" onClick={()=>popup('Add product')}><Plus/>Add product</button></div></div>
 <EntryBox db={db} label="Products" data={p.targets} rows={recognized.rows} value={products} write={editProducts} remove={removeProduct} warning={errors}><button className="primary" disabled={!list.length||errors.length>0||stockErrors.length>0} onClick={()=>{setSalePrices({});submitted(true);refresh(tick+1);select(0);fold({})}}>Calculate</button></EntryBox>
 </section>
 <section className="card entries"><div className="row cardtitle"><h2><Warehouse/>Inventory</h2><div className="actions"><button className="bare" disabled={!p[stockTab]} onClick={()=>change({[stockTab]:''})}><Trash2/>Clear All</button><div className="seg">{['stock','reserve'].map((k,i)=><button key={k} className={stockTab===k?'selected':''} onClick={()=>st(k)}>{i?'Reserve':'On hand'}</button>)}</div>
 </div></div>
 <EntryBox key={stockTab} db={db} label={stockTab==='stock'?'Inventory on hand':'Stock to reserve'} data={inventory.data} value={p[stockTab]} write={value=>change({[stockTab]:value})} remove={removeStock} warning={stockErrors}/></section>
 </div>
 <div className="calcbar"><MarketChoices {...{c,config}}/><button disabled={busy||!ready||!saleIds} onClick={()=>{setSalePrices({});manual.current=true;refresh(tick+1)}}>{busy&&saleIds?'Updating…':'Refresh prices'}</button>
 {ready&&list.length>0&&!r.error&&(ratesMissing||missing||unpriced||summary.missingSurplus||r.fees==null||fail||(!busy&&usingSaved))&&<span className="warn planner-warning">{ratesMissing&&'Some jobs use a 0% system index. '}{missing>0&&missing+' material prices missing. '}{unpriced>0&&unpriced+' sale prices missing. '}{summary.missingSurplus>0&&summary.missingSurplus+' surplus prices missing. '}{r.fees==null&&'Some jobs lack adjusted prices. '}{!busy&&(usingSaved?'Some estimates use saved market prices.':fail?'Market refresh incomplete.':'')}</span>}
 {!ready&&list.length>0&&<span>Ready for input · press Calculate when finished</span>}</div>
 {r.error?<div className="card alert"><TriangleAlert/>{r.error}</div>:ready&&list.length?<><section className="card stats production-stats">
 {[
  ['Total reaction time',duration(r.queues.reaction)],['Total manufacturing time',duration(r.queues.manufacturing)],
  ['Material cost',money(summary.purchases)],['Job cost',money(r.fees)],
  ['Total revenue',money(summary.gross)],['Sales tax',money(summary.tax)],
  ['Broker fee',money(summary.broker)],['Total profit',money(summary.net)]
 ].map(([label,val])=><div className="metric" key={label}><span><small>{label}</small><strong>{val}</strong></span></div>)}
 </section>
 <section className="card results">
 <div className="row tools"><div className="tabs">{[Layers,ShoppingCart,Coins,Boxes].map((Icon,i)=><button className={tab===i?'active':''} onClick={()=>select(i)} key={i}><Icon/>{names[i]} <b>{[jobs,shopping,summary.outputs,extra][i].length}</b></button>)}</div>
 <div className="actions"><button className="bare" onClick={()=>copy(copyRows[tab]().map(v=>v.join('\t')).join('\n'))}><Copy/>Copy</button></div></div>
 {tab===0?<>
 {r.stages.length>1&&<div className="stageindex"><span>Jump to</span>{r.stages.map(v=><button key={v.number} className="bare" onClick={()=>{fold({...folded,[v.number]:false});requestAnimationFrame(()=>document.getElementById('stage-'+v.number)?.scrollIntoView({block:'start'}))}}>{v.display}. {stageName(v)}</button>)}<button className="bare" onClick={()=>fold(Object.fromEntries(r.stages.map(s=>[s.number,!anyClosed])))}>{anyClosed?'Expand all':'Collapse all'}</button></div>}
 {r.stages.map(s=><div key={s.number} id={'stage-'+s.number}>
 <button className="stage row bare" aria-expanded={folded[s.number]===false} onClick={()=>fold({...folded,[s.number]:folded[s.number]===false})}><span>{folded[s.number]===false?<ChevronDown/>:<ChevronRight/>}<strong>Stage {s.display}</strong><i/> {stageName(s)} <span className="muted">({s.jobs.length})</span></span><span className="stage-summary"><span title="Job slots"><ListChecks aria-hidden="true"/>{batchSlots(s,fmt)}</span><i/><span title="Job cost"><Coins aria-hidden="true"/>{s.fee==null?'—':isk(s.fee)+' ISK'}</span><i/><span title="Duration"><Clock3 aria-hidden="true"/>{duration(s.seconds)}</span></span></button>
 {folded[s.number]===false&&<JobTable {...{s,db}} jobSort={stageSort[s.number]||[null,1]} sortJobs={sort=>setStageSort(prev=>({...prev,[s.number]:sort}))}/>}</div>)}

 </>:tab===1?<><div className="row strip">Total volume · {totalVolume(shopping)} m³</div>
 <div className="scroll"><table className="shopping"><thead><tr>
 <SortHeaders columns={{name:'Material',gross:'Required',qty:'To buy',volume:'Volume (m³)',unit:'Unit price (ISK)',estimated:'Total price (ISK)'}} sort={sortShopping} change={setShoppingSort}/>
 </tr></thead><tbody>{shopping.map(j=><tr key={j.id}><td><Item db={db} id={j.id} sub={j.keep?'Reserve '+fmt(j.keep):''}/></td><td>{fmt(j.gross)}</td><td className="accent">{fmt(j.qty)}</td><td>{volumeText(j.volume)}</td><td>{isk(j.unit)}</td><td>{fmt(j.estimated)}</td></tr>)}</tbody></table></div>
 {!shopping.length&&<p className="blank">Inventory covers all inputs.</p>}{r.used.length>0&&<details><summary>Stock used ({r.used.length})</summary>{r.used.map(j=><p key={j.id}>{db[j.id].name} · {fmt(j.taken)} of {fmt(j.available)}</p>)}</details>}</>:tab===2?<Sales {...{db,sales,saleSort,setSaleSort,salePrices,setSalePrices}}/>:<>
 <div className="row strip">Total volume · {totalVolume(extra)} m³</div>
 {extra.length?<div className="scroll"><table><thead><tr><SortHeaders columns={surplusHeaders} sort={surplusSort} change={setSurplusSort}/></tr></thead>
 <tbody>{extra.map(j=><tr key={j.key}><td><Item id={j.id} db={db}/></td><td className="accent">{fmt(j.spare)}</td><td>{volumeText(j.volume)}</td><td>{isk(j.unit)}</td><td>{fmt(j.price)}</td></tr>)}</tbody></table></div>:<div className="blank">No surplus. Scheduled output matches demand.</div>}</>}
 </section></>:null}
 </>}
 <footer><a href="#top">Back to top</a><span><b>Foundry 1.3.1</b> · Last updated <time dateTime="2026-12-19">19 Dec 2026</time> · Written by G, ideation by Scarbooof</span><a href="https://developers.eveonline.com/docs/services/static-data/" target="_blank" rel="noreferrer">EVE Online data © CCP Games</a></footer>
 </main>
 {modal&&<Modal title={modal} close={close}>
 {issue&&<p className="warn" role="alert">{issue}</p>}
 {modal==='Add product'?<AddProduct {...{db,products}} add={value=>{editProducts(value);close()}}/>:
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

 modal==='Copy text'?<textarea autoFocus onFocus={e=>e.target.select()} readOnly value={text}/>:modal==='Reset config'?<><p>Load defaults into the draft? This resets production stages, structures, slot counts, prices and sourcing. Submit to save these changes.</p><button className="primary" onClick={()=>{setDraft(loadout);setFileName('');report('');close()}}>Restore defaults</button></>:
 null}



 </Modal>}
 {notice&&<div className="toast" role="status">{notice}</div>}
 </>
}
const saleHeaders={name:'Product',qty:'Amount',volume:'Volume (m³)',unit:'Unit price (ISK)',total:'Total price (ISK)'}
const surplusHeaders={name:'Product',spare:'Surplus amount',volume:'Volume (m³)',unit:'Unit price (ISK)',price:'Total price (ISK)'}
function Sales({db,sales,saleSort,setSaleSort,salePrices,setSalePrices}){
 const rows=sales
 return <>
 <div className="row strip"><span>Total volume · {totalVolume(rows)} m³</span>
 {Object.values(salePrices).some(Boolean)&&<button onClick={()=>setSalePrices({})}>Clear sale overrides</button>}</div>
 <div className="scroll"><table><thead><tr><SortHeaders columns={saleHeaders} sort={saleSort} change={setSaleSort}/></tr></thead>
 <tbody>{rows.map(x=><tr key={x.id}><td><Item db={db} id={x.id}/></td><td>{fmt(x.qty)}</td><td>{volumeText(x.volume)}</td>
 <td><Num className={'num price '+(salePrices[x.id]?'pinned':'')} nullable decimal wholePrice min={.01} max={1e15} label={db[x.id].name+' sale price'} value={salePrices[x.id]} placeholder={isk(x.unit)} onChange={v=>setSalePrices(prev=>({...prev,[x.id]:v}))}/></td>
 <td>{fmt(x.total)}</td></tr>)}</tbody>
</table></div></>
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
 <td>{fmt(j.slots)}</td><td>{fmt(j.runs)}</td><td>{duration(j.duration)}</td><td>{isk(j.cost)}</td></tr>
}
function Capacity({c,config}){
 return <><div className="fields">{['manufacturing','reaction'].map(k=><Field key={k} label={k==='reaction'?'Reaction slots':'Manufacturing slots'} max={10000} value={c[k]} onChange={n=>config({[k]:n})}/>) }<Field label="Science slots" max={10000} value={c.scienceSlots} onChange={scienceSlots=>config({scienceSlots})}/><label className="field">Production scheduling priority
 <select value={c.priority??'batches'} onChange={e=>config({priority:e.target.value})}>
 <option value="batches">Prioritize batches</option><option value="time">Prioritize time</option>
 </select></label></div></>
}
function Config({c,config,db}){
 return <div className="configs">{['Manufacturing','Reaction','Invention'].map(activity=><Activity key={activity} {...{activity,c,config,Field,Modal}}/>)}<section className="card"><h2>Scheduling and Market</h2><Capacity {...{c,config}}/><Taxes {...{c,config,Field}}/></section>
 <section className="card sourcing"><h2 title="Item overrides take priority. Explicit targets are always built."><ShoppingCart/>Buy instead of build</h2>
 <div className="checks">{sourcingTypes.map(type=><label key={type}><input type="checkbox" checked={c.buyTypes.includes(type)} onChange={e=>config({buyTypes:e.target.checked?[...c.buyTypes,type]:c.buyTypes.filter(k=>k!==type)})}/>{productionTypes[type]}</label>)}</div></section>
 <Overrides {...{db,c,config,Item,SearchList}}/>
 <StageEditor stages={c.stages} config={config}/></div>
}
