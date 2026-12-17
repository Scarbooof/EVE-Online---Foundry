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
 return db[id]?.tech===1 && !db[id].copies && ['sub1','capital1','super'].includes(productionType(id,db))
}
export function stageAssignments(stages){
 const byType=new Map()
 for(const [index,stage] of stages.entries()){
  if(!stage.name.trim())throw Error('Give stage '+(index+1)+' a name.')
  if(!stage.types.length)throw Error('Add a production type to '+stage.name+' or remove the empty stage.')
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
