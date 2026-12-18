'use client'
import {ArrowUp,ArrowDown} from 'lucide-react'
import {useState} from 'react'
import {hulls,rigs,security,families,resolve,legalRigs,canUse,fitError} from '../lib/industry.mjs'
const pct=factor=>+(100*(1-factor)).toFixed(4)+'%'
const labels={Composite:'Composite and Molecular-Forged reactions',Hybrid:'Polymer reactions',Biochemical:'Biochemical reactions',Structure:'Structures and fuel blocks',Equipment:'Modules and equipment','Advanced Component':'T2 and T3 components','Basic Capital Component':'T1 cap components'}
const where=f=>f.name||f.hull
export function FacilityPicker({c,group,value,change,job}){
 const label=labels[group]||group
 return <select aria-label={label+(job?' job facility':' facility')} value={value==='manual'?'auto':value||''} onChange={e=>change(e.target.value)}>
 {job&&<option value="">Use group setting</option>}<option value="auto">Auto</option>
 {c.facilities.filter(f=>canUse(f,group)).map(f=><option key={f.id} value={f.id}>{where(f)} ({f.hull})</option>)}</select>
}
function StructureEditor({initial,apply,Field}){
 const [c,setDraft]=useState(initial)
 const config=patch=>setDraft(prev=>({...prev,...patch}))
 const [problem,warn]=useState('')
 function add(hull){
  const f={id:crypto.randomUUID(),name:'',hull,security:2,rigs:['','','']}
  config({facilities:[...c.facilities,f]})
 }
 function update(id,patch){
  const list=c.facilities.map(f=>f.id===id?{...f,...patch}:f)
  const err=fitError(list.find(f=>f.id===id))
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
 <div className="actions"><button onClick={()=>add('Sotiyo')}>Add manufacturing structure</button><button onClick={()=>add('Tatara')}>Add refinery</button></div>
 {c.facilities.map((f,i)=>{
  const h=hulls[f.hull],options=legalRigs(f),set=patch=>update(f.id,patch)
  return <fieldset key={f.id}><legend>{i+1}. {where(f)} <button className="reorder" aria-label={'Move '+where(f)+' up'} disabled={!i} onClick={()=>move(i,-1)}><ArrowUp/></button> <button className="reorder" aria-label={'Move '+where(f)+' down'} disabled={i===c.facilities.length-1} onClick={()=>move(i,1)}><ArrowDown/></button></legend>
  <div className="structure-grid">
   <label className="field">Structure name<input value={f.name} placeholder={f.hull} maxLength={250} onChange={e=>set({name:e.target.value})}/></label>
   <label className="field">Hull<select value={f.hull} onChange={e=>{const hull=e.target.value;set({hull,rigs:hulls[hull].size===h.size?f.rigs:['','','']})}}>{Object.keys(hulls).filter(k=>hulls[k].refinery===h.refinery).map(k=><option key={k}>{k}</option>)}</select></label>
   <label className="field">Security<select value={f.security} onChange={e=>set({security:+e.target.value})}>{security.map((v,k)=>!k&&h.refinery?null:<option key={k} value={k}>{v}</option>)}</select></label>
   <Field label="Industry tax %" value={f.tax} min={0} max={100} nullable decimal placeholder={'Inherit '+c.mTax} onChange={tax=>set({tax})}/>
   <Field label="System index %" value={f.index} min={0} max={100} nullable decimal placeholder={'Inherit '+(h.refinery?c.rIndex:c.mIndex)} onChange={index=>set({index})}/>
   <button onClick={()=>remove(f.id)}>Remove</button>
  </div>
  <div className="fitgrid">{f.rigs.map((rid,k)=><label key={k} className="field">{['','','M','L','XL'][h.size]}-Set rig {k+1}<select value={rid} onChange={e=>set({rigs:f.rigs.map((v,j)=>j===k?e.target.value:v)})}><option value="">Empty</option>{options.map(([id,r])=>{
   const trial={...f,rigs:f.rigs.map((v,j)=>j===k?id:v)}
   return <option key={id} disabled={!!fitError(trial)} value={id}>{r.name} ({r.cal})</option>
  })}</select></label>)}</div>
  <p>Hull reductions · materials {pct(h.me)}, time {pct(h.refinery?h.reaction:h.te)}, index charge {pct(h.cost)}. Calibration {f.rigs.reduce((n,id)=>n+(rigs[id]?.cal||0),0)} / 400. Changing hull size clears incompatible rigs.</p>
  </fieldset>
 })}
 {problem&&<p className="warn">{problem}</p>}
 <div className="actions end structure-actions"><button className="primary" onClick={()=>apply({facilities:c.facilities,assign:c.assign})}>Apply changes</button></div>
 </>
}
export function Facilities({c,config,Field,Modal}){
 const [editing,edit]=useState(false)
 const close=()=>edit(false)
 const refineries=c.facilities.filter(f=>hulls[f.hull].refinery).length
 return <section className="card facilities">
 <h2>Structures and rigs</h2>
 <div className="row"><span>{c.facilities.length-refineries} manufacturing · {refineries} refining</span>
 <div className="actions"><button onClick={()=>edit('rigs')}>Manage structures and rigs</button><button onClick={()=>edit('groups')}>Product group assignments</button></div></div>
 {editing==='rigs'&&<Modal title="Structures and rigs" close={close}>
  <StructureEditor initial={c} Field={Field} apply={patch=>{config(patch);close()}}/>
 </Modal>}
 <div className="fields"><Field label="Additional manufacturing time reduction from skills and implants %" decimal min={0} max={99} value={c.mSkill} onChange={mSkill=>config({mSkill})}/><Field label="Additional reaction time reduction from skills %" decimal min={0} max={99} value={c.rSkill} onChange={rSkill=>config({rSkill})}/></div>
  {editing==='groups'&&<Modal title="Product group assignments" close={close}><Assignments initial={c} apply={assign=>{config({assign});close()}}/></Modal>}
 </section>
}
function Assignments({initial,apply}){
 const [assign,setAssign]=useState(initial.assign)
 const c={...initial,assign}
 return <div className="assignments"><p>Auto chooses the compatible structure with the lowest material use, then shortest time, then lowest index charge.</p><div className="scroll"><table><thead><tr><th>Product group</th><th>Assignment</th><th>Selected</th><th>Material reduction</th><th>Time reduction</th></tr></thead><tbody>
 {families.map(group=>{
  const fit=resolve(c,group)
  return <tr key={group}><td>{labels[group]||group}</td><td><FacilityPicker c={c} group={group} value={c.assign[group]||'auto'} change={v=>setAssign({...assign,[group]:v})}/></td><td>{fit?where(fit.facility):'None'}</td><td>{pct(fit?.material??1)}</td><td>{pct(fit?.duration??1)}</td></tr>
 })}</tbody></table></div><div className="actions end"><button className="primary" onClick={()=>apply(assign)}>Apply changes</button></div></div>
}
export function Taxes({Field,c,config}){
 function field(k,label){return <Field label={label} value={c[k]} decimal min={0} max={100} onChange={v=>config({[k]:v})}/>}
 return <section className="card"><h2>Installation costs</h2>
 <div className="fields">{field('mTax','Structure tax %')}{field('mIndex','Manufacturing system index %')}{field('rIndex','Reaction system index %')}{field('scc','SCC surcharge %')}{field('saleTax','Sales tax %')}{field('brokerFee','Broker fee %')}</div>
</section>
}
export function MarketChoices({c,config}){
 return <div className="fields marketchoices">{['Materials to buy','Products to sell'].map((label,i)=>{
 const key=i?'saleMarket':'market',side=i?'saleSide':'side'
 return <label key={key} className="field">{label}<select value={c[key]+'-'+c[side]} onChange={e=>{const [station,s]=e.target.value.split('-');config({[key]:station,[side]:s||'sell'})}}>
 {['60003760','1049588174021'].flatMap(st=>['sell','buy'].map(k=><option key={st+k} value={st+'-'+k}>{st==='60003760'?'Jita 4-4':'C-J6MT'} · {k==='sell'?'sell (ask)':'buy (bid)'}</option>))}
 </select></label>})}</div>
}
