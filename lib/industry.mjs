import eve from './eve.json' with {type:'json'}
import snapshot from './adjusted.json' with {type:'json'}
export const {hulls,rigs,decrypt:decryptors}=eve
export const adjusted=snapshot
export const rxGroups=['Composite','Hybrid','Biochemical']
export const families=['Basic Small Ship','Basic Medium Ship','Basic Large Ship','Advanced Small Ship','Advanced Medium Ship','Advanced Large Ship','Capital Ship','Advanced Component','Basic Capital Component','Structure','Equipment','Ammunition','Drone and Fighter',...rxGroups]
export const security=['Highsec','Lowsec','Nullsec / wormhole']
export const industryDefaults={facilities:[],assign:{},mTax:0,rTax:0,mIndex:0,rIndex:0,scc:4,mSkill:0,rSkill:0,saleMarket:'1049588174021',saleSide:'sell',salePrices:{}}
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
 return family!=='Capital Ship'||(h.size>=3&&f.security!==0)
}
export function fitError(f){
 const slots=f.rigs.filter(Boolean),items=slots.map(x=>rigs[x])
 if(slots.length>3||slots.some(i=>!legalRigs(f).some(([k])=>k===i)))return 'Choose compatible rigs.'
 if(new Set(items.map(r=>r.category)).size<slots.length)return 'Fit only one rig of each type.'
 if(items.reduce((n,r)=>n+r.cal,0)>400)return 'This fitting exceeds 400 calibration.'
 return ''
}
function applies(r,group){
 switch(r.family){
 case 'Ship':return group.endsWith(' Ship')
 case 'Equipment and Consumable':return ['Equipment','Ammunition','Drone and Fighter'].includes(group)
 case 'Structure and Component':return group==='Structure'||group.endsWith(' Component')
 case 'All reactions':return rxGroups.includes(group)
 default:return group===r.family
 }
}
export function bonuses(f,group){
 const h=hulls[f.hull]
 let mat=0,time=0
 for(const id of f.rigs.filter(Boolean)){
  const r=rigs[id]
  if(!applies(r,group))continue
  mat=Math.max(mat,r.me*r.scale[f.security])
  time=Math.max(time,r.te*r.scale[f.security])
 }
 return {facility:f,material:h.me*(1-mat/100),duration:(h.refinery?h.reaction:h.te)*(1-time/100),cost:h.cost}
}
export function resolve(c,group,override){
 const id=override||c.assign?.[group]||'auto'
 const options=(c.facilities||[]).filter(f=>canUse(f,group)).map(f=>bonuses(f,group))
 const chosen=options.find(b=>b.facility.id===id)
 const charge=b=>b.cost*(b.facility.index??(rxGroups.includes(group)?c.rIndex:c.mIndex))
 return chosen||options.sort((a,b)=>a.material-b.material||a.duration-b.duration||charge(a)-charge(b)||a.cost-b.cost)[0]||null
}
export function efficiency(v,c,t={},o={}){
 const rx=v.kind==='reaction',bpc=blueprint(v,o)
 const me=rx?0:bpc?.me??t.me??o.me??(v.tech>=2?0:10)
 const te=rx?0:bpc?.te??t.te??o.te??(v.tech>=2?0:20)
 const fit=resolve(c,v.family,t.facility),f=fit?.facility
 const mat=t.mat??(fit?100*(1-fit.material):0)
 const time=t.time??100*(1-(fit?.duration??1)*(1-(rx?c.rSkill:c.mSkill)/100))
 const index=f?.index??(rx?c.rIndex:c.mIndex),tax=f?.tax??(rx?c.rTax:c.mTax)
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
