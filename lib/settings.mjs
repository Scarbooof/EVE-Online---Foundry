import {defaultStages,productionTypes,stageAssignments} from './stages.mjs'
import {z} from 'zod'
import {defaults} from './plan.mjs'
import {hulls,families,fitError,canUse} from './industry.mjs'
import {CJ,JITA} from './pricing.mjs'

// Settings are a portable document. Plans, stocks and market cache stay local.
const format='foundry-industry-settings'
const version=7
const oldHullGroups=new Set([26,27,419])
const retiredHulls=new Set(['Astrahus','Fortizar','Keepstar'])
function removeRetiredStructures(c){
 if(!Array.isArray(c?.facilities))return c
 const removed=new Set(c.facilities.filter(f=>retiredHulls.has(f?.hull)).map(f=>f.id))
 if(!removed.size)return c
 const facilities=c.facilities.filter(f=>!retiredHulls.has(f?.hull))
 const assign={...c.assign}
 for(const [group,id] of Object.entries(assign))if(removed.has(id))delete assign[group]
 return {...c,facilities,assign}
}
// Preserve previous pool membership when splitting scheduling types.
// Local browser settings predate the versioned export format.
function upgradeStages(c){
 if(!Array.isArray(c?.stages)||!c.stages.every(s=>Array.isArray(s?.types)))return c
 const existing=new Set(c.stages.flatMap(s=>s.types))
 if(existing.has('cap2Parts')&&!existing.has('hybrid'))return c
 const added=existing.has('cap2Parts')?[]:existing.has('t3Parts')?['cap2Parts']:['cap2Parts','t3Parts']
 const stages=c.stages.flatMap(s=>{
  // Merged structure recipes follow the stage that owns the structure itself.
  const types=s.types.filter(k=>k!=='structureParts').flatMap(k=>{
   if(k==='advanced')return [k,...added]
   if(k==='hybrid')return ['polymer']
   if(k==='biochemical'&&!existing.has('molecular'))return [k,'molecular']
   return [k]
  })
  if(!types.length&&s.types.includes('structureParts'))return []
  let name=s.name
  if(name==='Biochemical reactions'&&types.includes('molecular'))name='Biochemical and Molecular-Forged reactions'
  if(name==='Hybrid reactions'&&types.includes('polymer'))name='Polymer reactions'
  if(name==='Advanced components'&&types.includes('advanced'))name='T2 and T3 components'
  if(name==='Capital components'&&types.includes('capitalParts'))name='T1 cap components'
  return [{...s,name,types}]
 })
 return {...c,stages}
}
const legacyTypes={1136:'fuel',332:'ram',334:'advanced',873:'capitalParts',913:'cap2Parts',
 428:'intermediate',429:'composite',712:'biochemical',4096:'molecular',974:'polymer'}
export function upgradeHullSettings(c){
 if(!c||typeof c!=='object')return c
 const settings={...upgradeStages(removeRetiredStructures(c))}
 // Preserve different legacy refinery rates as structure overrides.
 if(settings.rTax!==undefined){
  if(settings.rTax!==settings.mTax && Array.isArray(settings.facilities)){
   settings.facilities=settings.facilities.map(f=>hulls[f?.hull]?.refinery && f.tax==null?{...f,tax:settings.rTax}:f)
  }
  delete settings.rTax
 }
 // Preserve the previous total ask charge for existing saved plans.
 if(settings.brokerFee===undefined && typeof settings.saleTax==='number'){
  settings.brokerFee=Math.min(defaults.brokerFee,settings.saleTax)
  settings.saleTax-=settings.brokerFee
 }
 if(settings.market==='manual')settings.market=defaults.market
 if(Array.isArray(c.buyGroups)){
  const buys=c.buyGroups.filter(g=>!oldHullGroups.has(g)).map(g=>legacyTypes[g])
  if(buys.includes(undefined))throw Error('Unknown legacy buy group.')
  if(c.buyT1Hulls??c.buyGroups.some(g=>oldHullGroups.has(g)))buys.unshift('sub1')
  settings.buyTypes=[...new Set(buys)]
 }
 for(const key of ['buyT1Hulls','buyGroups','sheet','batch','trim','me','te','prices'])delete settings[key]
 return settings
}
export const maxFileBytes=2*1024*1024
const pct=z.number().finite().min(0).max(100)
const slots=z.number().int().min(1).max(10000)
const side=z.enum(['buy','sell'])
const itemId=z.string().regex(/^[1-9]\d{0,8}$/)
const priceMap=z.record(itemId,z.number().finite().positive())
const facility=z.object({
 id:z.string().regex(/^[A-Za-z0-9_-]{1,100}$/).refine(id=>!['manual','auto'].includes(id)),
 name:z.string().max(250),hull:z.enum(Object.keys(hulls)),
 security:z.number().int().min(0).max(2),
 rigs:z.array(z.string()).length(3),index:pct.optional(),tax:pct.optional()
}).strict().superRefine((f,ctx)=>{
 if(hulls[f.hull].refinery&&f.security===0)ctx.addIssue({code:'custom',message:'Choose lowsec or nullsec for a refinery.'})
 const message=fitError(f)
 if(message)ctx.addIssue({code:'custom',message})
})
const schema=z.object({
 stages:z.array(z.object({name:z.string().trim().min(1).max(80),types:z.array(z.enum(Object.keys(productionTypes))).max(Object.keys(productionTypes).length)}).strict()).min(1).max(Object.keys(productionTypes).length).default(defaultStages),
 saleTax:pct.default(defaults.saleTax),brokerFee:pct.default(defaults.brokerFee),blackTheme:z.boolean().default(false),priority:z.enum(['batches','time']).default(defaults.priority),manufacturing:slots,reaction:slots,
 facilities:z.array(facility).max(250),assign:z.record(z.enum(families),z.string()),
 mTax:pct,mIndex:pct,rIndex:pct,scc:pct,mSkill:pct.max(99),rSkill:pct.max(99),
 buyTypes:z.array(z.enum(Object.keys(productionTypes))).refine(keys=>new Set(keys).size===keys.length,'Duplicate buy type.'),sourcing:z.record(itemId,z.enum(['buy','build'])),
 market:z.enum([CJ,JITA]),saleMarket:z.enum([CJ,JITA]),side,saleSide:side,
 salePrices:priceMap
}).strict()
const fileSchema=z.object({format:z.literal(format),version:z.literal(version),settings:schema}).strict()
function check(result,db){
 if(!result.success){
  const issue=result.error.issues[0]
  throw Error('Check '+(issue.path.join(' / ')||'settings')+'. '+issue.message)
 }
 const c=result.data
 if(c.saleTax+c.brokerFee>100)throw Error('Sales tax and broker fee cannot exceed 100% together.')
 stageAssignments(c.stages)
 const sites=new Map(c.facilities.map(f=>[f.id,f]))
 if(sites.size!==c.facilities.length)throw Error('Two structures share the same ID.')
 for(const [group,id] of Object.entries(c.assign)){
  if(id!=='auto'&&(!sites.has(id)||!canUse(sites.get(id),group)))throw Error('Invalid structure for '+group+'.')
 }
 for(const id of Object.keys(c.sourcing))if(!db[id]?.kind)throw Error('Unknown recipe '+id+'.')
 for(const id of Object.keys(c.salePrices))if(!db[id])throw Error('Unknown market item '+id+'.')
 return c
}
// Only project known fields when reading local state from earlier releases.
// Uploaded files always go through the strict schema without migration.
export function currentSettings(c){
 const out=Object.fromEntries(Object.keys(defaults).map(k=>[k,c[k]]))
 out.assign=Object.fromEntries(Object.entries(out.assign).map(([k,v])=>[k,v==='manual'?'auto':v]))
 return JSON.parse(JSON.stringify(out))
}
export function validateSettings(c,db){
 return check(schema.safeParse(currentSettings(c)),db)
}
export function writeSettings(c,db){
 const settings=validateSettings(c,db)
 const body=JSON.stringify({format,version,settings},null,2)
 if(new TextEncoder().encode(body).length>maxFileBytes)throw Error('Settings exceed the 2 MB file limit.')
 return body
}
export function readSettings(body,db){
 if(new TextEncoder().encode(body).length>maxFileBytes)throw Error('Choose a Foundry settings file under 2 MB.')
 let file
 try{file=JSON.parse(body.replace(/^\uFEFF/,''))}catch{throw Error('This file is not valid JSON. Choose a Foundry settings download.')}
 if(file?.format!==format)throw Error('Choose a Foundry industry settings file.')
 if([1,2,3,4,5,6].includes(file.version))file={...file,version,settings:upgradeHullSettings(file.settings)}
 if(file.version!==version)throw Error('Unsupported Foundry settings version.')
 if(file.settings&&typeof file.settings==='object')file.settings=removeRetiredStructures(file.settings)
 const result=fileSchema.safeParse(file)
 if(!result.success)return check(result,db)
 return check({success:true,data:result.data.settings},db)
}
