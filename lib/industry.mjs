import eve from './eve.json' with {type:'json'}
import snapshot from './adjusted.json' with {type:'json'}
import modifiers from './modifiers.json' with {type:'json'}
export const {labs,rates,names:skillNames,required:requiredSkills}=modifiers
export const {hulls,rigs,decrypt:decryptors}=eve
export const adjusted=snapshot
export const rxGroups=['Composite','Hybrid','Biochemical']
export const families=['Basic Small Ship','Basic Medium Ship','Basic Large Ship','Advanced Small Ship','Advanced Medium Ship','Advanced Large Ship','Capital Ship','Advanced Component','Basic Capital Component','Structure','Equipment','Ammunition','Drone and Fighter','Supercapital','Expedition command','Other manufacturing',...rxGroups]
export const security=['Highsec','Lowsec','Nullsec / wormhole']
export const industryDefaults={facilities:[],assign:{},reactionTax:0,inventionTax:0,copyIndex:0,scienceLevel:5,copyImplant:0,scienceSlots:10,bpoDefault:1,bpoOverrides:{},lab:null,otherLabs:[],manufacturingLevels:{},reactionLevel:0,manufacturingImplant:0,mTax:0,mIndex:0,rIndex:0,scc:4,saleMarket:'1049588174021',saleSide:'sell',inventionMultiplier:1}
export function blueprint(v,o={}){
 if(!v.copies)return null
 const decryptor=o.decryptor&&o.decryptor!=='Default'?o.decryptor:'None'
 if(!Object.hasOwn(decryptors,decryptor))throw Error('Unknown decryptor for '+v.name)
 const relic=v.copies.base?'base':o.relic||'Wrecked'
 if(!v.copies[relic])throw Error('Choose a relic for '+v.name)
 const [me,te,extra]=decryptors[decryptor]
 return {decryptor,me,te,cap:v.copies[relic]+extra,relic}
}
export function legalRigs(f){
 const h=hulls[f.hull]
 return Object.entries(rigs).filter(([,r])=>!r.family.startsWith('Thukker')&&h.size===r.size&&h.refinery===r.rx).sort((a,b)=>a[1].name.localeCompare(b[1].name))
}
export function canUse(f,family){
 const h=hulls[f.hull]
 if(!h||h.refinery!==rxGroups.includes(family))return false
 if(h.refinery&&f.security===0)return false
 if(family==='Supercapital')return h.size===4&&f.security===2
 return family!=='Capital Ship'||(h.size>=3&&f.security!==0)
}
export function fitError(f){
 const slots=f.rigs.filter(Boolean),items=slots.map(x=>rigs[x])
 if(slots.length>3||slots.some(i=>!legalRigs(f).some(([k])=>k===i)))return 'Choose compatible rigs.'
 if(new Set(items.map(r=>r.category)).size<slots.length)return 'Fit only one rig of each type.'
 if(items.reduce((n,r)=>n+r.cal,0)>400)return 'This fitting exceeds 400 calibration.'
 return ''
}
// CCP industryTargetFilters, independent of production stages and buy flags.
const byFilter={1:'Drone and Fighter',2:'Equipment',4:'Ammunition',5:'Basic Small Ship',
 6:'Advanced Small Ship',7:'Basic Medium Ship',8:'Advanced Medium Ship',9:'Basic Large Ship',
 10:'Advanced Large Ship',11:'Capital Ship',12:'Structure',13:'Basic Capital Component',
 14:'Advanced Component',15:'Advanced Component',16:'Hybrid',17:'Biochemical',18:'Composite'}
const familyFilters=Object.fromEntries(families.map(f=>[f,Object.keys(byFilter).filter(i=>byFilter[i]===f).map(Number)]))
for(const f of families)if(f.endsWith(' Ship'))familyFilters[f].push(3)
familyFilters.Supercapital=[3]
familyFilters['Expedition command']=[3,7,8]
export function rigGroup(v){
 const filters=modifiers.targets[v.group]
 if(!filters)return v.family
 if(filters.includes(7)&&filters.includes(8))return 'Expedition command'
 return byFilter[filters.find(id=>id!==3)]??(filters.includes(3)?'Supercapital':'Other manufacturing')
}
export function bonuses(f,group){
 const h=hulls[f.hull],targets=familyFilters[group]??[]
 let mat=0,time=0
 for(const id of f.rigs.filter(Boolean)){
  const r=rigs[id],filters=modifiers.rigFilters[id]
  if(!r||h.size!==r.size||h.refinery!==r.rx)continue
  // A rig with multiple matching filters contributes just once.
  if(filters.material?.some(k=>targets.includes(k)))mat=Math.max(mat,r.me*r.scale[f.security])
  if(filters.time?.some(k=>targets.includes(k)))time=Math.max(time,r.te*r.scale[f.security])
 }
 return {facility:f,material:h.me*(1-mat/100),duration:(h.refinery?h.reaction:h.te)*(1-time/100),cost:h.cost}
}
export function labError(f){
 if(!f)return ''
 const h=hulls[f.hull],list=f.rigs.filter(Boolean).map(i=>labs[i])
 if(!h||h.refinery||list.some(r=>!r||r.size!==h.size))return 'Choose research rigs matching the laboratory size.'
 if(new Set(list.map(r=>r.category)).size!==list.length)return 'Choose only one rig of each type.'
 if(list.reduce((n,r)=>n+r.cal,0)>400)return 'This fitting exceeds 400 calibration.'
 return ''
}
export function labBonuses(c,activity='invention'){
 const f=c.lab
 if(!f)return {duration:1,cost:1}
 const err=labError(f)
 if(err)throw Error(err)
 const h=hulls[f.hull]
 let time=0,cost=0
 for(const id of f.rigs.filter(Boolean)){
  const r=labs[id]
  if(!r.activities.includes(activity))continue
  time+=r.time*r.scale[f.security]
  cost+=r.cost*r.scale[f.security]
 }
 return {duration:h.te*(1-time/100),cost:h.cost*(1-cost/100)}
}
export const skillFactor=(id,level)=>1-rates[id]*level/100
export function inventionBonuses(c){
 const lab=labBonuses(c)
 return {...lab,duration:lab.duration*skillFactor(3388,c.invention.industry)}
}
export function copyBonuses(c){
 const lab=labBonuses(c,'copying')
 return {...lab,duration:lab.duration*skillFactor(3388,c.invention.industry)*(1-c.scienceLevel*.05)*(1-c.copyImplant/100)}
}
export function skillDuration(v,c){
 if(v.kind==='reaction')return skillFactor(45746,c.reactionLevel??0)
 const levels=c.manufacturingLevels??{}
 let duration=(1-(c.manufacturingImplant??0)/100)*skillFactor(3380,levels[3380]??0)*skillFactor(3388,levels[3388]??0)
 for(const id of requiredSkills[v.bp]||[])duration*=skillFactor(id,levels[id]??0)
 return duration
}
export function resolve(c,group,override){
 const assignment=group==='Expedition command'?'Advanced Medium Ship':group
 const id=override||c.assign?.[assignment]||'auto'
 const options=(c.facilities||[]).filter(f=>canUse(f,group)).map(f=>bonuses(f,group))
 const chosen=options.find(b=>b.facility.id===id)
 const charge=b=>b.cost*(b.facility.index??(rxGroups.includes(group)?c.rIndex:c.mIndex))
 return chosen||options.sort((a,b)=>a.material-b.material||a.duration-b.duration||charge(a)-charge(b)||a.cost-b.cost)[0]||null
}
export function efficiency(v,c,t={},o={}){
 const rx=v.kind==='reaction',bpc=blueprint(v,o)
 const me=rx?0:bpc?.me??t.me??o.me??(v.tech>=2?0:10)
 const te=rx?0:bpc?.te??t.te??o.te??(v.tech>=2?0:20)
 const fit=resolve(c,rigGroup(v),t.facility),f=fit?.facility
 const mat=t.mat??(fit?100*(1-fit.material):0)
 const time=t.time??100*(1-(fit?.duration??1)*skillDuration(v,c))
 const index=f?.index??(rx?c.rIndex:c.mIndex),tax=f?.tax??(rx?c.reactionTax:c.mTax)
 return {me,te,mat,time,bpc,facility:f?.name||f?.hull||'No structure',tax,index,scc:c.scc,indexFactor:fit?.cost??1,
  sec:t.sec??v.sec*(1-te/100)*(1-time/100),factor:(1-me/100)*(1-mat/100)}
}
export function installation(v,eff,runs,jobs,prices=snapshot.prices){
 const missing=[]
 let unit=0
 for(const [id,qty] of Object.entries(v.mats)){
  if(!Number.isFinite(prices[id]))missing.push(id)
  else unit+=qty*prices[id]
 }
 const eiv=unit*runs
 const index=eiv*eff.index/100*eff.indexFactor,tax=eiv*eff.tax/100,scc=eiv*eff.scc/100
 const per=missing.length?null:Math.round(index+tax+scc)
 return {missing,eiv,index,tax,scc,per,total:per==null?null:per*jobs}
}
