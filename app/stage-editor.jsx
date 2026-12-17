import {ArrowUp,ArrowDown,Plus,Trash2,X} from 'lucide-react'
import {defaultStages,productionTypes} from '../lib/stages.mjs'

const keys=Object.keys(productionTypes)
export default function StageEditor({stages,config}){
 const owners=new Map(stages.flatMap((s,i)=>s.types.map(type=>[type,i])))
 const missing=keys.filter(type=>!owners.has(type))
 const save=next=>config({stages:next})
 function moveType(type,destination){
  save(stages.map((s,i)=>({...s,types:i===destination?[...s.types,type]:s.types.filter(k=>k!==type)})))
 }
 function moveStage(i,to){
  const next=stages.slice()
  next.splice(to,0,...next.splice(i,1))
  save(next)
 }
 function add(){
  save([...stages,{name:'Stage '+(stages.length+1),types:[]}])
  requestAnimationFrame(()=>document.getElementById('stage-name-'+stages.length)?.select())
 }
 return <section className="card stage-editor">
  <h2 className="row"><span>Production stages</span><span className="actions">
   <button className="bare" onClick={()=>save(defaultStages)}>Restore eight defaults</button>
   <button disabled={stages.length>=keys.length} onClick={add}><Plus/>Add stage</button>
  </span></h2>
  <div className="stage-status" role="status">
   {missing.length>0?<strong className="warn">Unassigned · {missing.map(k=>productionTypes[k]).join(', ')}</strong>:<span>All {keys.length} types assigned</span>}
   {stages.some(s=>!s.types.length)&&<span className="warn">Assign a type to each empty stage or remove it before submitting.</span>}
  </div>
  {stages.map((s,i)=>{
   const label='stage '+(i+1)
   return <div className="stage-edit" key={i}>
    <strong>{i+1}</strong>
    <input id={'stage-name-'+i} aria-label={'Name of '+label} value={s.name} maxLength={80} placeholder="Stage name" onChange={e=>save(stages.map((v,n)=>n===i?{...v,name:e.target.value}:v))}/>
    <div className="stage-types">
     {s.types.map(k=><button key={k} aria-label={'Remove '+productionTypes[k]+' from '+label} title={'Remove '+productionTypes[k]} onClick={()=>moveType(k,-1)}>{productionTypes[k]} <X/></button>)}
     {!s.types.length&&<span className="warn">No types assigned</span>}
    </div>
    <select aria-label={'Add type to '+label} value="" disabled={s.types.length===keys.length} onChange={e=>moveType(e.target.value,i)}>
     <option value="" disabled>+ Add type</option>
     {missing.length>0&&<optgroup label="Unassigned">{missing.map(k=><option key={k} value={k}>{productionTypes[k]}</option>)}</optgroup>}
     {stages.map((v,n)=>n!==i&&v.types.length>0&&<optgroup key={n} label={'From '+(n+1)+' · '+v.name}>{v.types.map(k=><option key={k} value={k}>{productionTypes[k]}</option>)}</optgroup>)}
    </select>
    <div className="stage-controls">
     <button aria-label={'Move '+label+' up'} title="Move up" disabled={!i} onClick={()=>moveStage(i,i-1)}><ArrowUp/></button>
     <button aria-label={'Move '+label+' down'} title="Move down" disabled={i===stages.length-1} onClick={()=>moveStage(i,i+1)}><ArrowDown/></button>
     <button aria-label={'Remove '+label} title="Remove stage and unassign its types" disabled={stages.length===1} onClick={()=>save(stages.filter((_,n)=>n!==i))}><Trash2/></button>
    </div>
   </div>
  })}
 </section>
}
