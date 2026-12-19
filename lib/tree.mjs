// Fixed display groups, independent of the user's scheduling and sourcing rules.
const groups={
 18:'Minerals',1996:'Minerals',427:'Moon goo',711:'Gas',423:'Ice',4729:'Ice',
 1034:'PI',1040:'PI',1041:'PI',1042:'PI',754:'Salvage',966:'Salvage',
 428:'Intermediate reactions',429:'Composite reactions',974:'Polymer reactions',
 712:'Biochemical reactions',4096:'Molecular-forged reactions',332:'R.A.M.',
 873:'Basic capital components',913:'Advanced capital components',964:'T3 components',
 536:'Structure components',1136:'Fuel blocks'
}
function category(id,v){
 if(groups[v.group])return groups[v.group]
 if(v.group===334){
  if(+id>=57470&&+id<=57486)return 'General components'
  return v.name.startsWith('Capital ')?'Advanced capital components':'Advanced components'
 }
 if(v.family?.endsWith('Ship'))return 'T'+v.tech+' ships'
 return v.kind?v.family||'Other products':'Commodities'
}

export function tree(db,root){
 const nodes=new Map(), order=[], edges=[]
 function visit(id){
  if(nodes.has(id))return nodes.get(id)
  const v=db[id]
  const n={id,name:v.name,type:category(id,v),amount:0,depth:0,parents:[],inputs:[]}
  nodes.set(id,n)
  for(const child of Object.keys(v.mats||{})){
   visit(child).parents.push(id)
   n.inputs.push(child)
   edges.push([id,child])
  }
  order.push(n)
  return n
 }
 // Each input receives all incoming demand before propagating it once.
 visit(String(root)).amount=db[root].out
 order.reverse()
 for(const n of order){
  const v=db[n.id]
  n.volume=n.amount*v.vol
  for(const id of n.inputs){
   const c=nodes.get(id)
   c.depth=Math.max(c.depth,n.depth+1)
   c.amount+=n.amount*v.mats[id]/v.out
  }
 }
 return {nodes,order,edges}
}

export function chain(graph,id){
 function walk(key){
  const seen=new Set()
  function expand(i){
   if(seen.has(i))return
   seen.add(i)
   graph.nodes.get(i)[key].forEach(expand)
  }
  expand(id)
  return seen
 }
 const up=walk('parents'),down=walk('inputs')
 return {includes:i=>up.has(i)||down.has(i),link:(a,b)=>up.has(b)||down.has(a)}
}

const bands=[
 ['T1 ships','T2 ships','Advanced capital components','Structure','Equipment','Drone and Fighter','Ammunition'],
 ['Advanced components','Basic capital components','T3 components','Structure components','R.A.M.'],
 ['General components','Composite reactions','Molecular-forged reactions','Biochemical reactions'],
 ['Intermediate reactions','Polymer reactions','Fuel blocks'],
 ['Minerals','Salvage','Moon goo'],['Gas','Ice','PI','Commodities']
]
// Try different column counts, keeping each material type together.
// Place the tallest groups first, then order columns by production tier.
function typeColumns(graph,aspect){
 const sections=new Map()
 for(const n of graph.order.slice(1)){
  if(!sections.has(n.type))sections.set(n.type,[])
  sections.get(n.type).push(n)
 }
 const sorted=[...sections].sort((a,b)=>b[1].length-a[1].length)
 let best=[],bestScale=0
 for(let count=1;count<=sorted.length;count++){
  const cols=Array.from({length:count},()=>({size:0,groups:[],rank:0}))
  for(const [title,items] of sorted){
   const col=cols.reduce((a,b)=>a.size<=b.size?a:b)
   const tier=bands.findIndex(row=>row.includes(title))
   col.groups.push([title,items])
   col.size+=38+88*items.length
   col.rank+=tier*items.length
  }
  const scale=Math.min(aspect/((count+1)*240),1/Math.max(...cols.map(c=>c.size)))
  if(scale>bestScale){
   bestScale=scale
   best=cols
  }
 }
 const columns=new Map([[0,new Map([['',[graph.order[0]]]])]])
 best.sort((a,b)=>a.rank/a.size-b.rank/b.size)
 best.forEach((c,i)=>columns.set(i+1,new Map(c.groups)))
 return columns
}
export function layout(graph,types,aspect=1.8){
 const columns=types?typeColumns(graph,aspect):new Map(),positions={},labels=[]
 if(!types)for(const n of graph.order){
  if(!columns.has(n.depth))columns.set(n.depth,new Map([['',[]]]))
  columns.get(n.depth).get('').push(n)
 }
 let height=0
 const cols=[...columns].sort(([a],[b])=>a-b).map(([,sections])=>{
  const size=[...sections].reduce((s,[title,items])=>s+items.length*88+(title?38:0),0)
  height=Math.max(height,size)
  return {sections,size}
 })
 cols.forEach(({sections,size},i)=>{
  const x=120+i*240
  let y=(height-size)/2
  function center(n){return n.parents.reduce((s,p)=>s+(positions[p]?.y??0),0)/(n.parents.length||1)}
  for(const [title,items] of sections){
   if(title){labels.push({title,x,y:y+18});y+=38}
   items.sort((a,b)=>center(a)-center(b)||a.name.localeCompare(b.name))
   for(const n of items){positions[n.id]={x,y:y+58};y+=88}
  }
 })
 return {width:cols.length*240,height,positions,labels}
}
