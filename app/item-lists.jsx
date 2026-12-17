'use client'
import {useMemo,useState} from 'react'
import {Plus,Scale,X} from 'lucide-react'
import {itemLines,recipeIndex,updateLines,categoryData} from '../lib/item-lists.mjs'

function ListInput({index,Item,SearchList,text,change,parsed,sourcing}){
 const [search,show]=useState(false),[expanded,expand]=useState(!sourcing)
 const {ids,lines,bad}=parsed
 const append=value=>change(text+(text&&!text.endsWith('\n')?'\n':'')+value)
 const label=sourcing?'Item overrides':'Category items'
 return <div className="list-input">
 <div className="row list-actions"><div className="actions">
 <button onClick={()=>show(!search)} aria-expanded={search}><Plus/>{search?'Close search':sourcing?'Add override':'Search items'}</button>
 {sourcing&&<label>New items <select aria-label="Default override" value={sourcing.mode} onChange={e=>sourcing.choose(e.target.value)}><option value="buy">Buy</option><option value="build">Build</option></select></label>}
 </div><button className="bare" disabled={!text} onClick={()=>change('')}>Clear all</button></div>
 {search&&<SearchList db={index.items} all={!sourcing} emptyStart onPick={id=>{if(!lines.has(id))append(index.items[id].name);show(false)}}/>}
 <div className="list-body">
 <textarea aria-label={label} spellCheck={false} value={text} onChange={e=>change(e.target.value)}
 placeholder={sourcing?'Paste one item per line.\nIshtar, Buy\nIon Thruster, Build':'Paste item names or type IDs, one per line. Quantities are ignored.\nTritanium\nIshtar'}
 onPaste={e=>{
  const box=e.currentTarget,value=e.clipboardData.getData('text/plain')
  if(value&&text&&box.selectionStart===box.selectionEnd){
   e.preventDefault();append(value)
   requestAnimationFrame(()=>{box.setSelectionRange(box.value.length,box.value.length);box.scrollTop=box.scrollHeight})
  }
 }}/>
 <div className="list-results">
 <div className="row foot"><span aria-live="polite">{ids.length} recognized {ids.length===1?'item':'items'}</span>
 {!!ids.length&&<button className="bare" aria-expanded={expanded} onClick={()=>expand(!expanded)}>{expanded?'Collapse':'Expand'} list</button>}</div>
 {!!ids.length&&<div key={String(expanded)} className={'recognized'+(expanded?' expanded':'')}><ul className="entrylist">
 {ids.map(id=><li key={id}><Item db={index.items} id={id}/>
 {sourcing?<select aria-label={index.items[id].name+' override'} value={sourcing.values[id]} onChange={e=>change(updateLines(text,lines.get(id),e.target.value))}><option value="buy">Buy</option><option value="build">Build</option></select>:<span/>}
 <button className="icon" aria-label={'Remove '+index.items[id].name+' from '+label} onClick={()=>change(updateLines(text,lines.get(id)))}><X/></button></li>)}
 </ul></div>}
 </div></div>
 {bad.length>0&&<p className="warn" role="alert">{sourcing?'Unrecognized or unbuildable':'Unrecognized'} lines · {bad.join(', ')}</p>}
 </div>
}

export function Overrides({db,c,config,Item,SearchList}){
 const index=useMemo(()=>recipeIndex(db),[db])
 const [mode,choose]=useState('buy')
 const [draft,setDraft]=useState(null)
 const text=draft?.values===c.sourcing?draft.text:Object.entries(c.sourcing).map(([id,v])=>db[id].name+'\t'+v).join('\n')
 const parsed=useMemo(()=>itemLines(text,index,true),[text,index])
 function change(next){
  const {ids,rules}=itemLines(next,index,true)
  const values=Object.fromEntries(ids.map(id=>[id,rules[id]||c.sourcing[id]||mode]))
  setDraft({values,text:next})
  config({sourcing:values})
 }
 return <section className="card overrides"><h2><Scale/>Item overrides</h2>
 <ListInput {...{index,Item,SearchList,text,change,parsed}} sourcing={{values:c.sourcing,mode,choose}}/>
 </section>
}

export function CategoryEditor({market,initial,others,save,Item,SearchList}){
 const [name,rename]=useState(initial.name),[text,change]=useState(()=>initial.ids.map(id=>market.items[id].name).join('\n'))
 const [error,report]=useState('')
 const parsed=useMemo(()=>itemLines(text,market),[text,market])
 function submit(){
  try{save(categoryData(name,parsed.ids,market.items,others))}catch(e){report(e.message)}
 }
 return <>
 <label className="field">Category name<input maxLength={80} value={name} onChange={e=>{rename(e.target.value);report('')}}/></label>
 <ListInput index={market} {...{text,change,parsed,Item,SearchList}}/>
 {error&&<p className="warn" role="alert">{error}</p>}
 <div className="actions end"><button className="primary" disabled={!!parsed.bad.length||!parsed.ids.length||!name.trim()} onClick={submit}>Save category</button></div>
 </>
}
