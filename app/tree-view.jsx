import {useCallback,useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react'
import {Search,X,Minus,Plus,Maximize,RotateCcw} from 'lucide-react'
import {tree,layout,chain} from '../lib/tree.mjs'

const format=n=>n.toLocaleString('en-US',{maximumFractionDigits:n>0&&n<.01?8:2})
function path(a,b){
 const bend=Math.max(64,Math.abs(a.x-b.x)*.46)*(a.x>b.x?-1:1)
 return 'M'+a.x+' '+a.y+' C'+(a.x+bend)+' '+a.y+' '+(a.x===b.x?b.x+bend:b.x-bend)+' '+b.y+' '+b.x+' '+b.y
}

function Diagram({db,id,types,group,Item,active}){
 const graph=useMemo(()=>tree(db,id),[db,id])
 const [aspect,setAspect]=useState(1.8)
 const plan=useMemo(()=>layout(graph,types,aspect),[graph,types,aspect])
 const viewport=useRef(null),drag=useRef(null)
 const [pos,move]=useState(plan.positions),[hot,highlight]=useState(null)
 const [camera,set]=useState({x:0,y:0,k:1})
 const branch=useMemo(()=>hot&&chain(graph,hot),[graph,hot])
 const fit=useCallback(points=>{
  const {clientWidth:w,clientHeight:h}=viewport.current
  const xs=Object.values(points).map(p=>p.x),ys=Object.values(points).map(p=>p.y)
  const left=Math.min(0,Math.min(...xs)-120),right=Math.max(plan.width,Math.max(...xs)+120)
  const top=Math.min(0,Math.min(...ys)-60),bottom=Math.max(plan.height,Math.max(...ys)+30)
  const k=Math.min(1,(w-10)/(right-left),(h-10)/(bottom-top))
  set({k,x:Math.max(4-left*k,(w-(right+left)*k)/2),y:(h-(bottom+top)*k)/2})
 },[plan.width,plan.height])
 useLayoutEffect(()=>{
  const el=viewport.current
  if(types&&el.clientHeight)setAspect(el.clientWidth/el.clientHeight)
 },[types])
 useLayoutEffect(()=>{fit(plan.positions)},[plan,fit])
 if(!active&&hot!=null)highlight(null)
 useEffect(()=>{if(!active)drag.current=null},[active])
 function zoom(factor,x,y){
  const el=viewport.current
  x??=el.clientWidth/2
  y??=el.clientHeight/2
  set(c=>{
   const k=Math.min(3,Math.max(.035,c.k*factor))
   return {k,x:x-(x-c.x)*k/c.k,y:y-(y-c.y)*k/c.k}
  })
 }
 useEffect(()=>{
  const el=viewport.current
  function wheel(e){
   e.preventDefault()
   const r=el.getBoundingClientRect()
   zoom(Math.exp(-Math.sign(e.deltaY)*.14),e.clientX-r.left,e.clientY-r.top)
  }
  el.addEventListener('wheel',wheel,{passive:false})
  return ()=>el.removeEventListener('wheel',wheel)
 },[])
 function start(e){
  if(e.button!==0||drag.current)return
  const node=e.target.closest('[data-node]')?.dataset.node
  e.currentTarget.setPointerCapture(e.pointerId)
  drag.current={pointer:e.pointerId,node,x:e.clientX,y:e.clientY,origin:node?pos[node]:camera}
  highlight(node||null)
 }
 function slide(e){
  const d=drag.current
  if(!d||e.pointerId!==d.pointer)return
  const scale=d.node?camera.k:1
  const next={...d.origin,x:d.origin.x+(e.clientX-d.x)/scale,y:d.origin.y+(e.clientY-d.y)/scale}
  if(d.node)move(p=>({...p,[d.node]:next}))
  else set(next)
 }
 return <>
 <div className="tree-tools">
 <div className="seg">{['Steps','Types'].map((label,i)=><button key={label} aria-pressed={types===!!i} className={types===!!i?'selected':''} onClick={()=>group(!!i)}>{label}</button>)}</div>
 <button title="Zoom out" aria-label="Zoom out" onClick={()=>zoom(.8)}><Minus/></button>
 <button className="zoom-value" title="Actual size" onClick={()=>zoom(1/camera.k)}>{Math.round(camera.k*100)}%</button>
 <button title="Zoom in" aria-label="Zoom in" onClick={()=>zoom(1.25)}><Plus/></button>
 <button onClick={()=>fit(pos)}><Maximize/>Fit</button>
 <button onClick={()=>{move(plan.positions);fit(plan.positions)}}><RotateCcw/>Reset</button>
 </div>
 <div className="tree-map" ref={viewport} onPointerDown={start} onPointerMove={slide}
 onLostPointerCapture={()=>{drag.current=null;highlight(null)}} onDragStart={e=>e.preventDefault()}>
 <div className="tree-world" style={{transform:'translate('+camera.x+'px,'+camera.y+'px) scale('+camera.k+')'}}>
 <svg aria-hidden="true">{graph.edges.map(([a,b])=><path key={a+'-'+b} d={path(pos[a],pos[b])} className={branch?branch.link(a,b)?'lit':'dim':''}/>)}</svg>
 {plan.labels.map(l=><strong key={l.title} style={{left:l.x,top:l.y}}>{l.title}</strong>)}
 {graph.order.map(n=><div key={n.id} data-node={n.id} tabIndex={0}
 className={'tree-node '+(!n.depth?'root':!n.inputs.length?'raw':'')+(branch?(branch.includes(n.id)?' lit':' dim'):'')}
 style={{left:pos[n.id].x,top:pos[n.id].y}}
 onPointerEnter={()=>{if(!drag.current)highlight(n.id)}} onPointerLeave={()=>{if(!drag.current)highlight(null)}}
 onFocus={e=>{if(e.target.matches(':focus-visible')){
  highlight(n.id)
  const {clientWidth:w,clientHeight:h}=viewport.current
  const x=camera.x+pos[n.id].x*camera.k,y=camera.y+pos[n.id].y*camera.k
  if(x<110||x>w-110||y<60||y>h-25)set({...camera,x:camera.x+w/2-x,y:camera.y+h/2-y})
 }}} onBlur={()=>highlight(null)}>
 <Item db={db} id={n.id} sub={format(n.amount)+' ('+format(n.volume)+' m³)'}/>
 </div>)}
 </div></div></>
}

// Local React state only. The parent hides this tab without unmounting it.
export default function TreeView({db,Item,SearchList,active}){
 const [visited,visit]=useState(false)
 if(active&&!visited)visit(true)
 const [id,pick]=useState(null),[types,group]=useState(false),[search,open]=useState(false)
 return <section className="tree-panel">
 <h1>Tree view</h1>
 <div className={'tree-picker'+(id?' picked':'')}>
 {id&&<button onClick={()=>open(!search)}><Search/>{db[id].name}{search&&<X/>}</button>}
 {(visited||active)&&(!id||search)&&<div className={'tree-search'+(id?' floating':'')} onKeyDown={e=>{if(e.key==='Escape')open(false)}}>
 <SearchList db={db} emptyStart onPick={v=>{pick(v);open(false)}}/></div>}
 </div>
 {id&&<Diagram key={id+':'+types} {...{id,db,Item,types,group,active}}/>}
 </section>
}
