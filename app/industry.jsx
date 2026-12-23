'use client'
import {ArrowUp,ArrowDown,Trash2} from 'lucide-react'
import {useState} from 'react'
import {skills as science,items,parseBpos} from '../lib/invention.mjs'
import {labs,labError,rxGroups,skillNames,rates,hulls,security,families,resolve,legalRigs,canUse,fitError} from '../lib/industry.mjs'
const labels={Composite:'Composite reactions',Hybrid:'Hybrid reactions',Biochemical:'Biochemical reactions',Supercapital:'Supercapital ships','Other manufacturing':'Other manufacturing (hull only)',Structure:'Structures and fuel blocks',Equipment:'Modules and equipment','Advanced Component':'T2 and T3 components','Basic Capital Component':'T1 cap components'}
const where=f=>f.name||f.hull
function FacilityPicker({c,group,value,change}){
 const label=labels[group]||group
 return <select aria-label={label+' facility'} value={value==='manual'?'auto':value||''} onChange={e=>change(e.target.value)}>
 <option value="auto">Auto</option>
 {c.facilities.filter(f=>canUse(f,group)).map(f=><option key={f.id} value={f.id}>{where(f)} ({f.hull})</option>)}</select>
}
function StructureEditor({initial,apply,Field,rx,inv}){
 const validate=inv?labError:fitError
 const [c,setDraft]=useState(initial)
 const config=patch=>setDraft(prev=>({...prev,...patch}))
 const [problem,warn]=useState('')
 function add(hull){
  const f={id:crypto.randomUUID(),name:'',hull,security:2,rigs:['','','']}
  config({facilities:[...c.facilities,f]})
 }
 function update(id,patch){
  const list=c.facilities.map(f=>f.id===id?{...f,...patch}:f)
  const err=validate(list.find(f=>f.id===id))
  warn(err)
  if(!err)config({facilities:list,assign:Object.fromEntries(Object.entries(c.assign).filter(([k,v])=>v!==id||canUse(list.find(f=>f.id===id),k)))})
 }
 function move(i,delta){
  const facilities=c.facilities.slice()
  const [entry]=facilities.splice(i,1)
  facilities.splice(i+delta,0,entry)
  config({facilities})
 }
 function remove(id){
  warn('')
  config({facilities:c.facilities.filter(f=>f.id!==id),assign:Object.fromEntries(Object.entries(c.assign).filter(([,v])=>v!==id))})
 }
 return <>
 <div className="actions"><button onClick={()=>add(rx?'Tatara':'Sotiyo')}>{rx?'Add refinery':inv?'Add research structure':'Add manufacturing structure'}</button></div>
 {c.facilities.map((f,i)=>{
  const h=hulls[f.hull],options=inv?Object.entries(labs).filter(([,r])=>r.size===h.size).sort((a,b)=>a[1].name.localeCompare(b[1].name)):legalRigs(f),set=patch=>update(f.id,patch)
  return <fieldset key={f.id}><legend>{i+1}. {where(f)} <button className="reorder" aria-label={'Move '+where(f)+' up'} disabled={!i} onClick={()=>move(i,-1)}><ArrowUp/></button> <button className="reorder" aria-label={'Move '+where(f)+' down'} disabled={i===c.facilities.length-1} onClick={()=>move(i,1)}><ArrowDown/></button> <button className="reorder delete-structure" aria-label={'Delete '+where(f)} title={'Delete '+where(f)} onClick={()=>remove(f.id)}><Trash2/></button></legend>
  <div className="structure-grid">
   <label className="field">Structure name<input value={f.name} placeholder={f.hull} maxLength={250} onChange={e=>set({name:e.target.value})}/></label>
   <label className="field">Hull<select value={f.hull} onChange={e=>{const hull=e.target.value;set({hull,rigs:hulls[hull].size===h.size?f.rigs:['','','']})}}>{Object.keys(hulls).filter(k=>hulls[k].refinery===h.refinery).map(k=><option key={k}>{k}</option>)}</select></label>
   <label className="field">Security<select value={f.security} onChange={e=>set({security:+e.target.value})}>{security.map((v,k)=>!k&&h.refinery?null:<option key={k} value={k}>{v}</option>)}</select></label>
   {inv?<button disabled={!i} onClick={()=>move(i,-i)}>{i?"Use this lab":"Active lab"}</button>:<><Field label="Industry tax %" value={f.tax} min={0} max={100} nullable decimal placeholder={'Inherit '+(rx?c.reactionTax:c.mTax)} onChange={tax=>set({tax})}/>
   <Field label={(rx?'Reaction':'Manufacturing')+' index %'} value={f.index} min={0} max={100} nullable decimal placeholder={'Inherit '+(h.refinery?c.rIndex:c.mIndex)} onChange={index=>set({index})}/></>}
  </div>
  <div className="fitgrid">{f.rigs.map((rid,k)=><label key={k} className="field">{['','','M','L','XL'][h.size]}-Set rig {k+1}<select value={rid} onChange={e=>set({rigs:f.rigs.map((v,j)=>j===k?e.target.value:v)})}><option value="">Empty</option>{options.map(([id,r])=>{
   const trial={...f,rigs:f.rigs.map((v,j)=>j===k?id:v)}
   return <option key={id} disabled={!!validate(trial)} value={id}>{r.name} ({r.cal})</option>
  })}</select></label>)}</div>
  </fieldset>
 })}
 {problem&&<p className="warn">{problem}</p>}
 <div className="actions end structure-actions"><button className="primary" onClick={()=>apply({facilities:c.facilities,assign:c.assign})}>Apply changes</button></div>
 </>
}
function CharacterSkills({c,activity,apply}){
 const rx=activity==='Reaction',inv=activity==='Invention'
 const [implant,choose]=useState(inv?c.copyImplant:c.manufacturingImplant)
 const names=inv?{...science,3402:"Science",3388:skillNames[3388]}:skillNames
 const ids=Object.keys(names).filter(i=>rx?i==='45746':i!=='45746').sort((a,b)=>names[a].localeCompare(names[b]))
 const [levels,set]=useState(()=>Object.fromEntries(ids.map(id=>[id,inv?(id==='3402'?c.scienceLevel:id==='3388'?c.invention.industry:c.invention.skills[id]??4):rx?c.reactionLevel:c.manufacturingLevels[id]??0])))
 const group=id=>inv?(['3388','3402'].includes(id)?'Research time':names[id].includes('Encryption')?'Encryption methods':'Science and subsystem skills'):rx?'Reaction time':['3380','3388'].includes(id)?'Manufacturing time':'Blueprint-specific skills'
 const groups=inv?['Research time','Encryption methods','Science and subsystem skills']:rx?['Reaction time']:['Manufacturing time','Blueprint-specific skills']
 function save(){
  if(inv){
   const {3388:industry,3402:scienceLevel,...skills}=levels
   apply({scienceLevel,copyImplant:implant,invention:{...c.invention,industry,skills}})
  }else apply(rx?{reactionLevel:levels[45746]}:{manufacturingLevels:levels,manufacturingImplant:implant})
 }
 return <>
 {inv&&<label className="field">Copying implant · slot 8<select value={implant} onChange={e=>choose(+e.target.value)}>
 <option value={0}>None</option>{[1,3,5].map(n=><option key={n} value={n}>Zainou &apos;Beancounter&apos; Science SC-80{n} · −{n}% copy time</option>)}</select></label>}
 {!rx&&!inv&&<label className="field">Manufacturing implant · slot 8<select value={implant} onChange={e=>choose(+e.target.value)}>
 <option value={0}>None</option>{[1,2,4].map(n=><option key={n} value={n}>Zainou &apos;Beancounter&apos; Industry BX-80{n} · −{n}% time</option>)}</select></label>}
 {!rx&&<div className="row skill-tools">Set all levels<div className="actions">{[0,1,2,3,4,5].map(n=><button key={n} onClick={()=>set(Object.fromEntries(ids.map(id=>[id,n])))}>{n}</button>)}</div></div>}
 {groups.map(g=><fieldset key={g}><legend>{g}</legend><div className="fields">
 {ids.filter(id=>group(id)===g).map(id=><label key={id} className="row"><span>{names[id]}{(!inv||id==='3388'||id==='3402')&&<small> · {id==='3402'?5:rates[id]}% / level{inv?(id==='3402'?' · copying':' · both'):''}</small>}</span>
 <select aria-label={names[id]} value={levels[id]} onChange={e=>set({...levels,[id]:+e.target.value})}>{[0,1,2,3,4,5].map(n=><option key={n}>{n}</option>)}</select></label>)}
 </div></fieldset>)}
 <div className="actions end"><button className="primary" onClick={save}>Apply changes</button></div>
 </>
}
function BpoAvailability({c,apply,Field}){
 const [bpoDefault,setDefault]=useState(c.bpoDefault??1)
 const [text,setText]=useState(()=>Object.entries(c.bpoOverrides??{}).map(([id,n])=>items[id].name+'\t'+n).join('\n'))
 const {data,bad}=parseBpos(text)
 return <div className="bpo-editor">
 <Field label="Default BPOs per blueprint" max={10000} value={bpoDefault} onChange={setDefault}/>
 <label className="field">BPO overrides<textarea rows={9} value={text} onChange={e=>setText(e.target.value)} placeholder={'Caracal Blueprint    3\nVexor Blueprint    5'}/></label>
 {bad.length>0&&<div role="alert" className="warn">Check blueprint names and quantities · {bad.join(' · ')}</div>}
 <div className="actions end"><button className="primary" disabled={!!bad.length} onClick={()=>apply({bpoDefault,bpoOverrides:data})}>Apply changes</button></div>
 </div>
}

export function Activity({activity,c,config,Field,Modal}){
 const [editing,edit]=useState('')
 const close=()=>edit('')
 const apply=patch=>{config(patch);close()}
 const rx=activity==='Reaction',inv=activity==='Invention'
 const match=f=>hulls[f.hull].refinery===rx
 const facilities=inv?[c.lab,...c.otherLabs].filter(Boolean).map((lab,i)=>({...lab,id:lab.id||'lab-'+i,name:lab.name||''})):c.facilities.filter(match)
 const tax=inv?'inventionTax':rx?'reactionTax':'mTax',index=rx?'rIndex':'mIndex'
 const title=editing==='skills'?'character skills':editing==='groups'?'product group assignments':'structures and rigs'
 return <section className="card activity">
 <h2>{activity}</h2>
 <div className="actions"><button onClick={()=>edit('skills')}>Character skills</button><button onClick={()=>edit('rigs')}>Structures and rigs</button>
 {inv?<button onClick={()=>edit('bpos')}>BPO availability</button>:<button onClick={()=>edit('groups')}>Product group assignments</button>}</div>
 <div className="fields">
 <Field label="Structure tax %" value={c[tax]} min={0} max={100} decimal onChange={v=>config({[tax]:v})}/>
 {inv&&<label className="field">Invention multiplier<select value={c.inventionMultiplier} onChange={e=>config({inventionMultiplier:Number(e.target.value)})}>
 {[1,1.25,1.5].map(n=><option key={n} value={n}>{n}×</option>)}</select></label>}
 <Field label={activity+' index %'} value={inv?c.invention.index:c[index]} min={0} max={100} decimal onChange={v=>config(inv?{invention:{...c.invention,index:v}}:{[index]:v})}/>
 {inv&&<Field label="Copying index %" decimal min={0} max={100} value={c.copyIndex} onChange={copyIndex=>config({copyIndex})}/>}
 </div>
 {editing&&<Modal title={editing==='bpos'?'BPO availability':activity+' '+title} close={close}>
 {editing==='bpos'?<BpoAvailability {...{c,apply,Field}}/>:editing==='skills'?<CharacterSkills {...{c,activity,apply}}/>:editing==='groups'?<Assignments initial={c} rx={rx} apply={assign=>apply({assign})}/>:
 <StructureEditor initial={{...c,facilities}} rx={rx} inv={inv} Field={Field} apply={patch=>{
  if(inv)return apply({lab:patch.facilities[0]||null,otherLabs:patch.facilities.slice(1)})
  const other=c.facilities.filter(f=>!match(f))
  apply({...patch,facilities:rx?[...other,...patch.facilities]:[...patch.facilities,...other]})
 }}/>}
 </Modal>}
 </section>
}
function Assignments({initial,apply,rx}){
 const [assign,setAssign]=useState(initial.assign)
 const c={...initial,assign}
 return <div className="assignments"><div className="scroll"><table><thead><tr><th>Product group</th><th>Assignment</th><th>Selected</th></tr></thead><tbody>
 {families.filter(group=>group!=='Expedition command'&&rxGroups.includes(group)===rx).map(group=>{
  const fit=resolve(c,group)
  return <tr key={group}><td>{labels[group]||group}</td><td><FacilityPicker c={c} group={group} value={c.assign[group]||'auto'} change={v=>setAssign({...assign,[group]:v})}/></td><td>{fit?where(fit.facility):'None'}</td></tr>
 })}</tbody></table></div><div className="actions end"><button className="primary" onClick={()=>apply(assign)}>Apply changes</button></div></div>
}
export function Taxes({Field,c,config}){
 function field(k,label){return <Field label={label} value={c[k]} decimal min={0} max={100} onChange={v=>config({[k]:v})}/>}
 return <div className="fields">{field('scc','SCC surcharge %')}{field('saleTax','Sales tax %')}{field('brokerFee','Broker fee %')}
 <label className="field">Capital fee<select value={c.capitalFee} onChange={e=>config({capitalFee:e.target.value})}>
 <option value="normal">Normal</option><option value="zero">Zero</option></select></label></div>
}
export function MarketChoices({c,config}){
 return <div className="fields marketchoices">{['Materials to buy','Products to sell'].map((label,i)=>{
 const key=i?'saleMarket':'market',side=i?'saleSide':'side'
 return <label key={key} className="field">{label}<select value={c[key]+'-'+c[side]} onChange={e=>{const [station,s]=e.target.value.split('-');config({[key]:station,[side]:s||'sell'})}}>
 {['60003760','1049588174021'].flatMap(st=>['sell','buy'].map(k=><option key={st+k} value={st+'-'+k}>{st==='60003760'?'Jita 4-4':'C-J6MT'} · {k==='sell'?'sell (ask)':'buy (bid)'}</option>))}
 </select></label>})}</div>
}
