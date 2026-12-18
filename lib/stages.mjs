import componentGroups from './component-groups.json' with {type:'json'}

export const productionTypes={
 intermediate:'Intermediate reaction',composite:'Composite reaction',biochemical:'Biochemical reaction',molecular:'Molecular-Forged reaction',polymer:'Polymer reaction',
 sub1:'T1 subcap',equipment:'T1 equipment',ammo1:'T1 ammo',drone1:'T1 drone',
 sub2:'T2 subcap',module:'T2 module',ammo2:'T2 ammo',drone2:'T2 drone',
 t3:'T3 ship',t3Parts:'T3 components',ram:'R.A.M.',fuel:'Fuel blocks',advanced:'T2 component',
 capitalParts:'T1 cap component',capital1:'T1 capital ship',capital2:'T2 capital ship',super:'Supercapital ship',structure:'Structure',
 cap2Parts:'T2 capital component'
}
// Row-major order in the sourcing checklist.
export const sourcingTypes=[
 'sub1','equipment','ammo1','drone1','ram','fuel',
 'sub2','module','ammo2','drone2','advanced','t3','t3Parts',
 'capital1','capitalParts','capital2','cap2Parts','super','structure',
 'intermediate','composite','biochemical','molecular','polymer'
]
export const defaultStages=[
 {name:'Intermediate reactions',types:['intermediate']},
 {name:'Composite reactions',types:['composite']},
 {name:'Biochemical and Molecular-Forged reactions',types:['biochemical','molecular']},
 {name:'Polymer reactions',types:['polymer']},
 {name:'T2 and T3 components',types:['advanced','cap2Parts','t3Parts']},
 {name:'T1 cap components',types:['capitalParts']},
 {name:'T1 ships, modules and R.A.M.',types:['sub1','equipment','ammo1','drone1','ram','fuel','capital1','super','structure']},
 {name:'T2 and T3 ships and modules',types:['sub2','module','ammo2','drone2','t3','capital2']}
]
export function productionType(id,db){
 const v=db[id]
 if(!v?.kind)return null
 const {group,family,tech}=v
 if(v.kind==='reaction'){
  if(group===4096)return 'molecular'
  if(group===712)return 'biochemical'
  if(group===974)return 'polymer'
  if(group===429)return 'composite'
  if(group===428)return 'intermediate'
  return Object.keys(v.mats).some(i=>db[i].kind==='reaction')?'composite':'intermediate'
 }
 if(group===332)return 'ram'
 if(group===1136)return 'fuel'
 if(group===964)return 't3Parts'
 if(family==='Structure')return 'structure'
 if(group===913||componentGroups[id]===913)return 'cap2Parts'
 if(group===873)return 'capitalParts'
 if(family==='Advanced Component')return 'advanced'
 if(tech===3)return 't3'
 if(group===30||group===659)return 'super'
 if(family==='Capital Ship'||group===513||group===902)return tech===2?'capital2':'capital1'
 if(family?.endsWith(' Ship'))return tech===2?'sub2':'sub1'
 if(family==='Drone and Fighter')return tech===2?'drone2':'drone1'
 if(family==='Ammunition')return tech===2?'ammo2':'ammo1'
 return tech===2?'module':'equipment'
}
export function balancesHull(id,db){
 return db[id]?.tech===1 && !fixedCopy(id,db) && ['sub1','capital1','super'].includes(productionType(id,db))
}
export function stageAssignments(stages){
 const byType=new Map()
 for(const [index,stage] of stages.entries()){
  if(!stage.name.trim())throw Error('Give stage '+(index+1)+' a name.')
  for(const type of stage.types){
   if(!Object.hasOwn(productionTypes,type))throw Error('Unknown production type.')
   if(byType.has(type))throw Error(productionTypes[type]+' belongs to more than one stage.')
   byType.set(type,index+1)
  }
 }
 const missing=Object.keys(productionTypes).filter(type=>!byType.has(type))
 if(missing.length)throw Error('Assign these production types before submitting — '+missing.map(k=>productionTypes[k]).join(', ')+'.')
 return byType
}

// Only repair the exact seven-stage layout shipped with 1.0.5.
export function restoreStageDefaults(settings){
 const previous=defaultStages.slice(1).map(s=>s.types.includes('sub1')?{...s,types:[...s.types,'intermediate']}:s)
 const rows=settings?.stages
 if(!Array.isArray(rows)||rows.length!==previous.length)return settings
 return rows.every((s,i)=>s.name===previous[i].name&&JSON.stringify(s.types)===JSON.stringify(previous[i].types))
  ?{...settings,stages:defaultStages}:settings
}

export function moveProductionType(stages,type,to){
 if(!stages[to]||!Object.hasOwn(productionTypes,type)||stages[to].types.includes(type))return stages
 if(!stages.some(stage=>stage.types.includes(type)))return stages
 return stages.map((stage,i)=>{
  if(i===to)return {...stage,types:[...stage.types,type]}
  return stage.types.includes(type)?{...stage,types:stage.types.filter(k=>k!==type)}:stage
 })
}
export function reorderStage(stages,from,to){
 if(!stages[from]||!stages[to]||from===to)return stages
 const next=stages.slice()
 next.splice(to,0,...next.splice(from,1))
 return next
}

// Faction subcaps use a faction NET Resonator in the catalog. The
// capital recipes instead use ordinary capital components.
const pirateCaps=new Set(['3514','42124','42125','42126','42241','42242','42243','45645','45647','45649','78576','87381'])
export function factionCopy(id,db){
 const v=db[id]
 if(v?.tech!==1||!['sub1','capital1','super'].includes(productionType(id,db)))return false
 return pirateCaps.has(String(id))||/ (Navy|Fleet) Issue$/.test(v.name)
  ||['Caldari Navy Hookbill','Imperial Navy Slicer','Republic Fleet Firetail','Federation Navy Comet','Cenotaph','Tholos'].includes(v.name)
  ||Object.keys(v.mats||{}).some(k=>db[k]?.name?.endsWith('NET Resonator'))
}
// T2 hulls (including the CONCORD line) already follow the copy rule.
// Explicit T1 hulls and dedicated weapon, repair, upgrade and ammo groups
// avoid matching unrelated recipes just because they use the same inputs.
const copyHulls=new Set([
 '47269','47270','47271','49710','49711','49712','52907', // Triglavian
 '54731','54732','54733', // EDENCOM
 '44993','44995','44996' // CONCORD
])
const copyGroups=new Set([1986,1987,1988,2018,4060,4061,4062,4067])
export function fixedCopy(id,db){
 const v=db[id]
 if(!v?.kind)return false
 if(copyHulls.has(String(id))||copyGroups.has(v.group))return true
 if(v.tech>=2)return !['advanced','cap2Parts','t3Parts'].includes(productionType(id,db))
 return !!v.copies||factionCopy(id,db)
}
