import preset from './preset.json' with {type:'json'}
import {prices,purchasePrice,marketFees} from './pricing.mjs'
export const categories=['Minerals','PI','Ice and Gas','Reactions','Invention','T2 subcaps']
// Preserve the user's original mineral sequence and four materials per moon tier.
const minerals=preset.order.filter(id=>preset.watch[id][0]==='Mineral')
const moons=preset.order.filter(id=>preset.watch[id][0].startsWith('Moon R'))
const raw=[[427,'Moon goo'],[18,'Minerals'],[1996,'Triglavian materials']]
const pi=[[1041,'Tier 4 PI'],[1040,'Tier 3 PI'],[1034,'Tier 2 PI']]
const processed=[[428,'Intermediate reactions'],[429,'Composite reactions'],[974,'Polymer reactions'],[4096,'Molecular-Forged reactions']]
const ice=[[423,'Ice products'],[1136,'Fuel blocks']]
// CCP market groups 1873, 1880 and 1909 (Research Equipment).
const invention=[[1304,'Decryptors'],[333,'Datacores'],...[997,993,992,991,971].map(id=>[id,'Ancient relics'])]
// Each row is ordered by hull size, then ship class. Jump freighters are capitals.
const hulls=[
 ['Combat',[324,830,893,831,1527,834,1534,541,906,1972,833,358,894,832,540,898,900]],
 ['Hauling',[1202,380]],['Mining',[1283,543]]
]
export function catalog({types,groups},blueprints){
 const items={},lists=categories.map(()=>[]),names=new Map()
 const ranks=new Map()
 for(const [mode,entries] of [raw,pi,ice,processed,invention].entries())entries.forEach(([group,label],rank)=>ranks.set(group,{mode,rank,label}))
 let rank=0
 for(const [role,ids] of hulls)for(const id of ids)ranks.set(id,{mode:5,rank:rank++,label:role+' · '+groups[id],role})
 for(const [id,[name,volume,group,ship]] of Object.entries(types)){
  // Outrider is a mining command destroyer, between expedition frigates and exhumers.
  const spec=id==='89649'
   ?{mode:5,rank:ranks.get(1283).rank+0.5,label:'Mining · '+groups[group],role:'Mining'}
   :group===711 && /^Fullerite-C\d+$/.test(name)?{mode:2,rank:2,label:'Fullerites'}
   :group===711 && / Cytoserocin$/.test(name)?{mode:2,rank:3,label:'Cytoserocin'}
   :group===711 && / Mykoserocin$/.test(name)?{mode:2,rank:4,label:'Mykoserocin'}
   :ranks.get(group)
  // Keep every market item searchable in pasted lists. Only curate the preset tabs.
  const regularHull=ship&&blueprints[id]?.copies
  const excluded=(spec?.mode===5&&!regularHull)||
   (group===1996&&!['47975','48112'].includes(id))||(group===18&&!minerals.includes(id))||
   (spec?.mode===3&&name.startsWith('Unrefined '))
  const part=excluded?null:spec
  const tier=group===427?preset.watch[id]?.[0].replace(/^Moon R0?/,'R'):undefined
  const position=group===711&&name.startsWith("Fullerite-C")?Number(name.slice(11)):group===427?moons.indexOf(id):group===18?minerals.indexOf(id):group===423&&name.endsWith(' Isotopes')?-1:0
  items[id]={id,name,volume,group,tier,position,category:tier?'Moon goo · '+tier:part?.label||groups[group]||'Other',role:tier?'Moon goo':part?.role,rank:part?.rank}
  names.set(name.toLowerCase(),id)
  if(part)lists[part.mode].push(id)
 }
 for(const list of lists)list.sort((a,b)=>items[a].rank-items[b].rank||items[a].position-items[b].position||items[a].name.localeCompare(items[b].name))
 return {items,lists,names}
}
export function parseBasket(text,{items,names}){
 const quantities=new Map(),bad=[]
 for(const [n,line] of text.split(/\r?\n/).entries()){
  const s=line.trim()
  if(!s||/^(?:item|name|type|item name)[,\s]+(?:qty|quantity)\b/i.test(s))continue
  const lookup=k=>names.get(k?.trim().replace(/^"|"$/g,'').toLowerCase())||(Object.hasOwn(items,k)?k:null)
  let id=lookup(s),qty=1
  if(!id){
   const fields=s.split(/\t+/)
   const suffix=s.match(/^(.+?)[ ,;]+[x×]?\s*([\d, ]+)$/i)
   const prefix=s.match(/^([\d,]+)\s*[x×]?\s+(.+)$/i)
   const pairs=fields.length>1?[[fields[0],fields[1]],[fields[1],fields[0]]]:[[suffix?.[1],suffix?.[2]],[prefix?.[2],prefix?.[1]]]
   for(const [key,value] of pairs){
    if(!key||!/^([0-9]+|[0-9]{1,3}([, ]\d{3})+)$/.test(value?.trim()))continue
    id=lookup(key.trim())
    if(id){qty=Number(value.replace(/[, ]/g,''));break}
   }
  }
  const total=(quantities.get(id)||0)+qty
  if(!id||qty<1||!Number.isSafeInteger(total)){bad.push('Line '+(n+1)+' · '+s);continue}
  quantities.set(id,total)
 }
 return {quantities,bad}
}
export function comparisonRow(item,cache,rate,qty=1,localSide='sell',jitaSide='sell',fees={},modifier='none'){
 const raw=prices(item.id,cache,localSide,jitaSide)
 const adjust=modifier==='broker'?purchasePrice:value=>value
 const applicable=marketFees(fees,item)
 const local=adjust(raw.local,localSide,applicable),jita=adjust(raw.jita,jitaSide,applicable)
 const ratio=local&&jita?local/jita:null
 const freight=item.volume>0&&Number.isFinite(rate)&&rate>=0?item.volume*rate:null
 const delivered=jita!=null&&freight!=null?jita+freight:null
 const importRatio=local!=null&&delivered>0?local/delivered:null
 // A missing quote cannot beat a known price. If freight is unknown,
 // prefer the known local cost whenever there is a local offer.
 const destination=local==null?(jita==null?'Unresolved':'Jita'):
  delivered==null||local<=delivered?'C-J6MT':'Jita'
 return {...item,qty,local,jita,ratio,freight,delivered,importRatio,destination}
}

export function ratioBand(value){
 if(!Number.isFinite(value))return ''
 return value<1?'ratio-green':value<1.05?'ratio-yellow':'ratio-red'
}
