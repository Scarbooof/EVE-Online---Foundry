import {useState} from 'react'
import {Plus,Trash2,GripVertical} from 'lucide-react'
import {defaultStages,productionTypes,moveProductionType,reorderStage} from '../lib/stages.mjs'

const count=Object.keys(productionTypes).length
export default function StageEditor({stages,config}){
 const [selected,select]=useState(null),[drag,setDrag]=useState(null),[over,highlight]=useState(null)
 function end(){setDrag(null);highlight(null)}
 function save(next){end();select(null);if(next!==stages)config({stages:next})}
 function start(e,item){
  e.dataTransfer.effectAllowed='move'
  e.dataTransfer.setData('text/plain',item.type?productionTypes[item.type]:stages[item.index].name)
  select(null);setDrag(item)
 }
 function drop(e,i){
  if(!drag)return
  e.preventDefault()
  save(drag.type?moveProductionType(stages,drag.type,i):reorderStage(stages,drag.index,i))
 }
 function add(){
  save([...stages,{name:'Stage '+(stages.length+1),types:[]}])
  requestAnimationFrame(()=>document.getElementById('stage-name-'+stages.length)?.select())
 }
 return <section className="card stage-editor" onKeyDown={e=>{if(e.key==='Escape'){end();select(null)}}}>
  <h2 className="row"><span>Production stages</span><span className="actions">
   <button className="bare" onClick={()=>save(defaultStages)}>Restore eight defaults</button>
   <button disabled={stages.length>=count} onClick={add}><Plus/>Add stage</button>
  </span></h2>
  <div className="stage-status" role="status">
   {selected?<><span>Move {productionTypes[selected]} to a stage</span><button onClick={()=>select(null)}>Cancel</button></>:<span>Drag a type to another stage or select it to move it.</span>}
   <span>{count} types assigned</span>
  </div>
  {stages.map((s,i)=>{
   const label='stage '+(i+1)
   return <div className={'stage-edit'+(over===i?' drop-target':'')} key={i}
    onDragOver={e=>{if(drag){e.preventDefault();e.dataTransfer.dropEffect='move';highlight(i)}}}
    onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget))highlight(null)}}
    onDrop={e=>drop(e,i)} onDragEnd={end}>
    <strong draggable tabIndex={0} onDragStart={e=>start(e,{index:i})}
     title="Drag to reorder stage or use Alt + ↑ / ↓"
     onKeyDown={e=>{
      if(!e.altKey||!['ArrowUp','ArrowDown'].includes(e.key))return
      e.preventDefault()
      const to=i+(e.key==='ArrowUp'?-1:1)
      if(!stages[to])return
      const target=e.currentTarget.closest('.stage-editor').querySelectorAll('strong[draggable]')[to]
      save(reorderStage(stages,i,to))
      target?.focus()
     }}><GripVertical/>{i+1}</strong>
    <input id={'stage-name-'+i} aria-label={'Name of '+label} value={s.name} maxLength={80} placeholder="Stage name" onChange={e=>config({stages:stages.map((v,n)=>n===i?{...v,name:e.target.value}:v)})}/>
    <div className="stage-types">
     {s.types.map(k=><button key={k} draggable onDragStart={e=>start(e,{type:k})}
      aria-pressed={selected===k} onClick={()=>select(selected===k?null:k)}><GripVertical/>{productionTypes[k]}</button>)}
     {selected&&!s.types.includes(selected)?<button className="primary" aria-label={'Move '+productionTypes[selected]+' to '+label+' '+s.name} onClick={()=>save(moveProductionType(stages,selected,i))}>Move here</button>
       :!s.types.length&&<span className="muted">Drop types here</span>}
    </div>
    <div className="stage-controls">
     <button aria-label={'Remove '+label} title={s.types.length?'Move all types out before removing this stage':'Remove empty stage'} disabled={!!s.types.length||stages.length===1} onClick={()=>save(stages.filter((_,n)=>n!==i))}><Trash2/></button>
    </div>
   </div>
  })}
 </section>
}
